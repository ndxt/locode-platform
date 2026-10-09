import { useCurrentLocale } from '@shenbi/i18n';
import { Alert, Button, Empty, Spin, Tag, theme } from 'antd';
import { X } from 'lucide-react';
import { useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { workflowText } from '../i18n';
import { isFlowDocumentSchema } from '../flow-document';
import type { FlowDocumentSchema, FlowInstanceGraphResult, Selection } from '../types';
import { InstanceCanvas } from './InstanceCanvas';
import { InstanceProgressContent } from './InstanceProgressContent';
import { buildInstanceGraphView, getFlowInstanceNodeStateOption } from './instance-runtime';
import '../styles/flow.css';
import './flow-instance-view.css';

export interface FlowInstanceViewProps {
  /** An already authorized instance snapshot. This view never fetches or changes business data. */
  data?: FlowInstanceGraphResult | null | undefined;
  height?: number | undefined;
  fitView?: boolean | undefined;
  showMinimap?: boolean | undefined;
  showLegend?: boolean | undefined;
  emptyText?: string | undefined;
  loading?: boolean | undefined;
  error?: string | undefined;
  style?: CSSProperties | undefined;
  className?: string | undefined;
}

const ignoreGraphChange = () => {};
const LEGEND_STATES = ['waiting', 'complete', 'suspend', 'pending'] as const;

function stopEditorKeys(event: KeyboardEvent<HTMLDivElement>) {
  // Multiple embedded diagrams can coexist with the working editor. Selection,
  // pan and zoom belong to this view, never to the editor's save/history/delete.
  event.stopPropagation();
  if ((event.ctrlKey || event.metaKey) && ['s', 'z', 'y'].includes(event.key.toLowerCase())) {
    event.preventDefault();
  }
}

function InstanceSnapshot({
  graph,
  flowInstId,
  fitView,
  showMinimap,
  showLegend,
}: {
  graph: ReturnType<typeof buildInstanceGraphView>;
  flowInstId: string;
  fitView: boolean;
  showMinimap: boolean;
  showLegend: boolean;
}) {
  useCurrentLocale();
  const [selection, setSelection] = useState<Selection>({ kind: 'document' });
  const selectedNode =
    selection.kind === 'node' ? graph.nodes.find((node) => node.id === selection.id) : undefined;

  return (
    <>
      {showLegend ? (
        <div className="flow-instance-view__legend">
          {graph.document.name ? <strong>{graph.document.name}</strong> : null}
          {LEGEND_STATES.map((state) => {
            const option = getFlowInstanceNodeStateOption(state);
            return (
              <Tag key={state} {...(option?.color ? { color: option.color } : {})}>
                {option?.label ?? state}
              </Tag>
            );
          })}
        </div>
      ) : null}
      <div className="flow-instance-view__body">
        <div className="flow-instance-view__canvas">
          <InstanceCanvas
            nodes={graph.nodes}
            edges={graph.edges}
            readOnly={true}
            keyboardScope="canvas"
            fitView={fitView}
            showMinimap={showMinimap}
            selectedElement={selection}
            onSelectElement={setSelection}
            onNodesChange={ignoreGraphChange}
            onEdgesChange={ignoreGraphChange}
          />
        </div>
        {selectedNode ? (
          <aside
            className="flow-instance-view__progress"
            aria-label={workflowText(
              'plugin.createFlowManagementPlugin.contributes.inspectorTabs.label.progress',
            )}
          >
            <div className="flow-instance-view__progress-toolbar">
              <Button
                type="text"
                size="small"
                aria-label={workflowText('close')}
                icon={<X size={14} />}
                onClick={() => setSelection({ kind: 'document' })}
              />
            </div>
            <InstanceProgressContent
              node={selectedNode}
              records={graph.progressRecordsByNodeId.get(selectedNode.id) ?? []}
              flowInstId={flowInstId}
            />
          </aside>
        ) : null}
      </div>
    </>
  );
}

/** The designer's instance renderer without its workbench, global store or host commands. */
export function FlowInstanceView({
  data,
  height = 520,
  fitView = true,
  showMinimap = false,
  showLegend = true,
  emptyText,
  loading = false,
  error,
  style,
  className,
}: FlowInstanceViewProps) {
  const locale = useCurrentLocale();
  const { token } = theme.useToken();
  // Business pages can live inside a differently themed IDE. Keep this diagram
  // on the page's Ant Design theme instead of inheriting workbench root tokens.
  const themeStyle: CSSProperties & Record<`--${string}`, string> = {
    color: token.colorText,
    '--bg-canvas': token.colorBgLayout,
    '--bg-panel': token.colorBgContainer,
    '--border-ide': token.colorBorderSecondary,
    '--border-primary': token.colorPrimary,
    '--text-primary': token.colorText,
    '--text-secondary': token.colorTextSecondary,
    '--text-muted': token.colorTextTertiary,
    '--primary': token.colorPrimary,
    '--hover-bg': token.colorFillTertiary,
    '--grid-line': token.colorBorderSecondary,
    '--color-bg-canvas': token.colorBgLayout,
    '--color-bg-panel': token.colorBgContainer,
    '--color-bg-sidebar': token.colorBgContainer,
    '--color-border': token.colorBorderSecondary,
    '--color-border-ide': token.colorBorderSecondary,
    '--color-border-hover': token.colorBorder,
    '--color-text-primary': token.colorText,
    '--color-text-secondary': token.colorTextSecondary,
    '--color-text-muted': token.colorTextTertiary,
    '--color-text-inverse': token.colorTextLightSolid,
    '--color-primary': token.colorPrimary,
    '--color-primary-hover': token.colorPrimaryHover,
    '--color-primary-bg': token.colorPrimaryBg,
    '--color-hover-bg': token.colorFillTertiary,
    '--color-active-bg': token.colorFillSecondary,
    '--color-node-bg': token.colorBgContainer,
    '--color-node-border': token.colorBorder,
    '--color-danger': token.colorError,
    '--color-danger-hover': token.colorErrorHover,
    '--color-danger-bg': token.colorErrorBg,
    '--canvas-chrome-bg': token.colorBgElevated,
    '--canvas-chrome-border': token.colorBorderSecondary,
    '--canvas-chrome-shadow': token.boxShadowSecondary,
    '--canvas-minimap-bg': token.colorBgLayout,
    '--canvas-minimap-stage-bg': token.colorFillSecondary,
    '--canvas-minimap-stage-border': token.colorBorder,
    '--canvas-minimap-node-bg': token.colorPrimaryBg,
    '--canvas-minimap-node-border': token.colorPrimaryBorder,
    '--canvas-minimap-mask-bg': token.colorFill,
    '--canvas-minimap-viewport-bg': `color-mix(in srgb, ${token.colorPrimary} 8%, transparent)`,
    '--canvas-minimap-viewport-border': token.colorPrimary,
  };
  const snapshot = useMemo(() => {
    if (!data?.flow) return {};
    try {
      // Editor normalization supplies starter nodes for empty documents. An
      // instance view must instead show only nodes from the supplied snapshot.
      const definition = data.flow;
      const canonical = isFlowDocumentSchema(definition);
      const rawNodes = canonical
        ? definition.nodes
        : (definition as Record<string, unknown>).nodeList;
      const rawEdges = canonical
        ? definition.edges
        : (definition as Record<string, unknown>).transList;
      if (!Array.isArray(rawNodes) || !Array.isArray(rawEdges)) {
        throw new Error(workflowText('instanceGraphView.loadFailed'));
      }
      if (rawNodes.length === 0) return {};
      const nodeIdKey = canonical ? 'id' : 'nodeId';
      if (
        !rawNodes.some(
          (node: unknown) =>
            node &&
            typeof node === 'object' &&
            typeof (node as Record<string, unknown>)[nodeIdKey] === 'string' &&
            String((node as Record<string, unknown>)[nodeIdKey]).trim(),
        )
      ) {
        throw new Error(workflowText('instanceGraphView.loadFailed'));
      }
      const fallback: FlowDocumentSchema = {
        id: data.flowCode ?? data.flowInstId,
        name: typeof data.flowInst?.flowOptName === 'string' ? data.flowInst.flowOptName : '',
        type: 'workflow-flow',
        attrs: {},
        nodes: [],
        edges: [],
      };
      return { graph: buildInstanceGraphView(data, fallback), key: JSON.stringify(data) };
    } catch (cause) {
      return {
        error:
          cause instanceof Error ? cause.message : workflowText('instanceGraphView.loadFailed'),
      };
    }
  }, [data, locale]);
  const safeHeight = Number.isFinite(height) ? Math.max(240, height) : 520;
  const failure = error || snapshot.error;

  return (
    <div
      className={['flow-instance-view', className].filter(Boolean).join(' ')}
      data-instance-view="flow"
      style={{ ...themeStyle, height: safeHeight, ...style }}
      onKeyDown={stopEditorKeys}
      onKeyUp={(event) => event.stopPropagation()}
    >
      {failure ? (
        <div className="flow-instance-view__placeholder">
          <Alert type="error" showIcon title={failure} />
        </div>
      ) : loading ? (
        <div className="flow-instance-view__placeholder" role="status">
          <Spin />
        </div>
      ) : snapshot.graph?.nodes.length ? (
        <InstanceSnapshot
          key={snapshot.key}
          graph={snapshot.graph}
          flowInstId={data?.flowInstId ?? ''}
          fitView={fitView}
          showMinimap={showMinimap}
          showLegend={showLegend}
        />
      ) : (
        <div className="flow-instance-view__placeholder">
          <Empty
            description={
              emptyText ?? workflowText('flowLogsPanel.renderContent.description.noData')
            }
          />
        </div>
      )}
    </div>
  );
}
