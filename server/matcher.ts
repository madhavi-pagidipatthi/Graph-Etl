import { Type, ThinkingLevel } from '@google/genai';
import type {
  CandidateMatch,
  EvaluationMetrics,
  FeedbackMemoryEntry,
  NormalizedAttribute,
  TargetSchemaField,
  TransformationType,
  VectorCandidate,
} from '../src/types/graphEtl.ts';
import { getGeminiClient } from './geminiClient.ts';

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : Math.max(0, Math.min(1, dot / denom));
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function computeFeedbackBoost(
  attr: NormalizedAttribute,
  targetFieldId: string,
  feedbackMemory: FeedbackMemoryEntry[]
): number {
  let boost = 0;
  const attrNorm = normalizeToken(attr.fieldName);

  for (const fb of feedbackMemory) {
    const exactAttr = fb.sourceAttrId === attr.id;
    const similarFieldName = normalizeToken(fb.fieldName) === attrNorm;
    if (!exactAttr && !similarFieldName) continue;

    const factor = exactAttr ? 1 : 0.6;
    if (fb.targetFieldId === targetFieldId) {
      if (fb.decision === 'approved' || fb.decision === 'remapped') {
        boost += 0.2 * factor;
      } else if (fb.decision === 'rejected') {
        boost -= 0.25 * factor;
      }
    } else if (fb.previousTargetFieldId === targetFieldId && fb.decision === 'remapped') {
      boost -= 0.15 * factor;
    }
  }

  return Math.max(-0.3, Math.min(0.28, Number(boost.toFixed(4))));
}

interface LlmRankItem {
  sourceAttrId: string;
  selectedTargetFieldId: string;
  llmScore: number;
  isMatch: boolean;
  transformationRule: TransformationType;
  rationale: string;
}

export async function runSemanticMatchingPipeline(params: {
  attributes: NormalizedAttribute[];
  targetFields: TargetSchemaField[];
  confidenceThreshold: number;
  feedbackMemory: FeedbackMemoryEntry[];
}): Promise<{
  enrichedAttributes: NormalizedAttribute[];
  matches: CandidateMatch[];
  evaluation: EvaluationMetrics;
}> {
  const { attributes, targetFields, confidenceThreshold, feedbackMemory } = params;
  if (attributes.length === 0) {
    throw new Error('No attributes extracted from connected sources.');
  }
  if (targetFields.length === 0) {
    throw new Error('Target schema has no fields defined.');
  }

  const ai = getGeminiClient();

  // Step 4: Generate Semantic Embeddings (gemini-embedding-2)
  // Pass explicit Content[] objects ({ parts: [{ text }] }) so each attribute
  // produces its own embedding vector in a single batched API call.
  const embedStart = Date.now();
  const sourceTexts = attributes.map((a) => a.semanticSummary);
  const targetTexts = targetFields.map(
    (t) =>
      `Canonical Target Entity: ${t.entityName} | Field: ${t.fieldName} (${t.fieldName.replace(/_/g, ' ')}) | Type: ${t.dataType} | Description: ${t.description}`
  );

  const embedList = async (texts: string[]): Promise<number[][]> => {
    const vectors: number[][] = [];
    const chunkSize = 50;
    for (let i = 0; i < texts.length; i += chunkSize) {
      const slice = texts.slice(i, i + chunkSize);
      const res = await withRetry(() =>
        ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: slice.map((text) => ({ parts: [{ text }] })),
        })
      );
      const batchVectors = (res.embeddings ?? []).map((e) => e.values ?? []);
      if (batchVectors.length !== slice.length) {
        throw new Error(
          `Embedding count mismatch: expected ${slice.length}, received ${batchVectors.length}.`
        );
      }
      vectors.push(...batchVectors);
    }
    return vectors;
  };

  const [sourceVectors, targetVectors] = await Promise.all([
    embedList(sourceTexts),
    embedList(targetTexts),
  ]);

  const embeddingTimeMs = Date.now() - embedStart;

  const enrichedAttributes: NormalizedAttribute[] = attributes.map((attr, idx) => ({
    ...attr,
    embeddingDimensions: sourceVectors[idx].length,
    embeddingPreview: sourceVectors[idx].slice(0, 6).map((v) => Number(v.toFixed(4))),
  }));

  // Step 5: Vector Similarity Search (Top-3 Candidates per Source Attribute)
  const searchStart = Date.now();
  const candidateSets: {
    attr: NormalizedAttribute;
    topCandidates: VectorCandidate[];
  }[] = enrichedAttributes.map((attr, idx) => {
    const srcVec = sourceVectors[idx];
    const scored: VectorCandidate[] = targetFields
      .map((tf, tIdx) => ({
        targetFieldId: tf.id,
        targetFieldName: tf.fieldName,
        vectorSimilarity: Number(cosineSimilarity(srcVec, targetVectors[tIdx]).toFixed(4)),
      }))
      .sort((a, b) => b.vectorSimilarity - a.vectorSimilarity)
      .slice(0, 3);
    return { attr, topCandidates: scored };
  });
  const vectorSearchTimeMs = Math.max(1, Date.now() - searchStart);

  // Step 6: LLM Re-Ranking & Transformation Rule Inference (gemini-4-hydrogen)
  const llmStart = Date.now();
  const feedbackRulesText =
    feedbackMemory.length > 0
      ? feedbackMemory
          .slice(-15)
          .map(
            (fb) =>
              `- Attribute "${fb.fieldName}" (${fb.sourceType} / ${fb.entityName}): reviewer ${fb.decision.toUpperCase()} mapping to "${fb.targetFieldId}" with rule "${fb.transformationRule}"${fb.note ? ` (${fb.note})` : ''}`
          )
          .join('\n')
      : 'None yet.';

  const promptPayload = candidateSets.map(({ attr, topCandidates }) => ({
    sourceAttrId: attr.id,
    sourceType: attr.sourceType,
    entityName: attr.entityName,
    fieldName: attr.fieldName,
    dataType: attr.dataType,
    sampleValues: attr.sampleValues,
    topVectorCandidates: topCandidates.map((c) => {
      const targetDef = targetFields.find((tf) => tf.id === c.targetFieldId);
      return {
        targetFieldId: c.targetFieldId,
        targetFieldName: c.targetFieldName,
        targetDescription: targetDef?.description ?? '',
        targetType: targetDef?.dataType ?? 'string',
        vectorSimilarity: c.vectorSimilarity,
      };
    }),
  }));

  const targetCatalog = targetFields.map((tf) => ({
    id: tf.id,
    fieldName: tf.fieldName,
    dataType: tf.dataType,
    description: tf.description,
  }));

  const rankingPrompt = `You are a senior data integration architect re-ranking schema attribute mappings for a heterogeneous Graph ETL pipeline (PostgreSQL, MongoDB, Neo4j -> Unified Target Schema).

TARGET SCHEMA CATALOG:
${JSON.stringify(targetCatalog, null, 2)}

REVIEWER FEEDBACK MEMORY (apply these verified domain rules strongly when relevant):
${feedbackRulesText}

SOURCE ATTRIBUTES AND TOP VECTOR CANDIDATES:
${JSON.stringify(promptPayload, null, 2)}

Instructions:
For EVERY source attribute in the list:
1. Evaluate semantic equivalence between the source attribute (and its sample values) and the target fields. You may pick one of the topVectorCandidates OR another field from TARGET SCHEMA CATALOG if feedback or semantic meaning clearly indicates it.
2. If the attribute has NO semantically equivalent field in the target schema (for example, an unrelated internal advisor name or metadata column with no target counterpart), set isMatch=false, selectedTargetFieldId="NO_MATCH", llmScore <= 0.30, and transformationRule="no_match".
3. Choose the best transformationRule from:
   - "direct_copy" (identical semantic & format)
   - "trim_lowercase" (for emails or identifiers with mixed case/whitespace)
   - "title_case" (for person names with inconsistent casing/spacing)
   - "parse_iso_date" (for DD-MM-YYYY or varied date strings -> YYYY-MM-DD)
   - "extract_year_to_date" (when source only provides integer year like 2003 -> 2003-01-01)
   - "round_numeric" (for GPA/float rounding to 2 decimals)
   - "cast_string"
   - "normalize_phone"
   - "no_match"
4. Provide a concise 1-sentence rationale referencing the field semantics and sample values.`;

  const rankingSchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        sourceAttrId: { type: Type.STRING },
        selectedTargetFieldId: { type: Type.STRING },
        llmScore: { type: Type.NUMBER },
        isMatch: { type: Type.BOOLEAN },
        transformationRule: { type: Type.STRING },
        rationale: { type: Type.STRING },
      },
      required: [
        'sourceAttrId',
        'selectedTargetFieldId',
        'llmScore',
        'isMatch',
        'transformationRule',
        'rationale',
      ],
    },
  };

  let llmResponse;
  try {
    llmResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: rankingPrompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: rankingSchema,
      },
    });
  } catch (primaryErr) {
    const errText = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
    if (errText.includes('503') || errText.includes('UNAVAILABLE') || errText.includes('high demand')) {
      llmResponse = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: rankingPrompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: rankingSchema,
          },
        })
      );
    } else {
      throw primaryErr;
    }
  }

  const llmTimeMs = Date.now() - llmStart;
  const parsedRankings = JSON.parse((llmResponse.text ?? '[]').trim()) as LlmRankItem[];
  const rankMap = new Map<string, LlmRankItem>();
  for (const item of parsedRankings) {
    rankMap.set(item.sourceAttrId, item);
  }

  // Step 7: Confidence Checking & Routing (Auto-Approve vs Human Review vs Reject)
  const matches: CandidateMatch[] = candidateSets.map(({ attr, topCandidates }) => {
    const llmItem = rankMap.get(attr.id);
    const fallbackBest = topCandidates[0];
    const selectedTargetId =
      llmItem?.selectedTargetFieldId && llmItem.selectedTargetFieldId !== 'NO_MATCH'
        ? llmItem.selectedTargetFieldId
        : fallbackBest.targetFieldId;

    const targetObj = targetFields.find((t) => t.id === selectedTargetId);
    const matchedVecCandidate = topCandidates.find((c) => c.targetFieldId === selectedTargetId);
    const vectorSimilarity = matchedVecCandidate
      ? matchedVecCandidate.vectorSimilarity
      : fallbackBest.vectorSimilarity;

    const isNoMatch = !llmItem?.isMatch || llmItem?.selectedTargetFieldId === 'NO_MATCH';
    const llmScore = Math.max(0, Math.min(1, Number((llmItem?.llmScore ?? vectorSimilarity).toFixed(4))));
    const feedbackBoost = isNoMatch
      ? 0
      : computeFeedbackBoost(attr, selectedTargetId, feedbackMemory);

    // Weighted fusion: 35% vector similarity + 65% LLM contextual score + feedback boost
    const rawCombined = 0.35 * vectorSimilarity + 0.65 * llmScore + feedbackBoost;
    const combinedConfidence = Math.max(0, Math.min(1, Number(rawCombined.toFixed(4))));

    let status: CandidateMatch['status'] = 'needs_review';
    if (isNoMatch || combinedConfidence < 0.42) {
      status = 'rejected';
    } else if (combinedConfidence >= confidenceThreshold) {
      status = 'auto_approved';
    } else {
      status = 'needs_review';
    }

    // Check if an explicit prior human feedback decision exists for this exact attribute
    const latestExactFeedback = [...feedbackMemory]
      .reverse()
      .find((fb) => fb.sourceAttrId === attr.id);
    if (latestExactFeedback) {
      if (latestExactFeedback.decision === 'approved') {
        status = 'approved';
      } else if (latestExactFeedback.decision === 'rejected') {
        status = 'rejected';
      } else if (
        latestExactFeedback.decision === 'remapped' &&
        latestExactFeedback.targetFieldId === selectedTargetId
      ) {
        status = 'remapped';
      }
    }

    const validTransforms: TransformationType[] = [
      'direct_copy',
      'trim_lowercase',
      'title_case',
      'parse_iso_date',
      'extract_year_to_date',
      'round_numeric',
      'cast_string',
      'normalize_phone',
      'no_match',
    ];
    const chosenRule: TransformationType = validTransforms.includes(
      llmItem?.transformationRule as TransformationType
    )
      ? (llmItem?.transformationRule as TransformationType)
      : isNoMatch
        ? 'no_match'
        : 'direct_copy';

    return {
      id: `match_${attr.id}`,
      sourceAttrId: attr.id,
      sourceName: attr.sourceName,
      sourceType: attr.sourceType,
      entityName: attr.entityName,
      fieldName: attr.fieldName,
      targetFieldId: isNoMatch ? 'NO_MATCH' : selectedTargetId,
      targetFieldName: isNoMatch ? 'No Target Match' : targetObj?.fieldName ?? selectedTargetId,
      topVectorCandidates: topCandidates,
      vectorSimilarity,
      feedbackBoost,
      llmScore,
      combinedConfidence,
      rationale:
        llmItem?.rationale ??
        `Vector similarity ${(vectorSimilarity * 100).toFixed(1)}% against ${targetObj?.fieldName ?? selectedTargetId}.`,
      transformationRule: chosenRule,
      status,
      groundTruthTargetId: attr.groundTruthTargetId,
      ...(latestExactFeedback
        ? {
            reviewedBy: latestExactFeedback.reviewer,
            reviewedAt: latestExactFeedback.createdAt,
          }
        : {}),
    };
  });

  const evaluation = computeEvaluationMetrics({
    matches,
    embeddingTimeMs,
    vectorSearchTimeMs,
    llmRankingTimeMs: llmTimeMs,
    confidenceThreshold,
  });

  return { enrichedAttributes, matches, evaluation };
}

export function computeEvaluationMetrics(params: {
  matches: CandidateMatch[];
  embeddingTimeMs: number;
  vectorSearchTimeMs: number;
  llmRankingTimeMs: number;
  confidenceThreshold: number;
}): EvaluationMetrics {
  const { matches, embeddingTimeMs, vectorSearchTimeMs, llmRankingTimeMs, confidenceThreshold } = params;

  let tp = 0;
  let fp = 0;
  let fn = 0;

  for (const m of matches) {
    const truth = m.groundTruthTargetId;
    if (!truth) continue;

    const predictedActive =
      m.status === 'auto_approved' || m.status === 'approved' || m.status === 'remapped';

    if (truth === 'NO_MATCH') {
      if (predictedActive) fp += 1;
    } else {
      if (predictedActive && m.targetFieldId === truth) {
        tp += 1;
      } else if (predictedActive && m.targetFieldId !== truth) {
        fp += 1;
        fn += 1;
      } else {
        fn += 1;
      }
    }
  }

  const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : 1;
  const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : 1;
  const f1Score =
    precision + recall > 0
      ? Number(((2 * precision * recall) / (precision + recall)).toFixed(4))
      : 0;

  const autoApprovedCount = matches.filter((m) => m.status === 'auto_approved').length;
  const humanReviewedCount = matches.filter(
    (m) => m.status === 'needs_review' || m.status === 'approved' || m.status === 'remapped'
  ).length;
  const rejectedCount = matches.filter((m) => m.status === 'rejected').length;

  const totalAutomatedMs = embeddingTimeMs + vectorSearchTimeMs + llmRankingTimeMs;
  // Benchmark estimate: manual schema inspection, cross-DB type analysis & ETL scripting ~18s per attribute
  const estimatedManualMs = Math.max(matches.length * 18000, 18000);
  const speedupFactor = Number((estimatedManualMs / Math.max(totalAutomatedMs, 1)).toFixed(1));

  return {
    precision,
    recall,
    f1Score,
    truePositives: tp,
    falsePositives: fp,
    falseNegatives: fn,
    autoApprovedCount,
    humanReviewedCount,
    rejectedCount,
    embeddingTimeMs,
    vectorSearchTimeMs,
    llmRankingTimeMs,
    totalAutomatedMs,
    estimatedManualMs,
    speedupFactor,
    thresholdUsed: confidenceThreshold,
  };
}
