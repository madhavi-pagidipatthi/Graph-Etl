import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Database,
  GitCompareArrows,
  Network,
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

  const activeTabMeta: Record<ActiveTab, string> = {
    sources: 'Sources & Extraction',
    matching: 'Semantic Matching',
    review: 'Human Review',
    graph: 'Knowledge Graph',
    etl: 'ETL & Metrics',
  };

  const navItems: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'sources', label: 'Sources', icon: Database },
    { id: 'matching', label: 'Matching', icon: GitCompareArrows },
    {
      id: 'review',
      label: pendingReviewCount > 0 ? `Review (${pendingReviewCount})` : 'Review',
      icon: ClipboardCheck,
    },
    { id: 'graph', label: 'Knowledge Graph', icon: Network },
    { id: 'etl', label: 'ETL & Metrics', icon: BarChart3 },
  ];

  const connectedSourcesCount = workspace?.sources.filter((s) => s.connected).length ?? 0;
  const totalSourcesCount = workspace?.sources.length ?? 0;
  const extractedAttrCount = workspace?.normalizedAttributes.length ?? 0;
  const autoApprovedCount =
    workspace?.matches.filter((m) => m.status === 'auto_approved').length ?? 0;
  const equivEdgeCount =
    workspace?.knowledgeGraph.edges.filter((e) => e.relation === 'EQUIVALENT_TO').length ?? 0;
  const totalGraphNodes = workspace?.knowledgeGraph.nodes.length ?? 0;
  const latestEtlLoaded = workspace?.etlRuns[0]?.loadedCount;
  const f1ScorePct = workspace?.evaluation
    ? `${(workspace.evaluation.f1Score * 100).toFixed(1)}%`
    : '—';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f1f5f9] text-slate-800">
      {/* Left Navigation & Controls Sidebar (Notus crisp white sidebar) */}
      <aside className="w-full shrink-0 bg-white border-b border-slate-200 lg:w-64 lg:border-b-0 lg:border-r lg:min-h-screen flex flex-col shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        {/* Brand Wordmark */}
        <div className="px-6 py-5 border-b border-slate-100">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('sources');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 block"
          >
            Graph ETL
          </a>
        </div>

        <div className="p-5 space-y-6 flex-1">
          {/* Primary Navigation */}
          <nav className="space-y-1">
            <div className="px-2 pb-1.5 text-xs font-semibold text-slate-400">
              Workspace Views
            </div>
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`w-full flex items-center gap-3 rounded-md px-2.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#0284c7] bg-sky-50/70'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#0284c7]' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Dataset Switcher */}
          <div className="border-t border-slate-100 pt-5 space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="workspace-select"
                className="text-xs font-semibold text-slate-600"
              >
                Integration Workspace
              </label>
              <button
                type="button"
                disabled={mutatingBusy || userRole === 'viewer'}
                onClick={handleResetWorkspace}
                title="Reset workspace to preset defaults"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5e72e4] hover:text-[#4c60d3] disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            </div>
            <select
              id="workspace-select"
              disabled={mutatingBusy || !workspace}
              value={workspace?.workspaceId ?? ''}
              onChange={(e) => handleSelectWorkspace(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-[#0284c7] focus:outline-none"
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
                  className="font-semibold text-slate-600"
                >
                  Confidence Threshold
                </label>
                <span className="font-mono tabular-nums font-semibold text-[#0284c7]">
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
                className="w-full accent-[#0284c7]"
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
              className="block text-xs font-semibold text-slate-600"
            >
              Active Access Role
            </label>
            <select
              id="role-select"
              value={userRole}
              onChange={(e) => setUserRole(e.target.value as UserRole)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-[#0284c7] focus:outline-none"
            >
              <option value="data_engineer">Data Engineer (Full Access)</option>
              <option value="reviewer">Human Reviewer (Verify & ETL)</option>
              <option value="viewer">Viewer (Read-Only)</option>
            </select>
          </div>

          {/* 10-Stage Workflow Progress */}
          <div className="border-t border-slate-100 pt-5 space-y-2.5">
            <div className="text-xs font-semibold text-slate-600">
              Workflow Stages
            </div>
            <ul className="space-y-1.5">
              {pipelineChecklist.map((step) => (
                <li
                  key={step.label}
                  className="flex items-center gap-2 text-xs text-slate-600"
                >
                  {step.done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#10b981] shrink-0" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                  )}
                  <span className={step.done ? 'text-slate-900 font-medium' : 'text-slate-500'}>
                    {step.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>

      {/* Main Content Area with Vibrant Notus Sky Blue Top Band */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="bg-[#0284c7] pb-24 pt-4 px-6 lg:px-8">
          {/* Top Bar Contract inside Sky Blue Header */}
          <header className="flex items-center justify-between gap-8 pb-6">
            <h1 className="text-sm font-semibold tracking-wide text-white whitespace-nowrap shrink-0">
              {activeTabMeta[activeTab]}
            </h1>

            <nav className="hidden xl:flex items-center gap-6 text-xs font-medium text-sky-100">
              {navItems.map(({ id, label }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-white text-white'
                        : 'border-transparent text-sky-100/80 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>

            <div className="shrink-0">
              <button
                type="button"
                disabled={matchingBusy || loading || userRole === 'viewer'}
                onClick={handleRunMatching}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#0284c7] shadow-sm hover:bg-sky-50 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {matchingBusy ? 'Matching...' : 'Run Pipeline'}
              </button>
            </div>
          </header>

          {/* 4 Signature Notus KPI Stat Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <button
              type="button"
              onClick={() => setActiveTab('sources')}
              className="notus-card p-4 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500">
                    Extracted Attributes
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-800">
                    {extractedAttrCount}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#ef4444] text-white shadow-sm">
                  <Database className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-500">
                <span className="font-semibold text-[#10b981] font-mono tabular-nums">
                  {connectedSourcesCount}/{totalSourcesCount}
                </span>{' '}
                sources connected
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('review')}
              className="notus-card p-4 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500">
                    Pending Review
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-800">
                    {pendingReviewCount}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f97316] text-white shadow-sm">
                  <ClipboardCheck className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-500">
                <span className="font-semibold text-[#f97316] font-mono tabular-nums">
                  {autoApprovedCount}
                </span>{' '}
                auto-approved mappings
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('graph')}
              className="notus-card p-4 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500">
                    Graph Alignments
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-800">
                    {equivEdgeCount}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#ec4899] text-white shadow-sm">
                  <Network className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-500">
                <span className="font-semibold text-[#ec4899] font-mono tabular-nums">
                  {totalGraphNodes}
                </span>{' '}
                nodes in Knowledge Graph
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('etl')}
              className="notus-card p-4 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500">
                    F1-Score Benchmark
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-800">
                    {f1ScorePct}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0ea5e9] text-white shadow-sm">
                  <BarChart3 className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-500">
                <span className="font-semibold text-[#0284c7] font-mono tabular-nums">
                  {latestEtlLoaded !== undefined ? `${latestEtlLoaded} loaded` : 'Not executed'}
                </span>{' '}
                unified target rows
              </div>
            </button>
          </div>
        </div>

        {/* Overlapping Main Content Viewport */}
        <main className="flex-1 min-w-0 px-6 lg:px-8 -mt-16 pb-10 space-y-6">
          {errorBanner && (
            <div className="notus-card border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-start justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-[#ef4444] shrink-0 mt-0.5" />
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
              <div className="notus-card h-48 w-full animate-pulse" />
              <div className="notus-card h-64 w-full animate-pulse" />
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
