import React from 'react';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { ChevronDown, ChevronRight } from 'lucide-react';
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
        <div className="gateway-context__field gateway-context__field--wildcard" style={{ paddingLeft: (depth + 1) * 14 }}>
          <span className="gateway-context__field-name">*</span>
          <span className="gateway-context__field-type">any</span>
        </div>
      ) : null}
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
    <div className={`gateway-context__group${errorCount > 0 ? ' gateway-context__group--error' : ''}`}>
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
        {errorCount > 0 ? (
          <span className="gateway-context__badge">{errorCount}</span>
        ) : null}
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
  const sidebarState = useGatewaySidebarState();
  const fileId = sidebarState.fileId;
  const nodes = sidebarState.nodes;
  const edges = sidebarState.edges;
  const documentMeta = sidebarState.documentMeta;
  const documentParams = sidebarState.documentParams;
  const diagnosticUpdatedAt = useDiagnosticStore((state) =>
    fileId ? state.files[fileId]?.updatedAt : undefined,
  );
  void diagnosticUpdatedAt;

  if (!fileId || !nodes || !edges) {
    return <div className="gateway-sidebar__empty">当前没有可展示的上下文。</div>;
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
  };

  const projection = buildGatewayContextProjection(document);
  const diagnosticProjection = useDiagnosticStore.getState().getFileProjection(fileId);
  const fileLevelErrorCount = Math.max(
    0,
    diagnosticProjection.fileErrorCount
      - Object.values(diagnosticProjection.nodeErrorCount).reduce((sum, count) => sum + count, 0),
  );

  return (
    <div className="gateway-sidebar">
      <div className="gateway-sidebar__section">
        <div className="gateway-sidebar__section-title">固定上下文</div>
        <div className="gateway-context">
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
        <div className="gateway-sidebar__section-title">在线节点上下文</div>
        <div className="gateway-context">
          {projection.nodeGroups.length > 0 ? projection.nodeGroups.map((group) => (
            <ContextGroupCard
              key={group.id}
              group={group}
              errorCount={group.nodeId ? diagnosticProjection.nodeErrorCount[group.nodeId] ?? 0 : 0}
            />
          )) : (
            <div className="gateway-sidebar__empty">当前主链上还没有可推导的节点上下文。</div>
          )}
        </div>
      </div>

      {projection.orphanGroups.length > 0 ? (
        <div className="gateway-sidebar__section">
          <div className="gateway-sidebar__section-title">未连接节点上下文</div>
          <div className="gateway-context">
            {projection.orphanGroups.map((group) => (
              <ContextGroupCard
                key={group.id}
                group={group}
                errorCount={group.nodeId ? diagnosticProjection.nodeErrorCount[group.nodeId] ?? 0 : 0}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
