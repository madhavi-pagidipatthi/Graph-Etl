import React, { useState } from 'react';
import { Database, Plus, Code2, Table2, Check, X, ChevronDown, ChevronUp } from 'lucide-react';
import type {
  DataSourceConfig,
  DatabaseType,
  NormalizedAttribute,
  TargetSchemaField,
  UserRole,
} from '../types/graphEtl';

interface SourcesPanelProps {
  sources: DataSourceConfig[];
  normalizedAttributes: NormalizedAttribute[];
  targetEntityName: string;
  targetFields: TargetSchemaField[];
  userRole: UserRole;
  busy: boolean;
  onToggleSource: (sourceId: string) => Promise<void>;
  onUpdateSource: (
    sourceId: string,
    rawSchemaText: string,
    sampleRecords: Record<string, unknown>[]
  ) => Promise<void>;
  onAddSource: (payload: {
    name: string;
    type: DatabaseType;
    connectionUri: string;
    description: string;
    rawSchemaText: string;
    sampleRecords: Record<string, unknown>[];
  }) => Promise<void>;
}

const DEFAULT_TEMPLATES: Record<
  DatabaseType,
  { schema: string; records: string; uri: string }
> = {
  postgresql: {
    uri: 'postgresql://analytics.campus.edu:5432/records',
    schema: `CREATE TABLE alumni_records (
  alum_id VARCHAR(20) PRIMARY KEY,
  full_student_name VARCHAR(120) NOT NULL,
  personal_email VARCHAR(160),
  grad_gpa NUMERIC(4,2)
);`,
    records: JSON.stringify(
      [
        {
          alum_id: 'STU-1001',
          full_student_name: 'Aarav Sharma',
          personal_email: 'aarav.sharma@campus.edu',
          grad_gpa: 8.92,
        },
      ],
      null,
      2
    ),
  },
  mongodb: {
    uri: 'mongodb+srv://cluster.campus.edu/admissions',
    schema: JSON.stringify(
      {
        collection: 'applicants',
        schema: {
          applicantCode: 'string',
          candidateName: 'string',
          contactEmail: 'string',
          branchName: 'string',
        },
      },
      null,
      2
    ),
    records: JSON.stringify(
      [
        {
          applicantCode: 'STU-1007',
          candidateName: 'Priya Nair',
          contactEmail: 'priya.nair@campus.edu',
          branchName: 'Computer Science',
        },
      ],
      null,
      2
    ),
  },
  neo4j: {
    uri: 'bolt://neo4j.campus.edu:7687/alumni',
    schema: `// Node Label: (:MentorProfile)
// Properties on (:MentorProfile):
// StudentID: STRING (PRIMARY KEY)
// display_name: STRING
// email_addr: STRING
// dept_title: STRING`,
    records: JSON.stringify(
      [
        {
          StudentID: 'STU-1002',
          display_name: 'Meera Krishnan',
          email_addr: 'meera.k@campus.edu',
          dept_title: 'Electronics & Communication',
        },
      ],
      null,
      2
    ),
  },
};

export const SourcesPanel: React.FC<SourcesPanelProps> = ({
  sources,
  normalizedAttributes,
  targetEntityName,
  targetFields,
  userRole,
  busy,
  onToggleSource,
  onUpdateSource,
  onAddSource,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(sources[0]?.id ?? null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSchema, setEditSchema] = useState('');
  const [editRecords, setEditRecords] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<DatabaseType>('postgresql');
  const [newUri, setNewUri] = useState(DEFAULT_TEMPLATES.postgresql.uri);
  const [newDesc, setNewDesc] = useState('');
  const [newSchema, setNewSchema] = useState(DEFAULT_TEMPLATES.postgresql.schema);
  const [newRecords, setNewRecords] = useState(DEFAULT_TEMPLATES.postgresql.records);
  const [addError, setAddError] = useState<string | null>(null);

  const isReadOnly = userRole === 'viewer';

  const startEdit = (src: DataSourceConfig) => {
    setEditingId(src.id);
    setEditSchema(src.rawSchemaText);
    setEditRecords(JSON.stringify(src.sampleRecords, null, 2));
    setEditError(null);
    setExpandedId(src.id);
  };

  const handleSaveEdit = async (sourceId: string) => {
    setEditError(null);
    try {
      const parsedRecords = JSON.parse(editRecords);
      if (!Array.isArray(parsedRecords)) {
        setEditError('Sample records must be a JSON array.');
        return;
      }
      await onUpdateSource(sourceId, editSchema, parsedRecords);
      setEditingId(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Invalid JSON in sample records.');
    }
  };

  const handleTypeSwitch = (nextType: DatabaseType) => {
    setNewType(nextType);
    setNewUri(DEFAULT_TEMPLATES[nextType].uri);
    setNewSchema(DEFAULT_TEMPLATES[nextType].schema);
    setNewRecords(DEFAULT_TEMPLATES[nextType].records);
  };

  const handleCreateSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    if (!newName.trim()) {
      setAddError('Please enter a source database name.');
      return;
    }
    try {
      const parsedRecords = JSON.parse(newRecords);
      if (!Array.isArray(parsedRecords)) {
        setAddError('Sample records must be a valid JSON array.');
        return;
      }
      await onAddSource({
        name: newName.trim(),
        type: newType,
        connectionUri: newUri.trim(),
        description: newDesc.trim() || `Custom ${newType} source`,
        rawSchemaText: newSchema,
        sampleRecords: parsedRecords,
      });
      setShowAddForm(false);
      setNewName('');
      setNewDesc('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Could not add data source.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Section Header */}
      <div className="notus-card px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            01. Heterogeneous Data Sources & Schema Extraction
          </h2>
          <p className="mt-1 text-xs text-slate-500 max-w-2xl">
            Connect PostgreSQL, MongoDB, and Neo4j sources. Schemas are parsed from raw DDL, JSON collections, and Cypher node definitions into a common normalized representation.
          </p>
        </div>
        <button
          type="button"
          disabled={busy || isReadOnly}
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-md bg-[#5e72e4] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#4c60d3] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          {showAddForm ? 'Close Source Form' : 'Add Custom Source'}
        </button>
      </div>

      {/* Add Custom Source Drawer */}
      {showAddForm && (
        <form
          onSubmit={handleCreateSource}
          className="notus-card p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Register New Heterogeneous Source
            </h3>
            <span className="text-xs text-slate-500">
              Automatically extracted and normalized on save
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Source Name
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Alumni PostgreSQL"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Database Engine
              </label>
              <select
                value={newType}
                onChange={(e) => handleTypeSwitch(e.target.value as DatabaseType)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="postgresql">PostgreSQL (Relational SQL)</option>
                <option value="mongodb">MongoDB (NoSQL Document)</option>
                <option value="neo4j">Neo4j (Property Graph)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Connection URI
              </label>
              <input
                type="text"
                value={newUri}
                onChange={(e) => setNewUri(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Raw Schema Definition ({newType === 'postgresql' ? 'SQL DDL' : newType === 'mongodb' ? 'JSON Schema' : 'Cypher Node Properties'})
              </label>
              <textarea
                rows={7}
                value={newSchema}
                onChange={(e) => setNewSchema(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Sample Source Records (JSON Array)
              </label>
              <textarea
                rows={7}
                value={newRecords}
                onChange={(e) => setNewRecords(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {addError && (
            <p className="text-xs font-medium text-red-600">{addError}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-[#5e72e4] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4c60d3] disabled:opacity-50 transition-colors"
            >
              Extract & Connect Source
            </button>
          </div>
        </form>
      )}

      {/* Connected Database Sources List */}
      <div className="grid grid-cols-1 gap-4">
        {sources.map((src) => {
          const isExpanded = expandedId === src.id;
          const isEditing = editingId === src.id;
          const attrCount = normalizedAttributes.filter((a) => a.sourceId === src.id).length;

          return (
            <div
              key={src.id}
              className="notus-card overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-white shrink-0 ${
                        src.type === 'postgresql'
                          ? 'bg-[#0284c7]'
                          : src.type === 'mongodb'
                            ? 'bg-[#10b981]'
                            : 'bg-[#ec4899]'
                      }`}
                    >
                      <Database className="h-4 w-4" />
                    </span>
                    <h3 className="text-base font-semibold text-slate-900 truncate">
                      {src.name}
                    </h3>
                    <span
                      className={`text-xs font-semibold ${
                        src.connected ? 'text-[#10b981]' : 'text-slate-400'
                      }`}
                    >
                      {src.connected ? 'Connected' : 'Disconnected'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono uppercase">{src.type}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono truncate max-w-md">{src.connectionUri}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{attrCount} extracted attributes</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{src.sampleRecords.length} sample rows</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => onToggleSource(src.id)}
                    className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    {src.connected ? 'Disconnect' : 'Connect'}
                  </button>
                  {!isEditing && (
                    <button
                      type="button"
                      disabled={busy || isReadOnly}
                      onClick={() => startEdit(src)}
                      className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      Edit Schema
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : src.id)}
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                  >
                    {isExpanded ? (
                      <>
                        Hide <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Inspect <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4 space-y-4">
                  <p className="text-xs text-slate-600">{src.description}</p>
                  {isEditing ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1.5">
                            Schema Definition
                          </label>
                          <textarea
                            rows={9}
                            value={editSchema}
                            onChange={(e) => setEditSchema(e.target.value)}
                            className="w-full rounded-md border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1.5">
                            Sample Records (JSON)
                          </label>
                          <textarea
                            rows={9}
                            value={editRecords}
                            onChange={(e) => setEditRecords(e.target.value)}
                            className="w-full rounded-md border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      </div>
                      {editError && (
                        <p className="text-xs font-medium text-red-600">{editError}</p>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveEdit(src.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#5e72e4] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c60d3] disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" /> Save & Re-Extract
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-2">
                          <Code2 className="h-3.5 w-3.5 text-slate-500" />
                          Extracted Source Schema
                        </div>
                        <pre className="overflow-x-auto rounded-md border border-slate-200 bg-white p-3 font-mono text-xs text-slate-800 leading-relaxed">
                          {src.rawSchemaText}
                        </pre>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-2">
                          <Table2 className="h-3.5 w-3.5 text-slate-500" />
                          Sample Source Data ({src.sampleRecords.length} rows)
                        </div>
                        <pre className="max-h-56 overflow-auto rounded-md border border-slate-200 bg-white p-3 font-mono text-xs text-slate-800 leading-relaxed">
                          {JSON.stringify(src.sampleRecords, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Normalized Schema & Target Catalog Grid */}
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-3 pt-2">
        <div className="xl:col-span-2 space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              02. Normalized Attribute Catalog
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {normalizedAttributes.length} attributes ready for embedding
            </span>
          </div>
          <div className="notus-card overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="notus-table-head text-[11px] font-semibold">
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Attribute</th>
                  <th className="py-3 px-4">Normalized Type</th>
                  <th className="py-3 px-4">Sample Values</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {normalizedAttributes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                      Connect at least one source database to extract normalized attributes.
                    </td>
                  </tr>
                ) : (
                  normalizedAttributes.map((attr) => (
                    <tr key={attr.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                        {attr.sourceName}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {attr.entityName}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {attr.fieldName}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {attr.dataType}
                        <span className="text-slate-400"> ({attr.rawType})</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 truncate max-w-xs">
                        {attr.sampleValues.length > 0 ? attr.sampleValues.join(', ') : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              Canonical Target Schema
            </h3>
            <span className="text-xs font-mono text-slate-500">{targetEntityName}</span>
          </div>
          <div className="notus-card divide-y divide-slate-100">
            {targetFields.map((tf) => (
              <div key={tf.id} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {tf.fieldName}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {tf.dataType}
                    {tf.isPrimaryKey ? ' · PK' : tf.required ? ' · Required' : ''}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  {tf.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
