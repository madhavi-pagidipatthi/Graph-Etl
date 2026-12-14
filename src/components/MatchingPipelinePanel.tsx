import React, { useMemo, useState } from 'react';
import { Search, Play, ArrowRight, AlertCircle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { CandidateMatch, NormalizedAttribute, UserRole } from '../types/graphEtl';

interface MatchingPipelinePanelProps {
  attributes: NormalizedAttribute[];
  matches: CandidateMatch[];
  confidenceThreshold: number;
  userRole: UserRole;
  matchingBusy: boolean;
  onRunMatching: () => Promise<void>;
  onJumpToReview: () => void;
}

type FilterMode = 'all' | 'auto_approved' | 'needs_review' | 'human_verified' | 'rejected';

export const MatchingPipelinePanel: React.FC<MatchingPipelinePanelProps> = ({
  attributes,
  matches,
  confidenceThreshold,
  userRole,
  matchingBusy,
  onRunMatching,
  onJumpToReview,
}) => {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  const filteredMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return matches.filter((m) => {
      if (filter === 'auto_approved' && m.status !== 'auto_approved') return false;
      if (filter === 'needs_review' && m.status !== 'needs_review') return false;
      if (filter === 'human_verified' && m.status !== 'approved' && m.status !== 'remapped')
        return false;
      if (filter === 'rejected' && m.status !== 'rejected') return false;

      if (!q) return true;
      return (
        m.fieldName.toLowerCase().includes(q) ||
        m.sourceName.toLowerCase().includes(q) ||
        m.targetFieldName.toLowerCase().includes(q) ||
        m.rationale.toLowerCase().includes(q)
      );
    });
  }, [matches, filter, searchTerm]);

  const counts = useMemo(() => {
    return {
      all: matches.length,
      auto_approved: matches.filter((m) => m.status === 'auto_approved').length,
      needs_review: matches.filter((m) => m.status === 'needs_review').length,
      human_verified: matches.filter(
        (m) => m.status === 'approved' || m.status === 'remapped'
      ).length,
      rejected: matches.filter((m) => m.status === 'rejected').length,
    };
  }, [matches]);

  const selectedMatch =
    matches.find((m) => m.id === selectedMatchId) ?? filteredMatches[0] ?? null;

  const renderStatus = (status: CandidateMatch['status']) => {
    switch (status) {
      case 'auto_approved':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            Auto-Approved
          </span>
        );
      case 'approved':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            Human Approved
          </span>
        );
      case 'remapped':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            Human Remapped
          </span>
        );
      case 'needs_review':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            Needs Review
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
            <XCircle className="h-3.5 w-3.5 shrink-0" />
            Rejected / No Match
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            02. Semantic Embeddings, Vector Search & LLM Ranking
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Embeds normalized attributes with Gemini Embeddings, retrieves top-3 candidates via cosine vector similarity, re-ranks contextually using Gemini, and routes uncertain matches below threshold{' '}
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {confidenceThreshold.toFixed(2)}
            </span>{' '}
            to human review.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {counts.needs_review > 0 && (
            <button
              type="button"
              onClick={onJumpToReview}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap"
            >
              Verify {counts.needs_review} Uncertain
            </button>
          )}
          <button
            type="button"
            disabled={matchingBusy || userRole === 'viewer' || attributes.length === 0}
            onClick={onRunMatching}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            {matchingBusy ? 'Running AI Pipeline...' : matches.length > 0 ? 'Re-run Semantic Match' : 'Run Semantic Match'}
          </button>
        </div>
      </div>

      {/* Empty State */}
      {!matchingBusy && matches.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            Semantic Matching Not Yet Executed
          </h3>
          <p className="mt-2 text-sm text-slate-600 max-w-lg mx-auto">
            {attributes.length} normalized attributes are extracted across your connected databases. Run the semantic matching pipeline to compute vector embeddings, cosine similarity candidates, and LLM confidence scores.
          </p>
          <button
            type="button"
            disabled={userRole === 'viewer' || attributes.length === 0}
            onClick={onRunMatching}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            Run Embeddings & LLM Ranking
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {matchingBusy && (
        <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-4 px-5 py-3.5 animate-pulse">
              <div className="h-3.5 w-48 rounded bg-slate-200" />
              <div className="h-3.5 w-36 rounded bg-slate-100" />
              <div className="h-3.5 w-24 rounded bg-slate-200" />
              <div className="h-3.5 w-28 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      )}

      {/* Populated Results */}
      {!matchingBusy && matches.length > 0 && (
        <>
          {/* Filter Controls & Search */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['all', `All (${counts.all})`],
                  ['auto_approved', `Auto-Approved (${counts.auto_approved})`],
                  ['needs_review', `Needs Review (${counts.needs_review})`],
                  ['human_verified', `Human Verified (${counts.human_verified})`],
                  ['rejected', `Rejected (${counts.rejected})`],
                ] as [FilterMode, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter attributes or targets..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            {/* Matches Table */}
            <div className="xl:col-span-2 overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4">Source Attribute</th>
                    <th className="py-2.5 px-4">Target Field</th>
                    <th className="py-2.5 px-3 text-right">Vector</th>
                    <th className="py-2.5 px-3 text-right">LLM</th>
                    <th className="py-2.5 px-3 text-right">Confidence</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredMatches.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                        No matches match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredMatches.map((m) => {
                      const isSelected = selectedMatch?.id === m.id;
                      return (
                        <tr
                          key={m.id}
                          onClick={() => setSelectedMatchId(m.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-2.5 px-4">
                            <div className="font-mono font-medium text-slate-900">
                              {m.fieldName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {m.sourceName} · {m.entityName}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="inline-flex items-center gap-1.5 font-mono font-medium text-slate-900">
                              <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
                              {m.targetFieldName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {m.transformationRule}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {(m.vectorSimilarity * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {(m.llmScore * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {(m.combinedConfidence * 100).toFixed(1)}%
                            {m.feedbackBoost !== 0 && (
                              <span
                                className={`block text-[10px] ${
                                  m.feedbackBoost > 0 ? 'text-emerald-600' : 'text-red-600'
                                }`}
                              >
                                {m.feedbackBoost > 0 ? '+' : ''}
                                {(m.feedbackBoost * 100).toFixed(0)}% fb
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {renderStatus(m.status)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Candidate Inspector */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5 h-fit">
              {selectedMatch ? (
                <>
                  <div className="border-b border-slate-100 pb-3">
                    <div className="text-xs text-slate-500">
                      {selectedMatch.sourceName} · {selectedMatch.entityName}
                    </div>
                    <h3 className="mt-0.5 font-mono text-base font-semibold text-slate-900">
                      {selectedMatch.fieldName}
                    </h3>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-700">
                      LLM Contextual Rationale
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {selectedMatch.rationale}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-700">
                      Top-3 Vector Index Candidates
                    </div>
                    <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                      {selectedMatch.topVectorCandidates.map((cand, idx) => (
                        <div
                          key={cand.targetFieldId}
                          className="flex items-center justify-between px-3 py-2 text-xs"
                        >
                          <span className="font-mono text-slate-800">
                            {idx + 1}. {cand.targetFieldName}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {(cand.vectorSimilarity * 100).toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                    <div>
                      <div className="text-slate-500">Transform Rule</div>
                      <div className="mt-0.5 font-mono font-medium text-slate-900">
                        {selectedMatch.transformationRule}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Decision</div>
                      <div className="mt-0.5">{renderStatus(selectedMatch.status)}</div>
                    </div>
                  </div>

                  {selectedMatch.status === 'needs_review' && (
                    <div className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-xs text-amber-900">
                      <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        Confidence {(selectedMatch.combinedConfidence * 100).toFixed(1)}% is below threshold {(confidenceThreshold * 100).toFixed(0)}%. Verify this mapping in the Review Queue before ETL execution.
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-xs text-slate-500 py-8 text-center">
                  Select a row to inspect vector candidates and LLM reasoning.
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
