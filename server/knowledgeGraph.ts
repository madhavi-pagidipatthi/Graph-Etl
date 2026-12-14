import type {
  CandidateMatch,
  DataSourceConfig,
  KnowledgeGraphData,
  KnowledgeGraphEdge,
  KnowledgeGraphNode,
  TargetSchemaField,
} from '../src/types/graphEtl.ts';

export function buildKnowledgeGraph(params: {
  sources: DataSourceConfig[];
  targetEntityName: string;
  targetFields: TargetSchemaField[];
  matches: CandidateMatch[];
}): KnowledgeGraphData {
  const { sources, targetEntityName, targetFields, matches } = params;

  const nodesMap = new Map<string, KnowledgeGraphNode>();
  const edgesMap = new Map<string, KnowledgeGraphEdge>();

  const targetEntityNodeId = `target_entity.${targetEntityName}`;
  nodesMap.set(targetEntityNodeId, {
    id: targetEntityNodeId,
    label: targetEntityName,
    kind: 'target_entity',
    meta: 'Unified Target Schema',
  });

  for (const tf of targetFields) {
    nodesMap.set(tf.id, {
      id: tf.id,
      label: tf.fieldName,
      kind: 'target_field',
      meta: `${tf.dataType}${tf.isPrimaryKey ? ' · PK' : ''}`,
    });
    const edgeId = `e_${targetEntityNodeId}_${tf.id}`;
    edgesMap.set(edgeId, {
      id: edgeId,
      source: targetEntityNodeId,
      target: tf.id,
      relation: 'HAS_ATTRIBUTE',
    });
  }

  for (const src of sources) {
    if (!src.connected) continue;
    const dbNodeId = `db.${src.id}`;
    nodesMap.set(dbNodeId, {
      id: dbNodeId,
      label: src.name,
      kind: 'source_db',
      sourceType: src.type,
      meta: src.type.toUpperCase(),
    });
  }

  // Track approved mappings grouped by targetFieldId to create PEER_EQUIVALENT edges
  const byTargetField = new Map<string, CandidateMatch[]>();

  for (const m of matches) {
    const isApproved =
      m.status === 'auto_approved' || m.status === 'approved' || m.status === 'remapped';
    if (!isApproved || m.targetFieldId === 'NO_MATCH') continue;

    const dbNodeId = `db.${m.sourceAttrId.split('.')[0]}`;
    const entityNodeId = `entity.${m.sourceAttrId.split('.').slice(0, 2).join('.')}`;

    if (!nodesMap.has(entityNodeId)) {
      nodesMap.set(entityNodeId, {
        id: entityNodeId,
        label: m.entityName,
        kind: 'source_entity',
        sourceType: m.sourceType,
        meta: `${m.sourceType} entity`,
      });
      if (nodesMap.has(dbNodeId)) {
        const dbEntityEdge = `e_${dbNodeId}_${entityNodeId}`;
        edgesMap.set(dbEntityEdge, {
          id: dbEntityEdge,
          source: dbNodeId,
          target: entityNodeId,
          relation: 'HAS_ENTITY',
        });
      }
    }

    nodesMap.set(m.sourceAttrId, {
      id: m.sourceAttrId,
      label: m.fieldName,
      kind: 'source_attr',
      sourceType: m.sourceType,
      meta: `${m.sourceName} · ${m.entityName}`,
    });

    const entityAttrEdge = `e_${entityNodeId}_${m.sourceAttrId}`;
    edgesMap.set(entityAttrEdge, {
      id: entityAttrEdge,
      source: entityNodeId,
      target: m.sourceAttrId,
      relation: 'HAS_ATTRIBUTE',
    });

    const equivEdge = `e_eq_${m.sourceAttrId}_${m.targetFieldId}`;
    edgesMap.set(equivEdge, {
      id: equivEdge,
      source: m.sourceAttrId,
      target: m.targetFieldId,
      relation: 'EQUIVALENT_TO',
      confidence: m.combinedConfidence,
      transformationRule: m.transformationRule,
      learnedFromFeedback: m.status === 'approved' || m.status === 'remapped' || m.feedbackBoost > 0,
    });

    const list = byTargetField.get(m.targetFieldId) ?? [];
    list.push(m);
    byTargetField.set(m.targetFieldId, list);
  }

  // Connect heterogeneous peer fields that map to the same canonical target field
  for (const [, peerMatches] of byTargetField.entries()) {
    for (let i = 0; i < peerMatches.length; i++) {
      for (let j = i + 1; j < peerMatches.length; j++) {
        const a = peerMatches[i];
        const b = peerMatches[j];
        if (a.sourceAttrId === b.sourceAttrId) continue;
        const peerEdgeId = `e_peer_${a.sourceAttrId}_${b.sourceAttrId}`;
        edgesMap.set(peerEdgeId, {
          id: peerEdgeId,
          source: a.sourceAttrId,
          target: b.sourceAttrId,
          relation: 'PEER_EQUIVALENT',
          confidence: Number(
            Math.min(a.combinedConfidence, b.combinedConfidence).toFixed(4)
          ),
        });
      }
    }
  }

  return {
    nodes: Array.from(nodesMap.values()),
    edges: Array.from(edgesMap.values()),
    updatedAt: new Date().toISOString(),
  };
}

export function queryKnowledgeGraph(
  graph: KnowledgeGraphData,
  filterTerm: string
): {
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
} {
  const nodeLookup = new Map(graph.nodes.map((n) => [n.id, n]));
  const term = filterTerm.trim().toLowerCase();

  const triples = graph.edges
    .map((edge) => {
      const s = nodeLookup.get(edge.source);
      const o = nodeLookup.get(edge.target);
      if (!s || !o) return null;
      return {
        subject: `${s.label} (${s.meta ?? s.kind})`,
        subjectKind: s.kind,
        predicate: edge.relation,
        object: `${o.label} (${o.meta ?? o.kind})`,
        objectKind: o.kind,
        confidence: edge.confidence,
        rule: edge.transformationRule,
      };
    })
    .filter((t): t is NonNullable<typeof t> => {
      if (!t) return false;
      if (!term) return true;
      return (
        t.subject.toLowerCase().includes(term) ||
        t.predicate.toLowerCase().includes(term) ||
        t.object.toLowerCase().includes(term) ||
        (t.rule ?? '').toLowerCase().includes(term)
      );
    });

  const cypherPreview = term
    ? `MATCH (s)-[r]->(o)\nWHERE toLower(s.label) CONTAINS "${term}" OR toLower(o.label) CONTAINS "${term}" OR toLower(type(r)) CONTAINS "${term}"\nRETURN s, type(r), r.confidence, o LIMIT 50;`
    : `MATCH (s)-[r:EQUIVALENT_TO|PEER_EQUIVALENT]->(o)\nRETURN s, type(r), r.confidence, r.transformationRule, o;`;

  return { triples, cypherPreview };
}
