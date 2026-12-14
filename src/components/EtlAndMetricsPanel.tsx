import React, { useState } from 'react';
import { Play, Download, GitCommitHorizontal, AlertTriangle } from 'lucide-react';
import type {
  CandidateMatch,
  ETLRunResult,
  EvaluationMetrics,
  TargetSchemaField,
  UserRole,
} from '../types/graphEtl';

interface EtlAndMetricsPanelProps {
  targetEntityName: string;
  targetFields: TargetSchemaField[];
  matches: CandidateMatch[];
  evaluation: EvaluationMetrics | null;
  etlRuns: ETLRunResult[];
  userRole: UserRole;
  etlBusy: boolean;
  onExecuteEtl: () => Promise<void>;
}

export const EtlAndMetricsPanel: React.FC<EtlAndMetricsPanelProps> = ({
  targetEntityName,
  targetFields,
  matches,
  evaluation,
  etlRuns,
  userRole,
  etlBusy,
  onExecuteEtl,
}) => {
  const [selectedLineageIdx, setSelectedLineageIdx] = useState(0);

  const latestRun = etlRuns[0] ?? null;
  const approvedCount = matches.filter(
    (m) =>
      (m.status === 'auto_approved' || m.status === 'approved' || m.status === 'remapped') &&
      m.targetFieldId !== 'NO_MATCH'
  ).length;

  const selectedLineage = latestRun?.lineageLog[selectedLineageIdx] ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            05. ETL Execution & Experimental Evaluation
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Extracts records from PostgreSQL, MongoDB, and Neo4j, applies Knowledge Graph transformations, resolves entities into <span className="font-mono">{targetEntityName}</span>, and benchmarks matching precision, recall, and execution speedup.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {latestRun && (
            <>
              <a
                href={`/api/etl/export/${latestRun.id}?format=csv`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </a>
              <a
                href={`/api/etl/export/${latestRun.id}?format=json`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" /> Export JSON
              </a>
            </>
          )}
          <button
            type="button"
            disabled={etlBusy || userRole === 'viewer' || approvedCount === 0}
            onClick={onExecuteEtl}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            {etlBusy ? 'Executing ETL...' : 'Execute ETL Pipeline'}
          </button>
        </div>
      </div>

      {/* Experimental Evaluation & Benchmark Metrics */}
      {evaluation && (
        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              Benchmark Evaluation (Ground Truth & Latency Comparison)
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Threshold τ = {evaluation.thresholdUsed.toFixed(2)} · TP {evaluation.truePositives} / FP {evaluation.falsePositives} / FN {evaluation.falseNegatives}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Mapping Precision</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {(evaluation.precision * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Correct active mappings / total predicted
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Mapping Recall</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {(evaluation.recall * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Retrieved valid mappings / ground truth
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">F1-Score</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-700">
                {(evaluation.f1Score * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {evaluation.autoApprovedCount} auto · {evaluation.humanReviewedCount} reviewed
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Matching Speedup</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-blue-700">
                {evaluation.speedupFactor}x
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {(evaluation.totalAutomatedMs / 1000).toFixed(2)}s vs {(evaluation.estimatedManualMs / 1000).toFixed(0)}s manual
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
            <span>
              Pipeline stage latencies: Embedding{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {evaluation.embeddingTimeMs} ms
              </strong>{' '}
              · Vector Search{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {evaluation.vectorSearchTimeMs} ms
              </strong>{' '}
              · Gemini LLM Re-Ranking{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {evaluation.llmRankingTimeMs} ms
              </strong>
            </span>
            <span className="text-slate-500">
              Conventional ETL (Talend / NiFi) requires manual field mapping per source.
            </span>
          </div>
        </div>
      )}

      {/* ETL Results */}
      {!latestRun ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            Ready to Transform & Load
          </h3>
          <p className="mt-2 text-sm text-slate-600 max-w-lg mx-auto">
            {approvedCount > 0
              ? `${approvedCount} verified schema mappings are active in the Knowledge Graph. Execute the ETL pipeline to unify records from all connected databases.`
              : 'Run Semantic Matching first so approved mappings exist in the Knowledge Graph.'}
          </p>
          {approvedCount > 0 && (
            <button
              type="button"
              disabled={etlBusy || userRole === 'viewer'}
              onClick={onExecuteEtl}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Run Extract, Transform & Load
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* ETL Run Summary Strip */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Extracted Source Rows</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {latestRun.extractedCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Field Transformations</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {latestRun.transformedCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Unified Target Records</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-emerald-700">
                {latestRun.loadedCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">ETL Execution Time</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {latestRun.durationMs} ms
              </div>
            </div>
          </div>

          {latestRun.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Transformation Warnings ({latestRun.warnings.length})
              </div>
              <ul className="list-disc pl-5 text-xs text-amber-800 space-y-0.5">
                {latestRun.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Unified Target Database Table */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Loaded Target Table ({targetEntityName})
              </h3>
              <span className="text-xs text-slate-500">
                Click any row to inspect field-level transformation lineage
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                    {targetFields.map((tf) => (
                      <th key={tf.id} className="py-2.5 px-4 font-mono whitespace-nowrap">
                        {tf.fieldName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {latestRun.targetRecords.map((rec, idx) => (
                    <tr
                      key={idx}
                      onClick={() => setSelectedLineageIdx(idx)}
                      className={`cursor-pointer transition-colors ${
                        selectedLineageIdx === idx ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      {targetFields.map((tf) => (
                        <td
                          key={tf.id}
                          className="py-2.5 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap"
                        >
                          {rec[tf.fieldName] !== undefined && rec[tf.fieldName] !== null
                            ? String(rec[tf.fieldName])
                            : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-Record Data Lineage */}
          {selectedLineage && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <GitCommitHorizontal className="h-4 w-4 text-blue-600" />
                  Record Lineage: <span className="font-mono">{selectedLineage.targetRecordId}</span>
                </div>
                <div className="text-xs text-slate-600">
                  Merged from: {selectedLineage.contributingSources.join(' · ')}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-4">Source Attribute</th>
                      <th className="py-2 px-4">Target Field</th>
                      <th className="py-2 px-4">Rule Applied</th>
                      <th className="py-2 px-4">Raw Value</th>
                      <th className="py-2 pl-4">Transformed Output</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {selectedLineage.transformationsApplied.map((tr, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-4 text-slate-700">{tr.sourceAttr}</td>
                        <td className="py-2 px-4 text-slate-900">{tr.targetField}</td>
                        <td className="py-2 px-4 text-blue-700">{tr.rule}</td>
                        <td className="py-2 px-4 text-slate-500">{tr.before}</td>
                        <td className="py-2 pl-4 text-emerald-700 font-medium">{tr.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
