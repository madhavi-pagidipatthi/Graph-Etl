import fs from 'fs';
import path from 'path';
import type { WorkspaceSnapshot } from '../src/types/graphEtl.ts';
import { WORKSPACE_PRESETS } from './presets.ts';
import { extractAndNormalizeSources } from './extractor.ts';
import { buildKnowledgeGraph } from './knowledgeGraph.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'graph_etl_workspaces.json');

interface PersistedStore {
  activeWorkspaceId: string;
  workspaces: Record<string, WorkspaceSnapshot>;
}

function createInitialWorkspace(presetId: string): WorkspaceSnapshot {
  const preset = WORKSPACE_PRESETS[presetId] ?? WORKSPACE_PRESETS.university_students;
  const normalizedAttributes = extractAndNormalizeSources(
    preset.sources,
    preset.groundTruthMap
  );
  const knowledgeGraph = buildKnowledgeGraph({
    sources: preset.sources,
    targetEntityName: preset.targetEntityName,
    targetFields: preset.targetFields,
    matches: [],
  });

  return {
    workspaceId: preset.id,
    workspaceName: preset.name,
    description: preset.description,
    confidenceThreshold: 0.78,
    sources: structuredClone(preset.sources),
    targetEntityName: preset.targetEntityName,
    targetFields: structuredClone(preset.targetFields),
    normalizedAttributes,
    matches: [],
    knowledgeGraph,
    feedbackMemory: [],
    evaluation: null,
    etlRuns: [],
    lastPipelineError: null,
    updatedAt: new Date().toISOString(),
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): PersistedStore {
  ensureDataDir();
  if (!fs.existsSync(STATE_FILE)) {
    const initial: PersistedStore = {
      activeWorkspaceId: 'university_students',
      workspaces: {
        university_students: createInitialWorkspace('university_students'),
        enterprise_customers: createInitialWorkspace('enterprise_customers'),
      },
    };
    saveStore(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as PersistedStore;
    if (!parsed.workspaces || !parsed.activeWorkspaceId) {
      throw new Error('Corrupt store');
    }
    return parsed;
  } catch {
    const fallback: PersistedStore = {
      activeWorkspaceId: 'university_students',
      workspaces: {
        university_students: createInitialWorkspace('university_students'),
        enterprise_customers: createInitialWorkspace('enterprise_customers'),
      },
    };
    saveStore(fallback);
    return fallback;
  }
}

export function saveStore(store: PersistedStore): void {
  ensureDataDir();
  fs.writeFileSync(STATE_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

export function resetWorkspace(workspaceId: string): WorkspaceSnapshot {
  const store = loadStore();
  const fresh = createInitialWorkspace(workspaceId);
  store.workspaces[workspaceId] = fresh;
  store.activeWorkspaceId = workspaceId;
  saveStore(store);
  return fresh;
}
