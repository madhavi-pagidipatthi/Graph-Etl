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

  const chartMatches = matches.slice(0, 12);
  const lineWidth = 560;
  const lineHeight = 200;
  const padX = 36;
  const padY = 24;
  const plotW = lineWidth - padX * 2;
  const plotH = lineHeight - padY * 2;

  const toLinePath = (values: number[]) => {
    if (values.length === 0) return '';
    return values
      .map((v, i) => {
        const x = values.length === 1 ? padX + plotW / 2 : padX + (i / (values.length - 1)) * plotW;
        const y = padY + (1 - Math.max(0, Math.min(1, v))) * plotH;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const sourceGroups = Array.from(
    matches.reduce((acc, m) => {
      const entry = acc.get(m.sourceName) ?? { total: 0, approved: 0 };
      entry.total += 1;
      if (m.status === 'auto_approved' || m.status === 'approved' || m.status === 'remapped') {
        entry.approved += 1;
      }
      acc.set(m.sourceName, entry);
      return acc;
    }, new Map<string, { total: number; approved: number }>())
  );
  const maxBar = Math.max(1, ...sourceGroups.map(([, g]) => Math.max(g.total, g.approved)));

  return (
    <div className="space-y-8">
      <div className="notus-card px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            05. ETL Execution & Experimental Evaluation
          </h2>
          <p className="mt-1 text-xs text-slate-500 max-w-2xl">
            Extracts records from PostgreSQL, MongoDB, and Neo4j, applies Knowledge Graph transformations, resolves entities into <span className="font-mono text-[#0284c7]">{targetEntityName}</span>, and benchmarks matching precision, recall, and execution speedup.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {latestRun && (
            <>
              <a
                href={`/api/etl/export/${latestRun.id}?format=csv`}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </a>
              <a
                href={`/api/etl/export/${latestRun.id}?format=json`}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" /> Export JSON
              </a>
            </>
          )}
          <button
            type="button"
            disabled={etlBusy || userRole === 'viewer' || approvedCount === 0}
            onClick={onExecuteEtl}
            className="inline-flex items-center gap-2 rounded-md bg-[#5e72e4] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#4c60d3] disabled:opacity-50 whitespace-nowrap transition-colors"
          >
            <Play className="h-3.5 w-3.5" />
            {etlBusy ? 'Executing ETL...' : 'Execute ETL Pipeline'}
          </button>
        </div>
      </div>

      {/* Signature Notus Dual-Chart Overview Row (Live Workspace Data) */}
      {evaluation && matches.length > 0 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          {/* Dark Navy-Slate Overview Chart */}
          <div className="notus-dark-card xl:col-span-2 p-6 text-white space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold tracking-wider text-slate-300">
                  Overview
                </div>
                <h3 className="text-lg font-semibold text-white">
                  Attribute Confidence Profile
                </h3>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-200">
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block h-2.5 w-5 rounded-xs bg-white" />
                  Combined Score
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block h-2.5 w-5 rounded-xs bg-[#5e72e4]" />
                  Vector Similarity
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <svg viewBox={`0 0 ${lineWidth} ${lineHeight}`} className="w-full h-52 min-w-[460px]">
                {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                  const y = padY + (1 - tick) * plotH;
                  return (
                    <g key={tick}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={lineWidth - padX}
                        y2={y}
                        stroke="#475569"
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                      <text x={padX - 8} y={y + 4} textAnchor="end" className="fill-slate-300 text-[10px] font-mono">
                        {Math.round(tick * 100)}
                      </text>
                    </g>
                  );
                })}
                <path
                  d={toLinePath(chartMatches.map((m) => m.vectorSimilarity))}
                  fill="none"
                  stroke="#5e72e4"
                  strokeWidth={2.5}
                />
                <path
                  d={toLinePath(chartMatches.map((m) => m.combinedConfidence))}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={2.5}
                />
                {chartMatches.map((m, i) => {
                  const x =
                    chartMatches.length === 1
                      ? padX + plotW / 2
                      : padX + (i / (chartMatches.length - 1)) * plotW;
                  const yComb = padY + (1 - m.combinedConfidence) * plotH;
                  const yVec = padY + (1 - m.vectorSimilarity) * plotH;
                  return (
                    <g key={m.id}>
                      <circle cx={x} cy={yVec} r={3} fill="#5e72e4" />
                      <circle cx={x} cy={yComb} r={3} fill="#ffffff" />
                      {i % Math.max(1, Math.floor(chartMatches.length / 6)) === 0 && (
                        <text
                          x={x}
                          y={lineHeight - 4}
                          textAnchor="middle"
                          className="fill-slate-300 text-[9px] font-mono"
                        >
                          {m.fieldName.length > 9 ? m.fieldName.slice(0, 8) + '…' : m.fieldName}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Crisp White Performance Bar Card (Pink & Indigo Notus Bars) */}
          <div className="notus-card p-6 flex flex-col justify-between space-y-4">
            <div>
              <div className="text-[11px] font-semibold tracking-wider text-slate-400">
                Performance
              </div>
              <h3 className="text-lg font-semibold text-slate-800">
                Mappings by Source
              </h3>
            </div>

            <div className="flex items-end justify-around gap-4 h-44 pt-4 border-b border-slate-100">
              {sourceGroups.map(([sourceName, counts]) => {
                const totalH = Math.round((counts.total / maxBar) * 100);
                const approvedH = Math.round((counts.approved / maxBar) * 100);
                return (
                  <div key={sourceName} className="flex flex-col items-center gap-2 flex-1 min-w-0">
                    <div className="flex items-end gap-1.5 h-32 w-full justify-center">
                      <div
                        title={`${sourceName}: ${counts.total} total attributes`}
                        className="w-3.5 rounded-t bg-[#ec4899] transition-all"
                        style={{ height: `${Math.max(8, totalH)}%` }}
                      />
                      <div
                        title={`${sourceName}: ${counts.approved} active mappings`}
                        className="w-3.5 rounded-t bg-[#5e72e4] transition-all"
                        style={{ height: `${Math.max(4, approvedH)}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-medium text-slate-600 truncate max-w-[90px]">
                      {sourceName.split(' ')[0]}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-5 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-4 rounded-xs bg-[#ec4899]" />
                Total
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-4 rounded-xs bg-[#5e72e4]" />
                Approved
              </span>
            </div>
          </div>
        </div>
      )}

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
            <div className="notus-card p-4">
              <div className="text-xs text-slate-500">Mapping Precision</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-800">
                {(evaluation.precision * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Correct active mappings / total predicted
              </div>
            </div>

            <div className="notus-card p-4">
              <div className="text-xs text-slate-500">Mapping Recall</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-800">
                {(evaluation.recall * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Retrieved valid mappings / ground truth
              </div>
            </div>

            <div className="notus-card p-4">
              <div className="text-xs text-slate-500">F1-Score</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#10b981]">
                {(evaluation.f1Score * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {evaluation.autoApprovedCount} auto · {evaluation.humanReviewedCount} reviewed
              </div>
            </div>

            <div className="notus-card p-4">
              <div className="text-xs text-slate-500">Matching Speedup</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#0284c7]">
                {evaluation.speedupFactor}x
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {(evaluation.totalAutomatedMs / 1000).toFixed(2)}s vs {(evaluation.estimatedManualMs / 1000).toFixed(0)}s manual
              </div>
            </div>
          </div>

          <div className="notus-card px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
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
        <div className="notus-card p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            Ready to Transform & Load
          </h3>
          <p className="mt-2 text-sm text-slate-500 max-w-lg mx-auto">
            {approvedCount > 0
              ? `${approvedCount} verified schema mappings are active in the Knowledge Graph. Execute the ETL pipeline to unify records from all connected databases.`
              : 'Run Semantic Matching first so approved mappings exist in the Knowledge Graph.'}
          </p>
          {approvedCount > 0 && (
            <button
              type="button"
              disabled={etlBusy || userRole === 'viewer'}
              onClick={onExecuteEtl}
              className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#5e72e4] px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#4c60d3] disabled:opacity-50"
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
            <div className="notus-card p-4">
              <div className="text-xs text-slate-500">Extracted Source Rows</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-800">
                {latestRun.extractedCount}
              </div>
            </div>
            <div className="notus-card p-4">
              <div className="text-xs text-slate-500">Field Transformations</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-800">
                {latestRun.transformedCount}
              </div>
            </div>
            <div className="notus-card p-4">
              <div className="text-xs text-slate-500">Unified Target Records</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-[#10b981]">
                {latestRun.loadedCount}
              </div>
            </div>
            <div className="notus-card p-4">
              <div className="text-xs text-slate-500">ETL Execution Time</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-[#0284c7]">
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

            <div className="notus-card overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="notus-table-head text-[11px] font-semibold">
                    {targetFields.map((tf) => (
                      <th key={tf.id} className="py-3 px-4 font-mono whitespace-nowrap">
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
            <div className="notus-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <GitCommitHorizontal className="h-4 w-4 text-[#0284c7]" />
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
                        <td className="py-2 px-4 text-[#5e72e4]">{tr.rule}</td>
                        <td className="py-2 px-4 text-slate-500">{tr.before}</td>
                        <td className="py-2 pl-4 text-[#10b981] font-medium">{tr.after}</td>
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
