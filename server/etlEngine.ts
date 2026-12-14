import type {
  CandidateMatch,
  DataSourceConfig,
  ETLRunResult,
  LineageEntry,
  TargetSchemaField,
  TransformationType,
} from '../src/types/graphEtl.ts';

function applyTransformation(
  rawValue: unknown,
  rule: TransformationType
): { value: unknown; warning?: string } {
  if (rawValue === undefined || rawValue === null) {
    return { value: null };
  }

  const strVal = String(rawValue).trim();
  if (!strVal) return { value: null };

  switch (rule) {
    case 'trim_lowercase':
      return { value: strVal.toLowerCase() };

    case 'title_case': {
      const cleaned = strVal
        .replace(/\s+/g, ' ')
        .split(' ')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
        .join(' ');
      return { value: cleaned };
    }

    case 'parse_iso_date': {
      // Handle DD-MM-YYYY
      const dmy = strVal.match(/^(\d{2})-(\d{2})-(\d{4})$/);
      if (dmy) {
        return { value: `${dmy[3]}-${dmy[2]}-${dmy[1]}` };
      }
      // Handle ISO timestamp -> YYYY-MM-DD
      const iso = strVal.match(/^(\d{4}-\d{2}-\d{2})/);
      if (iso) {
        return { value: iso[1] };
      }
      const parsed = new Date(strVal);
      if (!Number.isNaN(parsed.getTime())) {
        return { value: parsed.toISOString().slice(0, 10) };
      }
      return {
        value: strVal,
        warning: `Could not parse "${strVal}" as ISO date; kept original string.`,
      };
    }

    case 'extract_year_to_date': {
      if (/^\d{4}$/.test(strVal)) {
        return { value: `${strVal}-01-01` };
      }
      return { value: strVal };
    }

    case 'round_numeric': {
      const num = Number(rawValue);
      if (Number.isNaN(num)) {
        return {
          value: null,
          warning: `Failed numeric cast for "${strVal}".`,
        };
      }
      return { value: Number(num.toFixed(2)) };
    }

    case 'normalize_phone': {
      const cleaned = strVal.replace(/[^\d+]/g, '');
      return { value: cleaned };
    }

    case 'cast_string':
      return { value: strVal };

    case 'direct_copy':
    default:
      return { value: typeof rawValue === 'string' ? strVal : rawValue };
  }
}

export function executeEtlPipeline(params: {
  sources: DataSourceConfig[];
  targetEntityName: string;
  targetFields: TargetSchemaField[];
  matches: CandidateMatch[];
}): ETLRunResult {
  const start = Date.now();
  const { sources, targetEntityName, targetFields, matches } = params;

  const activeMatches = matches.filter(
    (m) =>
      (m.status === 'auto_approved' || m.status === 'approved' || m.status === 'remapped') &&
      m.targetFieldId !== 'NO_MATCH'
  );

  if (activeMatches.length === 0) {
    throw new Error(
      'No approved mappings exist in the Knowledge Graph. Approve or run matching before executing ETL.'
    );
  }

  const pkField =
    targetFields.find((tf) => tf.isPrimaryKey)?.fieldName ?? targetFields[0]?.fieldName;
  const emailField = targetFields.find((tf) => tf.fieldName.includes('email'))?.fieldName;

  // Map sourceId -> matches belonging to that source
  const matchesBySource = new Map<string, CandidateMatch[]>();
  for (const m of activeMatches) {
    const srcId = m.sourceAttrId.split('.')[0];
    const list = matchesBySource.get(srcId) ?? [];
    list.push(m);
    matchesBySource.set(srcId, list);
  }

  const unifiedMap = new Map<string, Record<string, unknown>>();
  const lineageMap = new Map<string, LineageEntry>();
  const warnings: string[] = [];

  let extractedCount = 0;
  let transformedCount = 0;
  let rejectedCount = 0;

  // Source priority order: PostgreSQL -> MongoDB -> Neo4j for deterministic conflict resolution
  const orderedSources = [...sources]
    .filter((s) => s.connected)
    .sort((a, b) => {
      const rank = { postgresql: 0, mongodb: 1, neo4j: 2 };
      return rank[a.type] - rank[b.type];
    });

  for (const src of orderedSources) {
    const srcMatches = matchesBySource.get(src.id) ?? [];
    if (srcMatches.length === 0) continue;

    for (let idx = 0; idx < src.sampleRecords.length; idx++) {
      const record = src.sampleRecords[idx];
      extractedCount += 1;

      const transformedRow: Record<string, unknown> = {};
      const rowTransformations: LineageEntry['transformationsApplied'] = [];

      for (const m of srcMatches) {
        if (!Object.prototype.hasOwnProperty.call(record, m.fieldName)) continue;
        const rawVal = record[m.fieldName];
        const { value, warning } = applyTransformation(rawVal, m.transformationRule);
        if (warning) warnings.push(`${src.name} [${m.fieldName}]: ${warning}`);

        if (value !== null && value !== undefined) {
          transformedRow[m.targetFieldName] = value;
          transformedCount += 1;
          rowTransformations.push({
            sourceAttr: `${src.name}.${m.fieldName}`,
            targetField: m.targetFieldName,
            rule: m.transformationRule,
            before: String(rawVal),
            after: String(value),
          });
        }
      }

      const keyVal =
        (pkField && transformedRow[pkField] ? String(transformedRow[pkField]) : null) ||
        (emailField && transformedRow[emailField] ? String(transformedRow[emailField]) : null);

      if (!keyVal) {
        rejectedCount += 1;
        warnings.push(
          `Skipped record #${idx + 1} from "${src.name}": missing canonical primary key "${pkField}".`
        );
        continue;
      }

      const existing = unifiedMap.get(keyVal) ?? {};
      // Merge: keep richer/earlier values, prefer full dates over year-only placeholders like -01-01
      const merged: Record<string, unknown> = { ...existing };
      for (const [k, v] of Object.entries(transformedRow)) {
        const cur = merged[k];
        if (cur === undefined || cur === null || cur === '') {
          merged[k] = v;
        } else if (
          typeof cur === 'string' &&
          cur.endsWith('-01-01') &&
          typeof v === 'string' &&
          !v.endsWith('-01-01')
        ) {
          merged[k] = v;
        }
      }
      unifiedMap.set(keyVal, merged);

      const existingLineage = lineageMap.get(keyVal) ?? {
        targetRecordId: keyVal,
        contributingSources: [],
        transformationsApplied: [],
      };
      if (!existingLineage.contributingSources.includes(src.name)) {
        existingLineage.contributingSources.push(src.name);
      }
      existingLineage.transformationsApplied.push(...rowTransformations);
      lineageMap.set(keyVal, existingLineage);
    }
  }

  const targetRecords = Array.from(unifiedMap.values());
  const durationMs = Math.max(4, Date.now() - start);
  const manualBaselineMs = Math.max(extractedCount * 4200, 12000);

  return {
    id: `etl_${Date.now()}`,
    timestamp: new Date().toISOString(),
    targetEntity: targetEntityName,
    extractedCount,
    transformedCount,
    loadedCount: targetRecords.length,
    rejectedCount,
    durationMs,
    manualBaselineMs,
    targetRecords,
    lineageLog: Array.from(lineageMap.values()),
    warnings,
  };
}
