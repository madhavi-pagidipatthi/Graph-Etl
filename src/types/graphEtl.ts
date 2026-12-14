export type DatabaseType = 'postgresql' | 'mongodb' | 'neo4j';

export type MappingStatus =
  | 'auto_approved'
  | 'needs_review'
  | 'approved'
  | 'rejected'
  | 'remapped';

export type TransformationType =
  | 'direct_copy'
  | 'trim_lowercase'
  | 'title_case'
  | 'parse_iso_date'
  | 'extract_year_to_date'
  | 'round_numeric'
  | 'cast_string'
  | 'normalize_phone'
  | 'no_match';

export type UserRole = 'data_engineer' | 'reviewer' | 'viewer';

export interface DataSourceConfig {
  id: string;
  name: string;
  type: DatabaseType;
  connectionUri: string;
  description: string;
  connected: boolean;
  rawSchemaText: string;
  sampleRecords: Record<string, unknown>[];
}

export interface NormalizedAttribute {
  id: string;
  sourceId: string;
  sourceName: string;
  sourceType: DatabaseType;
  entityName: string;
  fieldName: string;
  dataType: 'string' | 'integer' | 'number' | 'boolean' | 'timestamp' | 'array' | 'object';
  rawType: string;
  sampleValues: string[];
  constraints: string[];
  semanticSummary: string;
  embeddingDimensions?: number;
  embeddingPreview?: number[];
  groundTruthTargetId?: string;
}

export interface TargetSchemaField {
  id: string;
  entityName: string;
  fieldName: string;
  dataType: 'string' | 'integer' | 'number' | 'boolean' | 'timestamp';
  description: string;
  required: boolean;
  isPrimaryKey?: boolean;
}

export interface VectorCandidate {
  targetFieldId: string;
  targetFieldName: string;
  vectorSimilarity: number;
}

export interface CandidateMatch {
  id: string;
  sourceAttrId: string;
  sourceName: string;
  sourceType: DatabaseType;
  entityName: string;
  fieldName: string;
  targetFieldId: string;
  targetFieldName: string;
  topVectorCandidates: VectorCandidate[];
  vectorSimilarity: number;
  feedbackBoost: number;
  llmScore: number;
  combinedConfidence: number;
  rationale: string;
  transformationRule: TransformationType;
  status: MappingStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  groundTruthTargetId?: string;
}

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  kind: 'source_db' | 'source_entity' | 'source_attr' | 'target_entity' | 'target_field';
  sourceType?: DatabaseType;
  meta?: string;
}

export interface KnowledgeGraphEdge {
  id: string;
  source: string;
  target: string;
  relation: 'HAS_ENTITY' | 'HAS_ATTRIBUTE' | 'EQUIVALENT_TO' | 'MAPS_TO' | 'PEER_EQUIVALENT';
  confidence?: number;
  transformationRule?: TransformationType;
  learnedFromFeedback?: boolean;
}

export interface KnowledgeGraphData {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
  updatedAt: string;
}

export interface FeedbackMemoryEntry {
  id: string;
  sourceAttrId: string;
  fieldName: string;
  entityName: string;
  sourceType: DatabaseType;
  targetFieldId: string;
  previousTargetFieldId?: string;
  decision: 'approved' | 'rejected' | 'remapped';
  transformationRule: TransformationType;
  note: string;
  weightDelta: number;
  reviewer: string;
  createdAt: string;
}

export interface EvaluationMetrics {
  precision: number;
  recall: number;
  f1Score: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  autoApprovedCount: number;
  humanReviewedCount: number;
  rejectedCount: number;
  embeddingTimeMs: number;
  vectorSearchTimeMs: number;
  llmRankingTimeMs: number;
  totalAutomatedMs: number;
  estimatedManualMs: number;
  speedupFactor: number;
  thresholdUsed: number;
}

export interface LineageEntry {
  targetRecordId: string;
  contributingSources: string[];
  transformationsApplied: {
    sourceAttr: string;
    targetField: string;
    rule: TransformationType;
    before: string;
    after: string;
  }[];
}

export interface ETLRunResult {
  id: string;
  timestamp: string;
  targetEntity: string;
  extractedCount: number;
  transformedCount: number;
  loadedCount: number;
  rejectedCount: number;
  durationMs: number;
  manualBaselineMs: number;
  targetRecords: Record<string, unknown>[];
  lineageLog: LineageEntry[];
  warnings: string[];
}

export interface WorkspaceSnapshot {
  workspaceId: string;
  workspaceName: string;
  description: string;
  confidenceThreshold: number;
  sources: DataSourceConfig[];
  targetEntityName: string;
  targetFields: TargetSchemaField[];
  normalizedAttributes: NormalizedAttribute[];
  matches: CandidateMatch[];
  knowledgeGraph: KnowledgeGraphData;
  feedbackMemory: FeedbackMemoryEntry[];
  evaluation: EvaluationMetrics | null;
  etlRuns: ETLRunResult[];
  lastPipelineError: string | null;
  updatedAt: string;
}
