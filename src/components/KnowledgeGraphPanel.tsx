import React, { useEffect, useMemo, useState } from 'react';
import { Search, Network } from 'lucide-react';
import type { KnowledgeGraphData, KnowledgeGraphEdge, KnowledgeGraphNode } from '../types/graphEtl';

interface KnowledgeGraphPanelProps {
  graph: KnowledgeGraphData;
  onQueryGraph: (filterTerm: string) => Promise<{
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
  }>;
}

interface PositionedNode extends KnowledgeGraphNode {
  x: number;
  y: number;
}

const NODE_COLORS: Record<KnowledgeGraphNode['kind'], { fill: string; stroke: string; text: string }> = {
  source_db: { fill: '#E0F2FE', stroke: '#0284C7', text: '#0C4A6E' },
  source_entity: { fill: '#F1F5F9', stroke: '#64748B', text: '#1E293B' },
  source_attr: { fill: '#FFFFFF', stroke: '#94A3B8', text: '#1E293B' },
  target_field: { fill: '#ECFDF5', stroke: '#10B981', text: '#065F46' },
  target_entity: { fill: '#324054', stroke: '#324054', text: '#FFFFFF' },
};

export const KnowledgeGraphPanel: React.FC<KnowledgeGraphPanelProps> = ({
  graph,
  onQueryGraph,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [queryTerm, setQueryTerm] = useState('');
  const [queryResult, setQueryResult] = useState<{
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
  } | null>(null);

  useEffect(() => {
    let active = true;
    onQueryGraph(queryTerm)
      .then((res) => {
        if (active) setQueryResult(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [graph, queryTerm, onQueryGraph]);

  const layout = useMemo(() => {
    const colOrder: KnowledgeGraphNode['kind'][] = [
      'source_db',
      'source_entity',
      'source_attr',
      'target_field',
      'target_entity',
    ];
    const colX: Record<KnowledgeGraphNode['kind'], number> = {
      source_db: 110,
      source_entity: 310,
      source_attr: 540,
      target_field: 830,
      target_entity: 1060,
    };

    const grouped: Record<KnowledgeGraphNode['kind'], KnowledgeGraphNode[]> = {
      source_db: [],
      source_entity: [],
      source_attr: [],
      target_field: [],
      target_entity: [],
    };
    for (const node of graph.nodes) {
      grouped[node.kind].push(node);
    }

    const maxCount = Math.max(
      ...colOrder.map((k) => grouped[k].length),
      4
    );
    const height = Math.max(460, maxCount * 42 + 80);

    const positioned = new Map<string, PositionedNode>();
    for (const kind of colOrder) {
      const list = grouped[kind];
      const step = height / (list.length + 1);
      list.forEach((n, idx) => {
        positioned.set(n.id, {
          ...n,
          x: colX[kind],
          y: Math.round(step * (idx + 1)),
        });
      });
    }

    return { positioned, height, width: 1180 };
  }, [graph]);

  const selectedNode = selectedNodeId ? layout.positioned.get(selectedNodeId) ?? null : null;
  const selectedEdge = selectedEdgeId
    ? graph.edges.find((e) => e.id === selectedEdgeId) ?? null
    : null;

  const equivCount = graph.edges.filter((e) => e.relation === 'EQUIVALENT_TO').length;
  const peerCount = graph.edges.filter((e) => e.relation === 'PEER_EQUIVALENT').length;

  return (
    <div className="space-y-6">
      <div className="notus-card px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            04. Neo4j Knowledge Graph & Mapping Repository
          </h2>
          <p className="mt-1 text-xs text-slate-500 max-w-2xl">
            Stores approved schema alignments as graph nodes and typed relationships (<span className="font-mono text-[#5e72e4]">EQUIVALENT_TO</span> and cross-database <span className="font-mono text-[#f97316]">PEER_EQUIVALENT</span>) for reuse across ETL runs.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-600">
          <span>{graph.nodes.length} nodes</span>
          <span aria-hidden="true">·</span>
          <span>{equivCount} schema mappings</span>
          <span aria-hidden="true">·</span>
          <span>{peerCount} cross-DB equivalences</span>
        </div>
      </div>

      {/* Interactive SVG Graph Canvas */}
      <div className="notus-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <Network className="h-4 w-4 text-[#0284c7]" />
            Schema Alignment Topology (Click any node or edge to inspect)
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs border border-[#0284c7] bg-sky-100" />
              Source DB
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-400 bg-white" />
              Source Attribute
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs border border-[#10b981] bg-emerald-50" />
              Canonical Target Field
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-[#5e72e4]" />
              EQUIVALENT_TO
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-[#ec4899]" />
              Feedback Verified
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t border-dashed border-[#f97316]" />
              PEER_EQUIVALENT
            </span>
          </div>
        </div>

        {equivCount === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No approved attribute mappings in the Knowledge Graph yet. Run Semantic Matching to align source attributes to the canonical target schema.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              className="w-full min-w-[900px] h-auto select-none"
            >
              {/* Column Headers */}
              <text x="110" y="24" textAnchor="middle" className="fill-slate-400 text-[11px] font-medium">
                Source Databases
              </text>
              <text x="310" y="24" textAnchor="middle" className="fill-slate-400 text-[11px] font-medium">
                Entities / Collections
              </text>
              <text x="540" y="24" textAnchor="middle" className="fill-slate-400 text-[11px] font-medium">
                Source Attributes
              </text>
              <text x="830" y="24" textAnchor="middle" className="fill-slate-400 text-[11px] font-medium">
                Target Attributes
              </text>
              <text x="1060" y="24" textAnchor="middle" className="fill-slate-400 text-[11px] font-medium">
                Unified Entity
              </text>

              {/* Edges */}
              {graph.edges.map((edge: KnowledgeGraphEdge) => {
                const src = layout.positioned.get(edge.source);
                const tgt = layout.positioned.get(edge.target);
                if (!src || !tgt) return null;

                const isSelected = selectedEdgeId === edge.id;
                const isConnectedToSelectedNode =
                  selectedNodeId === edge.source || selectedNodeId === edge.target;

                if (edge.relation === 'PEER_EQUIVALENT') {
                  const curveOffset = -45 - Math.abs(src.y - tgt.y) * 0.15;
                  const pathD = `M ${src.x - 62} ${src.y} Q ${src.x + curveOffset} ${(src.y + tgt.y) / 2} ${tgt.x - 62} ${tgt.y}`;
                  return (
                    <path
                      key={edge.id}
                      d={pathD}
                      fill="none"
                      stroke={isSelected || isConnectedToSelectedNode ? '#EA580C' : '#F97316'}
                      strokeOpacity={isSelected || isConnectedToSelectedNode ? 0.95 : 0.45}
                      strokeWidth={isSelected ? 2.2 : 1.2}
                      strokeDasharray="4 3"
                      className="cursor-pointer"
                      onClick={() => {
                        setSelectedEdgeId(edge.id);
                        setSelectedNodeId(null);
                      }}
                    />
                  );
                }

                const isEquiv = edge.relation === 'EQUIVALENT_TO';
                const strokeColor = isEquiv
                  ? edge.learnedFromFeedback
                    ? '#EC4899'
                    : '#5E72E4'
                  : '#CBD5E1';

                const midX = (src.x + tgt.x) / 2;
                const pathD = `M ${src.x + 62} ${src.y} C ${midX} ${src.y}, ${midX} ${tgt.y}, ${tgt.x - 62} ${tgt.y}`;

                return (
                  <path
                    key={edge.id}
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeOpacity={
                      selectedNodeId
                        ? isConnectedToSelectedNode
                          ? 0.95
                          : 0.15
                        : isEquiv
                          ? 0.72
                          : 0.5
                    }
                    strokeWidth={isSelected ? 2.5 : isEquiv ? 1.75 : 1}
                    className="cursor-pointer transition-opacity"
                    onClick={() => {
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeId(null);
                    }}
                  />
                );
              })}

              {/* Nodes */}
              {Array.from(layout.positioned.values()).map((node) => {
                const style = NODE_COLORS[node.kind];
                const isSelected = selectedNodeId === node.id;
                const width = 136;
                const height = 28;
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x - width / 2}, ${node.y - height / 2})`}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedNodeId(node.id);
                      setSelectedEdgeId(null);
                    }}
                  >
                    <rect
                      width={width}
                      height={height}
                      rx={6}
                      fill={style.fill}
                      stroke={isSelected ? '#0284C7' : style.stroke}
                      strokeWidth={isSelected ? 2 : 1}
                    />
                    <text
                      x={width / 2}
                      y={height / 2 + 4}
                      textAnchor="middle"
                      fill={style.text}
                      className="text-[11px] font-mono font-medium"
                    >
                      {node.label.length > 17 ? node.label.slice(0, 16) + '…' : node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {/* Selected Node / Edge Detail Bar */}
        {(selectedNode || selectedEdge) && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs flex flex-wrap items-center justify-between gap-3">
            {selectedNode && (
              <div>
                <span className="font-mono font-semibold text-slate-900">
                  {selectedNode.label}
                </span>{' '}
                <span className="text-slate-500">
                  · Kind: {selectedNode.kind.replace('_', ' ')}
                  {selectedNode.meta ? ` · ${selectedNode.meta}` : ''}
                </span>
              </div>
            )}
            {selectedEdge && (
              <div>
                <span className="font-mono font-semibold text-slate-900">
                  {selectedEdge.relation}
                </span>
                {selectedEdge.confidence !== undefined && (
                  <span className="text-slate-600 font-mono tabular-nums">
                    {' '}
                    · Confidence {(selectedEdge.confidence * 100).toFixed(1)}%
                  </span>
                )}
                {selectedEdge.transformationRule && (
                  <span className="text-slate-600 font-mono">
                    {' '}
                    · Rule: {selectedEdge.transformationRule}
                  </span>
                )}
                {selectedEdge.learnedFromFeedback && (
                  <span className="text-emerald-700 font-medium">
                    {' '}
                    · Verified via Human Feedback
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
              className="text-slate-500 hover:text-slate-800"
            >
              Clear Selection
            </button>
          </div>
        )}
      </div>

      {/* Cypher Graph Query Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="notus-dark-card p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">
            Cypher Triple Query
          </h3>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={queryTerm}
              onChange={(e) => setQueryTerm(e.target.value)}
              placeholder="Search node, field, or relation..."
              className="w-full rounded-lg border-0 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-[#0ea5e9] focus:outline-none"
            />
          </div>
          <pre className="overflow-x-auto rounded-lg border border-slate-600/70 bg-slate-900/60 p-3.5 font-mono text-[11px] text-sky-100 leading-relaxed">
            {queryResult?.cypherPreview ??
              'MATCH (s)-[r:EQUIVALENT_TO]->(o) RETURN s, r, o;'}
          </pre>
        </div>

        <div className="notus-card lg:col-span-2 overflow-x-auto max-h-72">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50">
              <tr className="notus-table-head text-[11px] font-semibold">
                <th className="py-3 px-4">Subject Node</th>
                <th className="py-3 px-4">Relationship</th>
                <th className="py-3 px-4">Object Node</th>
                <th className="py-3 px-4 text-right">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {!queryResult || queryResult.triples.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-slate-500">
                    No matching graph relationships found.
                  </td>
                </tr>
              ) : (
                queryResult.triples.slice(0, 40).map((t, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-2 px-4 font-mono text-slate-800">{t.subject}</td>
                    <td className="py-2 px-4 font-mono text-[#5e72e4] font-medium">{t.predicate}</td>
                    <td className="py-2 px-4 font-mono text-slate-800">{t.object}</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-600">
                      {t.confidence !== undefined
                        ? `${(t.confidence * 100).toFixed(1)}%`
                        : '—'}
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
