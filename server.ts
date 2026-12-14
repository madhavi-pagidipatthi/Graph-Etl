import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import type {
  DataSourceConfig,
  FeedbackMemoryEntry,
  TransformationType,
  UserRole,
} from './src/types/graphEtl.ts';
import { WORKSPACE_PRESETS } from './server/presets.ts';
import { loadStore, resetWorkspace, saveStore } from './server/storage.ts';
import { extractAndNormalizeSources } from './server/extractor.ts';
import { computeEvaluationMetrics, runSemanticMatchingPipeline } from './server/matcher.ts';
import { buildKnowledgeGraph, queryKnowledgeGraph } from './server/knowledgeGraph.ts';
import { executeEtlPipeline } from './server/etlEngine.ts';

const PORT = Number(process.env.PORT || 3000);

function requireMutationRole(req: Request, res: Response): UserRole | null {
  const role = (req.headers['x-user-role'] as UserRole) || 'data_engineer';
  if (role === 'viewer') {
    res.status(403).json({
      error: 'Read-only Viewer role cannot trigger pipeline mutations or approvals. Switch to Data Engineer or Reviewer.',
    });
    return null;
  }
  return role;
}

function getWorkspacesSummary(store: ReturnType<typeof loadStore>) {
  return Object.values(store.workspaces).map((w) => ({
    id: w.workspaceId,
    name: w.workspaceName,
    description: w.description,
    sourceCount: w.sources.length,
    matchCount: w.matches.length,
  }));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/workspace', (_req, res) => {
    const store = loadStore();
    const activeWorkspace = store.workspaces[store.activeWorkspaceId];
    res.json({
      activeWorkspace,
      workspaces: getWorkspacesSummary(store),
    });
  });

  app.post('/api/workspace/select', (req, res) => {
    const { workspaceId } = req.body as { workspaceId?: string };
    const store = loadStore();
    if (!workspaceId || !store.workspaces[workspaceId]) {
      res.status(404).json({ error: `Workspace "${workspaceId}" not found.` });
      return;
    }
    store.activeWorkspaceId = workspaceId;
    saveStore(store);
    res.json({
      activeWorkspace: store.workspaces[workspaceId],
      workspaces: getWorkspacesSummary(store),
    });
  });

  app.post('/api/workspace/reset', (req, res) => {
    if (!requireMutationRole(req, res)) return;
    const store = loadStore();
    const fresh = resetWorkspace(store.activeWorkspaceId);
    res.json({
      activeWorkspace: fresh,
      workspaces: getWorkspacesSummary(loadStore()),
    });
  });

  app.post('/api/workspace/threshold', (req, res) => {
    if (!requireMutationRole(req, res)) return;
    const { threshold } = req.body as { threshold?: number };
    if (typeof threshold !== 'number' || threshold < 0.45 || threshold > 0.98) {
      res.status(400).json({ error: 'Confidence threshold must be between 0.45 and 0.98.' });
      return;
    }
    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];
    ws.confidenceThreshold = Number(threshold.toFixed(2));

    // Re-classify non-manually-overridden matches against the new threshold
    ws.matches = ws.matches.map((m) => {
      if (m.status === 'approved' || m.status === 'remapped') return m;
      if (m.targetFieldId === 'NO_MATCH' || m.combinedConfidence < 0.42) {
        return { ...m, status: 'rejected' };
      }
      return {
        ...m,
        status: m.combinedConfidence >= ws.confidenceThreshold ? 'auto_approved' : 'needs_review',
      };
    });

    ws.knowledgeGraph = buildKnowledgeGraph({
      sources: ws.sources,
      targetEntityName: ws.targetEntityName,
      targetFields: ws.targetFields,
      matches: ws.matches,
    });

    if (ws.evaluation) {
      ws.evaluation = computeEvaluationMetrics({
        matches: ws.matches,
        embeddingTimeMs: ws.evaluation.embeddingTimeMs,
        vectorSearchTimeMs: ws.evaluation.vectorSearchTimeMs,
        llmRankingTimeMs: ws.evaluation.llmRankingTimeMs,
        confidenceThreshold: ws.confidenceThreshold,
      });
    }

    ws.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ activeWorkspace: ws });
  });

  app.post('/api/sources/toggle', (req, res) => {
    if (!requireMutationRole(req, res)) return;
    const { sourceId } = req.body as { sourceId?: string };
    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];
    const target = ws.sources.find((s) => s.id === sourceId);
    if (!target) {
      res.status(404).json({ error: `Source "${sourceId}" not found.` });
      return;
    }
    target.connected = !target.connected;
    const presetGroundTruth = WORKSPACE_PRESETS[ws.workspaceId]?.groundTruthMap ?? {};
    ws.normalizedAttributes = extractAndNormalizeSources(ws.sources, presetGroundTruth);
    ws.knowledgeGraph = buildKnowledgeGraph({
      sources: ws.sources,
      targetEntityName: ws.targetEntityName,
      targetFields: ws.targetFields,
      matches: ws.matches,
    });
    ws.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ activeWorkspace: ws });
  });

  app.post('/api/sources/add', (req, res) => {
    if (!requireMutationRole(req, res)) return;
    const body = req.body as Partial<DataSourceConfig>;
    if (!body.name || !body.type || !body.rawSchemaText) {
      res.status(400).json({ error: 'Name, database type, and schema definition are required.' });
      return;
    }

    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];
    const id = `custom_${body.type}_${Date.now()}`;
    const newSource: DataSourceConfig = {
      id,
      name: body.name.trim(),
      type: body.type,
      connectionUri:
        body.connectionUri?.trim() || `${body.type}://custom-host.local/${id}`,
      description:
        body.description?.trim() || `Custom ${body.type.toUpperCase()} data source`,
      connected: true,
      rawSchemaText: body.rawSchemaText,
      sampleRecords: Array.isArray(body.sampleRecords) ? body.sampleRecords : [],
    };

    try {
      const candidateSources = [...ws.sources, newSource];
      const presetGroundTruth = WORKSPACE_PRESETS[ws.workspaceId]?.groundTruthMap ?? {};
      const extracted = extractAndNormalizeSources(candidateSources, presetGroundTruth);

      ws.sources = candidateSources;
      ws.normalizedAttributes = extracted;
      ws.knowledgeGraph = buildKnowledgeGraph({
        sources: ws.sources,
        targetEntityName: ws.targetEntityName,
        targetFields: ws.targetFields,
        matches: ws.matches,
      });
      ws.lastPipelineError = null;
      ws.updatedAt = new Date().toISOString();
      saveStore(store);
      res.json({ activeWorkspace: ws });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to parse source schema.',
      });
    }
  });

  app.post('/api/sources/update', (req, res) => {
    if (!requireMutationRole(req, res)) return;
    const { sourceId, rawSchemaText, sampleRecords } = req.body as {
      sourceId?: string;
      rawSchemaText?: string;
      sampleRecords?: Record<string, unknown>[];
    };

    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];
    const idx = ws.sources.findIndex((s) => s.id === sourceId);
    if (idx === -1) {
      res.status(404).json({ error: `Source "${sourceId}" not found.` });
      return;
    }

    const updatedSource: DataSourceConfig = {
      ...ws.sources[idx],
      rawSchemaText: rawSchemaText ?? ws.sources[idx].rawSchemaText,
      sampleRecords: Array.isArray(sampleRecords) ? sampleRecords : ws.sources[idx].sampleRecords,
    };

    try {
      const nextSources = [...ws.sources];
      nextSources[idx] = updatedSource;
      const presetGroundTruth = WORKSPACE_PRESETS[ws.workspaceId]?.groundTruthMap ?? {};
      const extracted = extractAndNormalizeSources(nextSources, presetGroundTruth);

      ws.sources = nextSources;
      ws.normalizedAttributes = extracted;
      ws.lastPipelineError = null;
      ws.updatedAt = new Date().toISOString();
      saveStore(store);
      res.json({ activeWorkspace: ws });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Schema validation failed.',
      });
    }
  });

  app.post('/api/pipeline/match', async (req, res) => {
    if (!requireMutationRole(req, res)) return;
    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];

    try {
      const presetGroundTruth = WORKSPACE_PRESETS[ws.workspaceId]?.groundTruthMap ?? {};
      const normalizedAttributes = extractAndNormalizeSources(ws.sources, presetGroundTruth);

      const { enrichedAttributes, matches, evaluation } = await runSemanticMatchingPipeline({
        attributes: normalizedAttributes,
        targetFields: ws.targetFields,
        confidenceThreshold: ws.confidenceThreshold,
        feedbackMemory: ws.feedbackMemory,
      });

      ws.normalizedAttributes = enrichedAttributes;
      ws.matches = matches;
      ws.evaluation = evaluation;
      ws.knowledgeGraph = buildKnowledgeGraph({
        sources: ws.sources,
        targetEntityName: ws.targetEntityName,
        targetFields: ws.targetFields,
        matches,
      });
      ws.lastPipelineError = null;
      ws.updatedAt = new Date().toISOString();
      saveStore(store);

      res.json({ activeWorkspace: ws });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Semantic matching pipeline failed.';
      ws.lastPipelineError = message;
      saveStore(store);
      res.status(500).json({ error: message, activeWorkspace: ws });
    }
  });

  app.post('/api/review/decision', (req, res) => {
    const role = requireMutationRole(req, res);
    if (!role) return;

    const { matchId, decision, targetFieldId, transformationRule, note } = req.body as {
      matchId?: string;
      decision?: 'approved' | 'rejected' | 'remapped';
      targetFieldId?: string;
      transformationRule?: TransformationType;
      note?: string;
    };

    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];
    const matchIdx = ws.matches.findIndex((m) => m.id === matchId);
    if (matchIdx === -1) {
      res.status(404).json({ error: 'Candidate match not found.' });
      return;
    }
    if (!decision) {
      res.status(400).json({ error: 'Review decision is required.' });
      return;
    }

    const existing = ws.matches[matchIdx];
    const now = new Date().toISOString();
    let nextTargetId = existing.targetFieldId;
    let nextTargetName = existing.targetFieldName;
    let nextConfidence = existing.combinedConfidence;
    let nextBoost = existing.feedbackBoost;

    if (decision === 'remapped') {
      if (!targetFieldId) {
        res.status(400).json({ error: 'Target field ID is required when remapping.' });
        return;
      }
      const tf = ws.targetFields.find((t) => t.id === targetFieldId);
      if (!tf) {
        res.status(400).json({ error: 'Selected target field does not exist.' });
        return;
      }
      nextTargetId = tf.id;
      nextTargetName = tf.fieldName;
      nextBoost = 0.25;
      nextConfidence = Math.min(1, Number(Math.max(existing.combinedConfidence, 0.92).toFixed(4)));
    } else if (decision === 'approved') {
      nextBoost = 0.2;
      nextConfidence = Math.min(1, Number(Math.max(existing.combinedConfidence, 0.9).toFixed(4)));
    } else if (decision === 'rejected') {
      nextBoost = -0.25;
    }

    const updatedMatch = {
      ...existing,
      targetFieldId: decision === 'rejected' ? 'NO_MATCH' : nextTargetId,
      targetFieldName: decision === 'rejected' ? 'No Target Match' : nextTargetName,
      transformationRule:
        decision === 'rejected'
          ? ('no_match' as TransformationType)
          : transformationRule ?? existing.transformationRule,
      feedbackBoost: nextBoost,
      combinedConfidence: nextConfidence,
      status: decision,
      reviewedBy: role === 'reviewer' ? 'Human Reviewer' : 'Data Engineer',
      reviewedAt: now,
    };

    ws.matches[matchIdx] = updatedMatch;

    const feedbackEntry: FeedbackMemoryEntry = {
      id: `fb_${Date.now()}`,
      sourceAttrId: existing.sourceAttrId,
      fieldName: existing.fieldName,
      entityName: existing.entityName,
      sourceType: existing.sourceType,
      targetFieldId: updatedMatch.targetFieldId,
      previousTargetFieldId:
        decision === 'remapped' ? existing.targetFieldId : undefined,
      decision,
      transformationRule: updatedMatch.transformationRule,
      note: note?.trim() || '',
      weightDelta: nextBoost,
      reviewer: updatedMatch.reviewedBy,
      createdAt: now,
    };
    ws.feedbackMemory.push(feedbackEntry);

    ws.knowledgeGraph = buildKnowledgeGraph({
      sources: ws.sources,
      targetEntityName: ws.targetEntityName,
      targetFields: ws.targetFields,
      matches: ws.matches,
    });

    if (ws.evaluation) {
      ws.evaluation = computeEvaluationMetrics({
        matches: ws.matches,
        embeddingTimeMs: ws.evaluation.embeddingTimeMs,
        vectorSearchTimeMs: ws.evaluation.vectorSearchTimeMs,
        llmRankingTimeMs: ws.evaluation.llmRankingTimeMs,
        confidenceThreshold: ws.confidenceThreshold,
      });
    }

    ws.updatedAt = now;
    saveStore(store);
    res.json({ activeWorkspace: ws });
  });

  app.post('/api/graph/query', (req, res) => {
    const { filterTerm } = req.body as { filterTerm?: string };
    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];
    const result = queryKnowledgeGraph(ws.knowledgeGraph, filterTerm ?? '');
    res.json(result);
  });

  app.post('/api/etl/execute', (req, res) => {
    if (!requireMutationRole(req, res)) return;
    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];

    try {
      const result = executeEtlPipeline({
        sources: ws.sources,
        targetEntityName: ws.targetEntityName,
        targetFields: ws.targetFields,
        matches: ws.matches,
      });
      ws.etlRuns = [result, ...ws.etlRuns].slice(0, 12);
      ws.lastPipelineError = null;
      ws.updatedAt = new Date().toISOString();
      saveStore(store);
      res.json({ activeWorkspace: ws, latestRun: result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ETL execution failed.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/etl/export/:runId', (req, res) => {
    const { runId } = req.params;
    const format = (req.query.format as string) || 'json';
    const store = loadStore();
    const ws = store.workspaces[store.activeWorkspaceId];
    const run = ws.etlRuns.find((r) => r.id === runId);
    if (!run) {
      res.status(404).json({ error: 'ETL run not found.' });
      return;
    }

    if (format === 'csv') {
      const headers = ws.targetFields.map((f) => f.fieldName);
      const escapeCsv = (val: unknown) => {
        const s = val === undefined || val === null ? '' : String(val);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const rows = run.targetRecords.map((rec) =>
        headers.map((h) => escapeCsv(rec[h])).join(',')
      );
      const csv = [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${ws.targetEntityName}_${run.id}.csv"`
      );
      res.send(csv);
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${ws.targetEntityName}_${run.id}.json"`
    );
    res.send(JSON.stringify(run.targetRecords, null, 2));
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Graph ETL server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Graph ETL server:', err);
  process.exit(1);
});
