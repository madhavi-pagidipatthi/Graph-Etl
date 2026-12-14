import type { DataSourceConfig, NormalizedAttribute } from '../src/types/graphEtl.ts';

type CanonicalType = NormalizedAttribute['dataType'];

function normalizeDataType(raw: string): CanonicalType {
  const upper = raw.trim().toUpperCase();
  if (/INT|SERIAL|BIGINT|SMALLINT|INTEGER/.test(upper)) return 'integer';
  if (/FLOAT|DOUBLE|NUMERIC|DECIMAL|REAL|NUMBER/.test(upper)) return 'number';
  if (/BOOL/.test(upper)) return 'boolean';
  if (/DATE|TIME|TIMESTAMP/.test(upper)) return 'timestamp';
  if (/ARRAY|LIST/.test(upper)) return 'array';
  if (/OBJECT|JSON|MAP/.test(upper)) return 'object';
  return 'string';
}

function inferTypeFromValue(val: unknown): { raw: string; normalized: CanonicalType } {
  if (typeof val === 'number') {
    return Number.isInteger(val)
      ? { raw: 'INTEGER', normalized: 'integer' }
      : { raw: 'NUMBER', normalized: 'number' };
  }
  if (typeof val === 'boolean') return { raw: 'BOOLEAN', normalized: 'boolean' };
  if (Array.isArray(val)) return { raw: 'ARRAY', normalized: 'array' };
  if (val && typeof val === 'object') return { raw: 'OBJECT', normalized: 'object' };
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(val) || /^\d{2}-\d{2}-\d{4}/.test(val)) {
      return { raw: 'DATE/STRING', normalized: 'timestamp' };
    }
  }
  return { raw: 'STRING', normalized: 'string' };
}

function collectSampleValues(
  records: Record<string, unknown>[],
  fieldName: string
): string[] {
  const seen = new Set<string>();
  for (const row of records) {
    if (row && Object.prototype.hasOwnProperty.call(row, fieldName)) {
      const val = row[fieldName];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        seen.add(String(val).trim());
      }
      if (seen.size >= 3) break;
    }
  }
  return Array.from(seen);
}

function parsePostgresDDL(source: DataSourceConfig): {
  entityName: string;
  fields: { name: string; rawType: string; constraints: string[] }[];
} {
  const text = source.rawSchemaText.trim();
  const tableMatch = text.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?([a-zA-Z0-9_]+)["`]?\s*\(([\s\S]*)\)\s*;?\s*$/i);
  if (!tableMatch) {
    throw new Error(`Invalid PostgreSQL DDL in "${source.name}": expected CREATE TABLE <name> (...).`);
  }

  const entityName = tableMatch[1];
  const body = tableMatch[2];
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/,$/, ''))
    .filter((l) => l && !l.startsWith('--') && !/^(PRIMARY\s+KEY|FOREIGN\s+KEY|CONSTRAINT|UNIQUE)\s*\(/i.test(l));

  const fields: { name: string; rawType: string; constraints: string[] }[] = [];
  for (const line of lines) {
    const colMatch = line.match(/^["`]?([a-zA-Z0-9_]+)["`]?\s+([a-zA-Z0-9_]+(?:\([^)]*\))?)(.*)$/i);
    if (!colMatch) continue;
    const [, colName, rawType, rest] = colMatch;
    const constraints: string[] = [];
    if (/PRIMARY\s+KEY/i.test(rest)) constraints.push('PRIMARY KEY');
    if (/NOT\s+NULL/i.test(rest)) constraints.push('NOT NULL');
    if (/UNIQUE/i.test(rest)) constraints.push('UNIQUE');
    fields.push({ name: colName, rawType: rawType.toUpperCase(), constraints });
  }

  if (fields.length === 0) {
    throw new Error(`No columns extracted from PostgreSQL table "${entityName}".`);
  }

  return { entityName, fields };
}

function parseMongoSchema(source: DataSourceConfig): {
  entityName: string;
  fields: { name: string; rawType: string; constraints: string[] }[];
} {
  const text = source.rawSchemaText.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Invalid JSON schema in MongoDB source "${source.name}".`);
  }

  if (Array.isArray(parsed)) {
    const first = parsed[0] as Record<string, unknown> | undefined;
    if (!first || typeof first !== 'object') {
      throw new Error(`MongoDB array schema in "${source.name}" must contain at least one sample document.`);
    }
    const fields = Object.keys(first).map((key) => ({
      name: key,
      rawType: inferTypeFromValue(first[key]).raw,
      constraints: key === '_id' || /id$/i.test(key) ? ['INDEXED'] : [],
    }));
    return { entityName: source.id, fields };
  }

  const obj = parsed as Record<string, unknown>;
  const entityName =
    typeof obj.collection === 'string' && obj.collection.trim()
      ? obj.collection.trim()
      : 'documents';
  const schemaObj =
    obj.schema && typeof obj.schema === 'object' && !Array.isArray(obj.schema)
      ? (obj.schema as Record<string, unknown>)
      : obj;

  const fields = Object.entries(schemaObj)
    .filter(([k]) => k !== 'collection')
    .map(([name, typeVal]) => ({
      name,
      rawType: typeof typeVal === 'string' ? typeVal.toUpperCase() : inferTypeFromValue(typeVal).raw,
      constraints: name === '_id' || /id$/i.test(name) ? ['INDEXED'] : [],
    }));

  if (fields.length === 0) {
    throw new Error(`No fields found in MongoDB collection "${entityName}".`);
  }
  return { entityName, fields };
}

function parseNeo4jSchema(source: DataSourceConfig): {
  entityName: string;
  fields: { name: string; rawType: string; constraints: string[] }[];
} {
  const text = source.rawSchemaText.trim();
  const labelMatch =
    text.match(/\(:([a-zA-Z0-9_]+)\)/) ||
    text.match(/FOR\s+\([a-zA-Z0-9_]+:([a-zA-Z0-9_]+)\)/i);
  const entityName = labelMatch ? labelMatch[1] : 'GraphNode';

  const propLines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\/\/\s*/, '').trim())
    .filter((l) => /^[a-zA-Z0-9_]+\s*:\s*[A-Z]+/i.test(l));

  const fields: { name: string; rawType: string; constraints: string[] }[] = [];
  for (const line of propLines) {
    const m = line.match(/^([a-zA-Z0-9_]+)\s*:\s*([A-Za-z0-9_]+)(.*)$/);
    if (!m) continue;
    const [, propName, rawType, rest] = m;
    const constraints: string[] = [];
    if (/PRIMARY\s+KEY/i.test(rest)) constraints.push('PRIMARY KEY');
    if (/UNIQUE/i.test(rest)) constraints.push('UNIQUE');
    fields.push({ name: propName, rawType: rawType.toUpperCase(), constraints });
  }

  // Fallback to sampleRecords keys if schema lines omitted
  if (fields.length === 0 && source.sampleRecords.length > 0) {
    const first = source.sampleRecords[0];
    for (const [key, val] of Object.entries(first)) {
      fields.push({
        name: key,
        rawType: inferTypeFromValue(val).raw,
        constraints: [],
      });
    }
  }

  if (fields.length === 0) {
    throw new Error(`No node properties extracted from Neo4j label "${entityName}".`);
  }

  return { entityName, fields };
}

export function extractAndNormalizeSources(
  sources: DataSourceConfig[],
  groundTruthMap: Record<string, string> = {}
): NormalizedAttribute[] {
  const attributes: NormalizedAttribute[] = [];

  for (const source of sources) {
    if (!source.connected) continue;

    let extracted: {
      entityName: string;
      fields: { name: string; rawType: string; constraints: string[] }[];
    };

    if (source.type === 'postgresql') {
      extracted = parsePostgresDDL(source);
    } else if (source.type === 'mongodb') {
      extracted = parseMongoSchema(source);
    } else {
      extracted = parseNeo4jSchema(source);
    }

    for (const field of extracted.fields) {
      const id = `${source.id}.${extracted.entityName}.${field.name}`;
      const dataType = normalizeDataType(field.rawType);
      const sampleValues = collectSampleValues(source.sampleRecords, field.name);
      const humanName = field.name
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/_/g, ' ')
        .toLowerCase();

      const semanticSummary = [
        `Database: ${source.type} (${source.name})`,
        `Entity: ${extracted.entityName}`,
        `Attribute: ${field.name} (${humanName})`,
        `Type: ${dataType}`,
        sampleValues.length > 0 ? `Examples: ${sampleValues.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      attributes.push({
        id,
        sourceId: source.id,
        sourceName: source.name,
        sourceType: source.type,
        entityName: extracted.entityName,
        fieldName: field.name,
        dataType,
        rawType: field.rawType,
        sampleValues,
        constraints: field.constraints,
        semanticSummary,
        groundTruthTargetId: groundTruthMap[id],
      });
    }
  }

  return attributes;
}
