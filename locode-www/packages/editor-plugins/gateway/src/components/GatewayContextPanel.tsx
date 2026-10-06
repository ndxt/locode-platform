import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import React from 'react';
import {
  ContextTypePicker,
  getPresentedFileProjection,
  useDiagnosticStore,
} from '@shenbi/editor-ui';
import { ChevronDown, ChevronRight, Check, Plus, Trash2, X } from 'lucide-react';
import {
  inferContextValueSchemaFromValue,
  mergeContextValueSchema,
  type ContextValueSchema,
  type ContextValueSchemaKind,
} from '@shenbi/schema';
import {
  buildGatewayContextProjection,
  type GatewayContextGroup,
  type GatewayContextSchema,
} from '../gateway-context';
import { useGatewaySidebarState } from './gateway-sidebar-state';

function schemaTypeLabel(kind: GatewayContextSchema['kind']): string {
  switch (kind) {
    case 'string':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'object':
      return 'object';
    case 'array':
      return 'array';
    case 'void':
      return 'void';
    case 'any':
    default:
      return 'any';
  }
}

const EDITABLE_CONTEXT_KINDS: ContextValueSchemaKind[] = [
  'string',
  'number',
  'boolean',
  'object',
  'array',
  'any',
];

function parseDefaultInput(raw: string): unknown {
  if (!raw.trim()) {
    return '';
  }
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function stringifyDefaultInput(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function inferParamSchema(
  name: string,
  value: unknown,
  schema: ContextValueSchema | undefined,
): ContextValueSchema {
  return mergeContextValueSchema(
    schema,
    inferContextValueSchemaFromValue(value, { type: 'default-value', id: name }),
  );
}

function SchemaTree({
  schema,
  depth,
  name,
}: {
  schema: GatewayContextSchema;
  depth: number;
  name: string;
}) {
  const properties = schema.properties ? Object.entries(schema.properties) : [];

  return (
    <div className="gateway-context__tree">
      <div className="gateway-context__field" style={{ paddingLeft: depth * 14 }}>
        <span className="gateway-context__field-name">{name}</span>
        <span className="gateway-context__field-type">{schemaTypeLabel(schema.kind)}</span>
      </div>
      {schema.kind === 'array' && schema.items ? (
        <SchemaTree schema={schema.items} depth={depth + 1} name="[item]" />
      ) : null}
      {properties.map(([key, value]) => (
        <SchemaTree key={key} schema={value} depth={depth + 1} name={key} />
      ))}
      {schema.allowUnknownChildren ? (
        <div
          className="gateway-context__field gateway-context__field--wildcard"
          style={{ paddingLeft: (depth + 1) * 14 }}
        >
          <span className="gateway-context__field-name">*</span>
          <span className="gateway-context__field-type">any</span>
        </div>
      ) : null}
    </div>
  );
}

function GatewayParamsEditor() {
  const sidebarState = useGatewaySidebarState();
  const params = sidebarState.documentParams ?? {};
  const contextSchema = sidebarState.documentContextSchema;
  const paramSchema = contextSchema?.params ?? {};
  const canEdit = Boolean(
    sidebarState.onDocumentParamsChange && sidebarState.onDocumentContextSchemaChange,
  );
  const [adding, setAdding] = React.useState(false);
  const [newKey, setNewKey] = React.useState('');
  const [newDefault, setNewDefault] = React.useState('');
  const [newKind, setNewKind] = React.useState<ContextValueSchemaKind>('string');
  const [useGlobalType, setUseGlobalType] = React.useState(false);
  const [newGlobalSchema, setNewGlobalSchema] = React.useState<ContextValueSchema | null>(null);
  const executeCommand = React.useMemo(
    () =>
      sidebarState.pluginContext?.commands?.execute
        ? async (commandId: string, payload?: unknown) =>
            sidebarState.pluginContext!.commands!.execute(commandId, payload)
        : undefined,
    [sidebarState.pluginContext],
  );

  const commitParam = () => {
    const key = newKey.trim();
    if (
      !key ||
      !sidebarState.onDocumentParamsChange ||
      !sidebarState.onDocumentContextSchemaChange
    ) {
      return;
    }
    const value = parseDefaultInput(newDefault);
    const nextParams = {
      ...params,
      [key]: value,
    };
    const manualSchema = mergeContextValueSchema(
      { kind: newKind, source: { type: 'manual', id: key, label: key } },
      inferContextValueSchemaFromValue(value, { type: 'default-value', id: key }),
    );
    const nextParamSchema = {
      ...paramSchema,
      [key]: useGlobalType && newGlobalSchema ? newGlobalSchema : manualSchema,
    };
    sidebarState.onDocumentParamsChange(nextParams);
    sidebarState.onDocumentContextSchemaChange({
      ...(contextSchema ?? {}),
      params: nextParamSchema,
    });
    setAdding(false);
    setNewKey('');
    setNewDefault('');
    setNewKind('string');
    setUseGlobalType(false);
    setNewGlobalSchema(null);
  };

  const deleteParam = (key: string) => {
    if (!sidebarState.onDocumentParamsChange || !sidebarState.onDocumentContextSchemaChange) {
      return;
    }
    const nextParams = { ...params };
    const nextParamSchema = { ...paramSchema };
    delete nextParams[key];
    delete nextParamSchema[key];
    sidebarState.onDocumentParamsChange(nextParams);
    sidebarState.onDocumentContextSchemaChange({
      ...(contextSchema ?? {}),
      params: nextParamSchema,
    });
  };

  const entries = Object.entries(params).sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <div className="gateway-context__group gateway-context__group--editable">
      <div className="gateway-context__group-header">
        <span className="gateway-context__group-content">
          <span className="gateway-context__group-title">{gatewayText('context.params')}</span>
          <span className="gateway-context__group-subtitle">
            {gatewayText('context.paramsSubtitle')}
          </span>
        </span>
        {canEdit ? (
          <button
            type="button"
            className="gateway-context__icon-btn"
            onClick={() => setAdding(true)}
            title={gatewayText('context.addParam')}
          >
            <Plus size={14} />
          </button>
        ) : null}
      </div>
      <div className="gateway-context__group-body">
        {entries.length === 0 && !adding ? (
          <div className="gateway-sidebar__empty">{gatewayText('context.emptyParams')}</div>
        ) : null}
        {entries.map(([key, value]) => {
          const schema = inferParamSchema(key, value, paramSchema[key]);
          return (
            <div key={key} className="gateway-context__param-row">
              <span className="gateway-context__field-name">{key}</span>
              <span className="gateway-context__field-type">{schemaTypeLabel(schema.kind)}</span>
              <span className="gateway-context__param-default" title={stringifyDefaultInput(value)}>
                {stringifyDefaultInput(value) || '—'}
              </span>
              {canEdit ? (
                <button
                  type="button"
                  className="gateway-context__icon-btn gateway-context__icon-btn--danger"
                  onClick={() => deleteParam(key)}
                  title={gatewayText('context.deleteParam')}
                >
                  <Trash2 size={12} />
                </button>
              ) : null}
            </div>
          );
        })}
        {adding ? (
          <div className="gateway-context__param-editor">
            <input
              autoFocus
              value={newKey}
              onChange={(event) => setNewKey(event.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  commitParam();
                }
                if (event.key === 'Escape') {
                  setAdding(false);
                }
              }}
              placeholder={gatewayText('context.paramName')}
              className="gateway-context__input"
            />
            <select
              value={newKind}
              onChange={(event) => setNewKind(event.target.value as ContextValueSchemaKind)}
              className="gateway-context__input"
              disabled={useGlobalType}
            >
              {EDITABLE_CONTEXT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {schemaTypeLabel(kind)}
                </option>
              ))}
            </select>
            <input
              value={newDefault}
              onChange={(event) => setNewDefault(event.target.value)}
              placeholder={gatewayText('context.defaultValue')}
              className="gateway-context__input"
            />
            <button
              type="button"
              className="gateway-context__icon-btn"
              onClick={() => {
                setUseGlobalType((value) => !value);
                setNewGlobalSchema(null);
              }}
              title={gatewayText('context.selectGlobalType')}
            >
              T
            </button>
            <button
              type="button"
              className="gateway-context__icon-btn"
              onClick={() => setAdding(false)}
              title={gatewayText('common.cancel')}
            >
              <X size={13} />
            </button>
            <button
              type="button"
              className="gateway-context__icon-btn"
              onClick={commitParam}
              disabled={!newKey.trim() || (useGlobalType && !newGlobalSchema)}
              title={gatewayText('common.save')}
            >
              <Check size={13} />
            </button>
            {useGlobalType ? (
              <div className="gateway-context__param-type-picker">
                <ContextTypePicker
                  executeCommand={executeCommand}
                  pluginContext={sidebarState.pluginContext}
                  onSchemaChange={setNewGlobalSchema}
                  testIdPrefix="gateway-param-type"
                  fieldListClassName="max-h-[160px] min-h-[88px]"
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ContextGroupCard({
  group,
  errorCount,
  defaultExpanded = false,
}: {
  group: GatewayContextGroup;
  errorCount: number;
  defaultExpanded?: boolean | undefined;
}) {
  const [expanded, setExpanded] = React.useState(defaultExpanded);

  return (
    <div
      className={`gateway-context__group${errorCount > 0 ? ' gateway-context__group--error' : ''}`}
    >
      <button
        type="button"
        className="gateway-context__group-header"
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="gateway-context__group-toggle">
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
        <span className="gateway-context__group-content">
          <span className="gateway-context__group-title">{group.title}</span>
          {group.subtitle ? (
            <span className="gateway-context__group-subtitle">{group.subtitle}</span>
          ) : null}
        </span>
        {errorCount > 0 ? <span className="gateway-context__badge">{errorCount}</span> : null}
      </button>
      {expanded ? (
        <div className="gateway-context__group-body">
          <SchemaTree schema={group.schema} depth={0} name={group.title} />
        </div>
      ) : null}
    </div>
  );
}

export function GatewayContextPanel() {
  useCurrentLocale();
  const sidebarState = useGatewaySidebarState();
  const fileId = sidebarState.fileId;
  const nodes = sidebarState.nodes;
  const edges = sidebarState.edges;
  const documentMeta = sidebarState.documentMeta;
  const documentParams = sidebarState.documentParams;
  const documentContextSchema = sidebarState.documentContextSchema;
  const nodeSchemas = sidebarState.nodeSchemas;
  const diagnosticUpdatedAt = useDiagnosticStore((state) =>
    fileId ? state.files[fileId]?.updatedAt : undefined,
  );
  void diagnosticUpdatedAt;

  if (!fileId || !nodes || !edges) {
    return <div className="gateway-sidebar__empty">{gatewayText('context.empty')}</div>;
  }

  const document = {
    id: fileId,
    name: sidebarState.documentName ?? fileId,
    type: 'api-gateway' as const,
    nodes: nodes.map((node) => ({
      id: node.id,
      kind: node.data.kind,
      label: node.data.label,
      position: node.position,
      config: node.data.config,
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? '',
      target: edge.target ?? '',
      targetHandle: edge.targetHandle ?? '',
    })),
    ...(documentMeta ? { meta: documentMeta } : {}),
    ...(documentParams ? { params: documentParams } : {}),
    ...(documentContextSchema ? { contextSchema: documentContextSchema } : {}),
  };

  const projection = buildGatewayContextProjection(document, { nodeSchemas });
  const diagnosticProjection = getPresentedFileProjection(fileId, 'api');
  const fileLevelErrorCount = Math.max(
    0,
    diagnosticProjection.fileErrorCount -
      Object.values(diagnosticProjection.nodeErrorCount).reduce((sum, count) => sum + count, 0),
  );

  return (
    <div className="gateway-sidebar">
      <div className="gateway-sidebar__section">
        <div className="gateway-sidebar__section-title">{gatewayText('context.fixed')}</div>
        <div className="gateway-context">
          <GatewayParamsEditor />
          {projection.fixedGroups.map((group, index) => (
            <ContextGroupCard
              key={group.id}
              group={group}
              errorCount={index === 0 ? fileLevelErrorCount : 0}
              defaultExpanded={index === 0}
            />
          ))}
        </div>
      </div>

      <div className="gateway-sidebar__section">
        <div className="gateway-sidebar__section-title">{gatewayText('context.connected')}</div>
        <div className="gateway-context">
          {projection.nodeGroups.length > 0 ? (
            projection.nodeGroups.map((group) => (
              <ContextGroupCard
                key={group.id}
                group={group}
                errorCount={
                  group.nodeId ? (diagnosticProjection.nodeErrorCount[group.nodeId] ?? 0) : 0
                }
              />
            ))
          ) : (
            <div className="gateway-sidebar__empty">{gatewayText('context.emptyConnected')}</div>
          )}
        </div>
      </div>

      {projection.orphanGroups.length > 0 ? (
        <div className="gateway-sidebar__section">
          <div className="gateway-sidebar__section-title">
            {gatewayText('context.disconnected')}
          </div>
          <div className="gateway-context">
            {projection.orphanGroups.map((group) => (
              <ContextGroupCard
                key={group.id}
                group={group}
                errorCount={
                  group.nodeId ? (diagnosticProjection.nodeErrorCount[group.nodeId] ?? 0) : 0
                }
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
