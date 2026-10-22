import { i18n, useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import React from 'react';
import { Collapse, Popover, Tag, Tooltip } from 'antd';
import { resolveContractPresentation } from '@shenbi/schema';
import { getPresentedFileProjection, SidebarSearch, useDiagnosticStore } from '@shenbi/editor-ui';
import * as LucideIcons from 'lucide-react';
import { buildGatewayOutlineProjection, type GatewayOutlineItem } from '../gateway-outline';
import { useGatewaySidebarState } from './gateway-sidebar-state';
import { NODE_CONTRACTS, type GatewayNode, type GatewayNodeKind } from '../types';

type LucideIconComponent = React.ComponentType<{
  size?: number;
  className?: string;
  strokeWidth?: number;
}>;

function renderNodeIcon(iconName?: string) {
  if (!iconName) {
    return <LucideIcons.Box size={14} />;
  }
  const Icon = (LucideIcons as unknown as Record<string, LucideIconComponent>)[iconName];
  if (!Icon) {
    return <LucideIcons.Box size={14} />;
  }
  return <Icon size={14} />;
}

function shouldIndentChildren(item: GatewayOutlineItem): boolean {
  if (item.kind === 'group') {
    return true;
  }
  if (item.kind !== 'node') {
    return false;
  }
  return item.nodeKind === 'branch' || item.nodeKind === 'loop-start';
}

function searchOutline(items: GatewayOutlineItem[], query: string): GatewayOutlineItem[] {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return items;
  const matches: GatewayOutlineItem[] = [];
  const visit = (item: GatewayOutlineItem) => {
    if (item.kind === 'node' && item.label.toLocaleLowerCase().includes(term)) {
      matches.push({ ...item, children: [] });
    }
    item.children.forEach(visit);
  };
  items.forEach(visit);
  return matches;
}

function GatewayNodeSummary({
  nodes,
  selectedNodeId,
  onSelectNode,
}: {
  nodes: GatewayNode[];
  selectedNodeId?: string | undefined;
  onSelectNode?: ((nodeId: string) => void) | undefined;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [expandedGroups, setExpandedGroups] = React.useState<string[]>([]);
  const resultsRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  }, [query]);
  const groups = new Map<GatewayNodeKind, GatewayNode[]>();
  for (const node of nodes) {
    const group = groups.get(node.data.kind) ?? [];
    group.push(node);
    groups.set(node.data.kind, group);
  }
  const term = query.trim().toLocaleLowerCase();
  const visibleGroups = [...groups]
    .map(
      ([kind, group]) =>
        [kind, group.filter((node) => node.data.label.toLocaleLowerCase().includes(term))] as const,
    )
    .filter(([, group]) => group.length > 0);
  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          setExpandedGroups([]);
          setQuery('');
        }
      }}
      trigger="click"
      placement="rightTop"
      destroyOnHidden
      title={
        <div className="gateway-outline-summary__heading">
          <span>{gatewayText('outline.nodeSummary')}</span>
          <SidebarSearch
            placeholder={gatewayText('outline.searchNodes')}
            aria-label={gatewayText('outline.summarySearchNodes')}
            value={query}
            onChange={(event) => {
              const value = event.target.value;
              const nextTerm = value.trim().toLocaleLowerCase();
              setQuery(value);
              setExpandedGroups(
                nextTerm
                  ? [...groups]
                      .filter(([, group]) =>
                        group.some((node) =>
                          node.data.label.toLocaleLowerCase().includes(nextTerm),
                        ),
                      )
                      .map(([kind]) => kind)
                  : [],
              );
            }}
          />
        </div>
      }
      content={
        <div
          className="gateway-outline-summary"
          ref={resultsRef}
          role="dialog"
          aria-label={gatewayText('outline.nodeSummary')}
        >
          {visibleGroups.length === 0 ? (
            <div className="gateway-sidebar__empty">{gatewayText('outline.noMatches')}</div>
          ) : null}
          <Collapse
            ghost
            size="small"
            activeKey={expandedGroups}
            onChange={setExpandedGroups}
            items={visibleGroups.map(([kind, group]) => {
              const contract = NODE_CONTRACTS[kind];
              const typeLabel = contract
                ? (resolveContractPresentation(
                    contract,
                    i18n.language === 'en-US' ? 'en-US' : 'zh-CN',
                    'gateway',
                  ).displayNameKey ?? kind)
                : kind;
              return {
                key: kind,
                label: (
                  <Tag
                    className="gateway-outline-summary__group"
                    color={contract?.color ?? 'default'}
                    icon={renderNodeIcon(contract?.icon)}
                  >
                    {typeLabel}
                  </Tag>
                ),
                extra: <span className="gateway-outline-summary__total">{group.length}</span>,
                children: group.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    className="gateway-outline__row"
                    aria-pressed={selectedNodeId === node.id}
                    title={node.data.label || typeLabel}
                    onClick={() => {
                      onSelectNode?.(node.id);
                      setOpen(false);
                    }}
                  >
                    <span className="gateway-outline__label">{node.data.label || typeLabel}</span>
                  </button>
                )),
              };
            })}
          />
        </div>
      }
    >
      <Tooltip title={open ? null : gatewayText('outline.viewNodeSummary')}>
        <button
          type="button"
          className="gateway-outline__count"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={gatewayText('outline.nodeCount', { count: nodes.length })}
        >
          <Tag color="blue">{nodes.length}</Tag>
        </button>
      </Tooltip>
    </Popover>
  );
}

function OutlineRow({
  item,
  depth,
  selectedNodeId,
  nodeErrorCount,
  nodeFirstMessage,
  onSelectNode,
}: {
  item: GatewayOutlineItem;
  depth: number;
  selectedNodeId?: string | undefined;
  nodeErrorCount: Record<string, number>;
  nodeFirstMessage: Record<string, string>;
  onSelectNode?: ((nodeId: string) => void) | undefined;
}) {
  const errorCount = item.nodeId ? (nodeErrorCount[item.nodeId] ?? 0) : 0;
  const isSelected = Boolean(item.nodeId && selectedNodeId === item.nodeId);
  const isClickable = Boolean(item.nodeId && item.kind === 'node');

  return (
    <div className="gateway-outline__branch">
      <button
        type="button"
        className={`gateway-outline__row${isSelected ? ' gateway-outline__row--selected' : ''}${errorCount > 0 ? ' gateway-outline__row--error' : ''}`}
        style={{ paddingLeft: 5 + depth * 16 }}
        title={errorCount > 0 && item.nodeId ? nodeFirstMessage[item.nodeId] : item.hint}
        disabled={!isClickable}
        onClick={() => {
          if (item.nodeId && onSelectNode) {
            onSelectNode(item.nodeId);
          }
        }}
      >
        <span
          className={`gateway-outline__icon${item.kind === 'reference' ? ' gateway-outline__icon--muted' : ''}`}
        >
          {renderNodeIcon(item.icon)}
        </span>
        <span className="gateway-outline__content">
          <span className="gateway-outline__label">{item.label}</span>
          {item.typeLabel ? <span className="gateway-outline__type">{item.typeLabel}</span> : null}
        </span>
        {errorCount > 0 ? <span className="gateway-outline__badge">{errorCount}</span> : null}
      </button>
      {item.children.length > 0 ? (
        <div className="gateway-outline__children">
          {item.children.map((child) => (
            <OutlineRow
              key={child.id}
              item={child}
              depth={depth + (shouldIndentChildren(item) ? 1 : 0)}
              selectedNodeId={selectedNodeId}
              nodeErrorCount={nodeErrorCount}
              nodeFirstMessage={nodeFirstMessage}
              onSelectNode={onSelectNode}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function GatewayOutlinePanel() {
  useCurrentLocale();
  const sidebarState = useGatewaySidebarState();
  const fileId = sidebarState.fileId;
  const [query, setQuery] = React.useState('');
  const listRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => setQuery(''), [fileId]);
  React.useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [fileId, query]);
  const nodes = sidebarState.nodes;
  const edges = sidebarState.edges;
  const diagnosticUpdatedAt = useDiagnosticStore((state) =>
    fileId ? state.files[fileId]?.updatedAt : undefined,
  );
  void diagnosticUpdatedAt;

  if (!fileId || !nodes || !edges) {
    return <div className="gateway-sidebar__empty">{gatewayText('outline.empty')}</div>;
  }

  const projection = getPresentedFileProjection(fileId, 'api');
  const outline = buildGatewayOutlineProjection({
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
  });
  const visibleOutline = searchOutline(outline.tree, query);

  return (
    <div className="gateway-sidebar gateway-sidebar--outline">
      <div className="gateway-sidebar__section">
        <SidebarSearch
          className="gateway-outline__search"
          placeholder={gatewayText('outline.searchNodes')}
          aria-label={gatewayText('outline.searchNodes')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          addonAfter={
            <GatewayNodeSummary
              key={fileId}
              nodes={nodes}
              selectedNodeId={sidebarState.selectedNodeId}
              onSelectNode={sidebarState.onSelectNode}
            />
          }
        />
        <div className="gateway-outline" ref={listRef}>
          {visibleOutline.length === 0 ? (
            <div className="gateway-sidebar__empty">{gatewayText('outline.noMatches')}</div>
          ) : null}
          {visibleOutline.map((item) => (
            <OutlineRow
              key={item.id}
              item={item}
              depth={0}
              selectedNodeId={sidebarState.selectedNodeId}
              nodeErrorCount={projection.nodeErrorCount}
              nodeFirstMessage={projection.nodeFirstMessage}
              onSelectNode={sidebarState.onSelectNode}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
