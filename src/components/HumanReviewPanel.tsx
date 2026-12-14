import React, { useState } from 'react';
import { Check, X, RefreshCw, History } from 'lucide-react';
import type {
  CandidateMatch,
  FeedbackMemoryEntry,
  NormalizedAttribute,
  TargetSchemaField,
  TransformationType,
  UserRole,
} from '../types/graphEtl';

interface HumanReviewPanelProps {
  matches: CandidateMatch[];
  attributes: NormalizedAttribute[];
  targetFields: TargetSchemaField[];
  feedbackMemory: FeedbackMemoryEntry[];
  userRole: UserRole;
  busy: boolean;
  onSubmitDecision: (payload: {
    matchId: string;
    decision: 'approved' | 'rejected' | 'remapped';
    targetFieldId?: string;
    transformationRule?: TransformationType;
    note?: string;
  }) => Promise<void>;
  onRerunWithFeedback: () => Promise<void>;
}

const TRANSFORMATION_OPTIONS: { value: TransformationType; label: string }[] = [
  { value: 'direct_copy', label: 'Direct Copy' },
  { value: 'trim_lowercase', label: 'Trim & Lowercase' },
  { value: 'title_case', label: 'Trim & Title Case' },
  { value: 'parse_iso_date', label: 'Parse ISO Date (YYYY-MM-DD)' },
  { value: 'extract_year_to_date', label: 'Year Integer to Date' },
  { value: 'round_numeric', label: 'Round Numeric (2 decimals)' },
  { value: 'normalize_phone', label: 'Normalize Phone Digits' },
  { value: 'cast_string', label: 'Cast to String' },
];

export const HumanReviewPanel: React.FC<HumanReviewPanelProps> = ({
  matches,
  attributes,
  targetFields,
  feedbackMemory,
  userRole,
  busy,
  onSubmitDecision,
  onRerunWithFeedback,
}) => {
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [selectedRules, setSelectedRules] = useState<Record<string, TransformationType>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [showAllMatches, setShowAllMatches] = useState(false);

  const isReadOnly = userRole === 'viewer';
  const uncertainMatches = matches.filter((m) => m.status === 'needs_review');
  const displayList = showAllMatches ? matches : uncertainMatches;

  const attrLookup = new Map(attributes.map((a) => [a.id, a]));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            03. Human-in-the-Loop Verification & Feedback Memory
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Low-confidence and ambiguous schema alignments are routed here for verification. Every approval, remap, or rejection is persisted into Feedback Memory to improve future vector and LLM scoring.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowAllMatches((v) => !v)}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {showAllMatches
              ? `Show Pending Only (${uncertainMatches.length})`
              : `Show All Mappings (${matches.length})`}
          </button>
          <button
            type="button"
            disabled={busy || isReadOnly || feedbackMemory.length === 0}
            onClick={onRerunWithFeedback}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-run Matching with Feedback
          </button>
        </div>
      </div>

      {isReadOnly && (
        <div className="rounded-lg border border-slate-200 bg-slate-100 px-4 py-3 text-xs text-slate-700">
          Signed in as <span className="font-semibold">Viewer</span>. Switch to{' '}
          <span className="font-semibold">Reviewer</span> or{' '}
          <span className="font-semibold">Data Engineer</span> in the workspace sidebar to approve or remap attributes.
        </div>
      )}

      {matches.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          Run Semantic Matching first to populate candidate mappings for verification.
        </div>
      ) : displayList.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            Verification Queue Clear
          </h3>
          <p className="mt-1.5 text-sm text-slate-600">
            All uncertain attributes have been verified. You can toggle &ldquo;Show All Mappings&rdquo; to audit auto-approved rules or proceed to the Knowledge Graph and ETL execution.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {displayList.map((m) => {
            const attr = attrLookup.get(m.sourceAttrId);
            const activeTargetId =
              selectedTargets[m.id] ??
              (m.targetFieldId === 'NO_MATCH'
                ? targetFields[0]?.id ?? ''
                : m.targetFieldId);
            const activeRule = selectedRules[m.id] ?? m.transformationRule;
            const isRemapChanged =
              activeTargetId !== m.targetFieldId && m.targetFieldId !== 'NO_MATCH';

            return (
              <div
                key={m.id}
                className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{m.sourceName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{m.entityName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{attr?.dataType ?? 'string'}</span>
                    </div>
                    <h3 className="mt-1 font-mono text-base font-semibold text-slate-900">
                      {m.fieldName}
                    </h3>
                    {attr && attr.sampleValues.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        Samples:{' '}
                        <span className="font-mono text-slate-700">
                          {attr.sampleValues.join(' | ')}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {(m.combinedConfidence * 100).toFixed(1)}% confidence
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      Vector {(m.vectorSimilarity * 100).toFixed(0)}% · LLM{' '}
                      {(m.llmScore * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{m.rationale}</p>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target Field Mapping
                    </label>
                    <select
                      disabled={isReadOnly || busy}
                      value={activeTargetId}
                      onChange={(e) =>
                        setSelectedTargets((prev) => ({
                          ...prev,
                          [m.id]: e.target.value,
                        }))
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      {targetFields.map((tf) => (
                        <option key={tf.id} value={tf.id}>
                          {tf.fieldName} ({tf.dataType})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ETL Transformation Rule
                    </label>
                    <select
                      disabled={isReadOnly || busy}
                      value={activeRule === 'no_match' ? 'direct_copy' : activeRule}
                      onChange={(e) =>
                        setSelectedRules((prev) => ({
                          ...prev,
                          [m.id]: e.target.value as TransformationType,
                        }))
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      {TRANSFORMATION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Reviewer Note (saved to Feedback Memory)
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly || busy}
                      value={notes[m.id] ?? ''}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      placeholder="e.g. yearOfBirth maps to date_of_birth"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-500">
                    Current state: <strong className="text-slate-800">{m.status.replace('_', ' ')}</strong>
                    {m.reviewedBy ? ` · Verified by ${m.reviewedBy}` : ''}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isReadOnly || busy}
                      onClick={() =>
                        onSubmitDecision({
                          matchId: m.id,
                          decision: 'rejected',
                          note: notes[m.id] || 'Confirmed unrelated attribute',
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" /> Reject Match
                    </button>
                    <button
                      type="button"
                      disabled={isReadOnly || busy}
                      onClick={() =>
                        onSubmitDecision({
                          matchId: m.id,
                          decision:
                            isRemapChanged || m.targetFieldId === 'NO_MATCH'
                              ? 'remapped'
                              : 'approved',
                          targetFieldId: activeTargetId,
                          transformationRule:
                            activeRule === 'no_match' ? 'direct_copy' : activeRule,
                          note: notes[m.id] || '',
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {isRemapChanged || m.targetFieldId === 'NO_MATCH'
                        ? 'Save Remapped Rule'
                        : 'Approve Mapping'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Feedback Memory Audit Log */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-slate-500" />
          <h3 className="text-base font-semibold text-slate-900">
            Reviewer Feedback Memory ({feedbackMemory.length} rules learned)
          </h3>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Attribute</th>
                <th className="py-2.5 px-4">Decision</th>
                <th className="py-2.5 px-4">Target & Transform</th>
                <th className="py-2.5 px-4 text-right">Weight Delta</th>
                <th className="py-2.5 px-4">Reviewer Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {feedbackMemory.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-slate-500">
                    No human feedback recorded yet. Decisions made above automatically tune subsequent semantic matching runs.
                  </td>
                </tr>
              ) : (
                [...feedbackMemory].reverse().map((fb) => (
                  <tr key={fb.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-900">
                      {fb.fieldName}{' '}
                      <span className="text-slate-400">({fb.sourceType})</span>
                    </td>
                    <td className="py-2.5 px-4 font-medium capitalize text-slate-800">
                      {fb.decision}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {fb.targetFieldId} · {fb.transformationRule}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${
                        fb.weightDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {fb.weightDelta >= 0 ? '+' : ''}
                      {(fb.weightDelta * 100).toFixed(0)}%
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {fb.note || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
