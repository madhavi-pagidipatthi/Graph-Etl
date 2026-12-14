import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Play,
  RotateCcw,
} from 'lucide-react';
import type {
  DatabaseType,
  TransformationType,
  UserRole,
  WorkspaceSnapshot,
} from './types/graphEtl';
import { SourcesPanel } from './components/SourcesPanel';
import { MatchingPipelinePanel } from './components/MatchingPipelinePanel';
import { HumanReviewPanel } from './components/HumanReviewPanel';
import { KnowledgeGraphPanel } from './components/KnowledgeGraphPanel';
import { EtlAndMetricsPanel } from './components/EtlAndMetricsPanel';

type ActiveTab = 'sources' | 'matching' | 'review' | 'graph' | 'etl';

interface WorkspaceSummary {
  id: string;
  name: string;
  description: string;
  sourceCount: number;
  matchCount: number;
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [workspacesList, setWorkspacesList] = useState<WorkspaceSummary[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('sources');
  const [userRole, setUserRole] = useState<UserRole>('data_engineer');
  const [loading, setLoading] = useState(true);
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [etlBusy, setEtlBusy] = useState(false);
  const [mutatingBusy, setMutatingBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const apiFetch = useCallback(
    async <T,>(url: string, options?: RequestInit): Promise<T> => {
      const res = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': userRole,
          ...(options?.headers ?? {}),
        },
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.activeWorkspace) {
          setWorkspace(data.activeWorkspace);
        }
        throw new Error(data?.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [userRole]
  );

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{
        activeWorkspace: WorkspaceSnapshot;
        workspaces: WorkspaceSummary[];
      }>('/api/workspace');
      setWorkspace(data.activeWorkspace);
      setWorkspacesList(data.workspaces);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to load workspace.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleSelectWorkspace = async (workspaceId: string) => {
    setMutatingBusy(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{
        activeWorkspace: WorkspaceSnapshot;
        workspaces: WorkspaceSummary[];
      }>('/api/workspace/select', {
        method: 'POST',
        body: JSON.stringify({ workspaceId }),
      });
      setWorkspace(data.activeWorkspace);
      setWorkspacesList(data.workspaces);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Switch failed.');
    } finally {
      setMutatingBusy(false);
    }
  };

  const handleResetWorkspace = async () => {
    setMutatingBusy(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{
        activeWorkspace: WorkspaceSnapshot;
        workspaces: WorkspaceSummary[];
      }>('/api/workspace/reset', { method: 'POST' });
      setWorkspace(data.activeWorkspace);
      setWorkspacesList(data.workspaces);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setMutatingBusy(false);
    }
  };

  const handleThresholdChange = async (threshold: number) => {
    setMutatingBusy(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{ activeWorkspace: WorkspaceSnapshot }>(
        '/api/workspace/threshold',
        {
          method: 'POST',
          body: JSON.stringify({ threshold }),
        }
      );
      setWorkspace(data.activeWorkspace);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Threshold update failed.'
      );
    } finally {
      setMutatingBusy(false);
    }
  };

  const handleToggleSource = async (sourceId: string) => {
    setMutatingBusy(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{ activeWorkspace: WorkspaceSnapshot }>(
        '/api/sources/toggle',
        {
          method: 'POST',
          body: JSON.stringify({ sourceId }),
        }
      );
      setWorkspace(data.activeWorkspace);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Toggle failed.');
    } finally {
      setMutatingBusy(false);
    }
  };

  const handleUpdateSource = async (
    sourceId: string,
    rawSchemaText: string,
    sampleRecords: Record<string, unknown>[]
  ) => {
    setMutatingBusy(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{ activeWorkspace: WorkspaceSnapshot }>(
        '/api/sources/update',
        {
          method: 'POST',
          body: JSON.stringify({ sourceId, rawSchemaText, sampleRecords }),
        }
      );
      setWorkspace(data.activeWorkspace);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Source update failed.';
      setErrorBanner(msg);
      throw err;
    } finally {
      setMutatingBusy(false);
    }
  };

  const handleAddSource = async (payload: {
    name: string;
    type: DatabaseType;
    connectionUri: string;
    description: string;
    rawSchemaText: string;
    sampleRecords: Record<string, unknown>[];
  }) => {
    setMutatingBusy(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{ activeWorkspace: WorkspaceSnapshot }>(
        '/api/sources/add',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setWorkspace(data.activeWorkspace);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Add source failed.';
      setErrorBanner(msg);
      throw err;
    } finally {
      setMutatingBusy(false);
    }
  };

  const handleRunMatching = async () => {
    setMatchingBusy(true);
    setErrorBanner(null);
    setActiveTab('matching');
    try {
      const data = await apiFetch<{ activeWorkspace: WorkspaceSnapshot }>(
        '/api/pipeline/match',
        { method: 'POST' }
      );
      setWorkspace(data.activeWorkspace);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Semantic matching failed.'
      );
    } finally {
      setMatchingBusy(false);
    }
  };

  const handleReviewDecision = async (payload: {
    matchId: string;
    decision: 'approved' | 'rejected' | 'remapped';
    targetFieldId?: string;
    transformationRule?: TransformationType;
    note?: string;
  }) => {
    setMutatingBusy(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{ activeWorkspace: WorkspaceSnapshot }>(
        '/api/review/decision',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setWorkspace(data.activeWorkspace);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Review submission failed.'
      );
    } finally {
      setMutatingBusy(false);
    }
  };

  const handleQueryGraph = useCallback(
    async (filterTerm: string) => {
      return apiFetch<{
        triples: {
          subject: string;
          subjectKind: string;
          predicate: string;
          object: string;
          objectKind: string;
          confidence?: number;
          rule?: string;
        }[];
        cypherPreview: string;
      }>('/api/graph/query', {
        method: 'POST',
        body: JSON.stringify({ filterTerm }),
      });
    },
    [apiFetch]
  );

  const handleExecuteEtl = async () => {
    setEtlBusy(true);
    setErrorBanner(null);
    try {
      const data = await apiFetch<{ activeWorkspace: WorkspaceSnapshot }>(
        '/api/etl/execute',
        { method: 'POST' }
      );
      setWorkspace(data.activeWorkspace);
      setActiveTab('etl');
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'ETL execution failed.'
      );
    } finally {
      setEtlBusy(false);
    }
  };

  const pendingReviewCount = useMemo(() => {
    return (
      workspace?.matches.filter((m) => m.status === 'needs_review').length ?? 0
    );
  }, [workspace]);

  const pipelineChecklist = useMemo(() => {
    if (!workspace) return [];
    const hasConnected = workspace.sources.some((s) => s.connected);
    const hasNormalized = workspace.normalizedAttributes.length > 0;
    const hasEmbeddings = workspace.normalizedAttributes.some(
      (a) => (a.embeddingDimensions ?? 0) > 0
    );
    const hasMatches = workspace.matches.length > 0;
    const hasReviewed =
      workspace.matches.length > 0 &&
      workspace.matches.every((m) => m.status !== 'needs_review');
    const hasGraph = workspace.knowledgeGraph.edges.some(
      (e) => e.relation === 'EQUIVALENT_TO'
    );
    const hasEtl = workspace.etlRuns.length > 0;
    const hasFeedback = workspace.feedbackMemory.length > 0;

    return [
      { label: '01. Database Connection', done: hasConnected },
      { label: '02. Schema Extraction', done: hasNormalized },
      { label: '03. Schema Normalization', done: hasNormalized },
      { label: '04. Semantic Embeddings', done: hasEmbeddings },
      { label: '05. Vector Search', done: hasMatches },
      { label: '06. LLM Re-Ranking', done: hasMatches },
      { label: '07. Confidence Check', done: hasMatches },
      { label: '08. Human Verification', done: hasReviewed },
      { label: '09. Knowledge Graph', done: hasGraph },
      { label: '10. ETL & Feedback', done: hasEtl || hasFeedback },
    ];
  }, [workspace]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('sources');
            }}
            className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Graph ETL
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
            {(
              [
                ['sources', 'Sources'],
                ['matching', 'Matching'],
                [
                  'review',
                  pendingReviewCount > 0
                    ? `Review (${pendingReviewCount})`
                    : 'Review',
                ],
                ['graph', 'Knowledge Graph'],
                ['etl', 'ETL & Metrics'],
              ] as [ActiveTab, string][]
            ).map(([tabId, label]) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              disabled={matchingBusy || loading || userRole === 'viewer'}
              onClick={handleRunMatching}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <Play className="h-3.5 w-3.5" />
              {matchingBusy ? 'Matching...' : 'Run Pipeline'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Frame */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col lg:flex-row">
        {/* Left Control Sidebar */}
        <aside className="w-full shrink-0 border-b border-slate-200 bg-white p-5 lg:w-64 lg:border-b-0 lg:border-r space-y-6">
          {/* Dataset Switcher */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="workspace-select"
                className="text-xs font-semibold text-slate-700"
              >
                Integration Workspace
              </label>
              <button
                type="button"
                disabled={mutatingBusy || userRole === 'viewer'}
                onClick={handleResetWorkspace}
                title="Reset workspace to preset defaults"
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            </div>
            <select
              id="workspace-select"
              disabled={mutatingBusy || !workspace}
              value={workspace?.workspaceId ?? ''}
              onChange={(e) => handleSelectWorkspace(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {workspacesList.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
            {workspace && (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {workspace.description}
              </p>
            )}
          </div>

          {/* Confidence Threshold Control */}
          {workspace && (
            <div className="border-t border-slate-100 pt-5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="threshold-slider"
                  className="font-semibold text-slate-700"
                >
                  Confidence Threshold
                </label>
                <span className="font-mono tabular-nums font-semibold text-blue-700">
                  {workspace.confidenceThreshold.toFixed(2)}
                </span>
              </div>
              <input
                id="threshold-slider"
                type="range"
                min={0.5}
                max={0.95}
                step={0.01}
                disabled={mutatingBusy || userRole === 'viewer'}
                value={workspace.confidenceThreshold}
                onChange={(e) => handleThresholdChange(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Mappings above{' '}
                <span className="font-mono tabular-nums">
                  {(workspace.confidenceThreshold * 100).toFixed(0)}%
                </span>{' '}
                auto-approve; lower scores route to Human Review.
              </p>
            </div>
          )}

          {/* Access Role Switcher (RBAC) */}
          <div className="border-t border-slate-100 pt-5 space-y-2">
            <label
              htmlFor="role-select"
              className="block text-xs font-semibold text-slate-700"
            >
              Active Access Role
            </label>
            <select
              id="role-select"
              value={userRole}
              onChange={(e) => setUserRole(e.target.value as UserRole)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="data_engineer">Data Engineer (Full Access)</option>
              <option value="reviewer">Human Reviewer (Verify & ETL)</option>
              <option value="viewer">Viewer (Read-Only)</option>
            </select>
          </div>

          {/* 10-Stage Workflow Progress */}
          <div className="border-t border-slate-100 pt-5 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              Workflow Stages
            </div>
            <ul className="space-y-1.5">
              {pipelineChecklist.map((step) => (
                <li
                  key={step.label}
                  className="flex items-center gap-2 text-xs text-slate-600"
                >
                  {step.done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                  )}
                  <span className={step.done ? 'text-slate-900' : 'text-slate-500'}>
                    {step.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-6 lg:p-8 space-y-6">
          {errorBanner && (
            <div className="flex items-start justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-red-900">
                    Pipeline Error
                  </div>
                  <div className="mt-0.5">{errorBanner}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-red-700 hover:text-red-900 font-medium shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading || !workspace ? (
            <div className="space-y-4">
              <div className="h-8 w-72 rounded bg-slate-200 animate-pulse" />
              <div className="h-48 w-full rounded-lg border border-slate-200 bg-white animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'sources' && (
                <SourcesPanel
                  sources={workspace.sources}
                  normalizedAttributes={workspace.normalizedAttributes}
                  targetEntityName={workspace.targetEntityName}
                  targetFields={workspace.targetFields}
                  userRole={userRole}
                  busy={mutatingBusy || matchingBusy}
                  onToggleSource={handleToggleSource}
                  onUpdateSource={handleUpdateSource}
                  onAddSource={handleAddSource}
                />
              )}

              {activeTab === 'matching' && (
                <MatchingPipelinePanel
                  attributes={workspace.normalizedAttributes}
                  matches={workspace.matches}
                  confidenceThreshold={workspace.confidenceThreshold}
                  userRole={userRole}
                  matchingBusy={matchingBusy}
                  onRunMatching={handleRunMatching}
                  onJumpToReview={() => setActiveTab('review')}
                />
              )}

              {activeTab === 'review' && (
                <HumanReviewPanel
                  matches={workspace.matches}
                  attributes={workspace.normalizedAttributes}
                  targetFields={workspace.targetFields}
                  feedbackMemory={workspace.feedbackMemory}
                  userRole={userRole}
                  busy={mutatingBusy || matchingBusy}
                  onSubmitDecision={handleReviewDecision}
                  onRerunWithFeedback={handleRunMatching}
                />
              )}

              {activeTab === 'graph' && (
                <KnowledgeGraphPanel
                  graph={workspace.knowledgeGraph}
                  onQueryGraph={handleQueryGraph}
                />
              )}

              {activeTab === 'etl' && (
                <EtlAndMetricsPanel
                  targetEntityName={workspace.targetEntityName}
                  targetFields={workspace.targetFields}
                  matches={workspace.matches}
                  evaluation={workspace.evaluation}
                  etlRuns={workspace.etlRuns}
                  userRole={userRole}
                  etlBusy={etlBusy}
                  onExecuteEtl={handleExecuteEtl}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
