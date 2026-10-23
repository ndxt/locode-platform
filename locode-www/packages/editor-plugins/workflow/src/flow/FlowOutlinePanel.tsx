import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { getFlowNodePresentation } from '../node-presentation';
import React, { useMemo } from 'react';
import { SidebarSearch } from '@shenbi/editor-ui';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import {
  Bot,
  Circle,
  CircleAlert,
  GitBranch,
  GitMerge,
  Milestone,
  Play,
  Repeat2,
  Route,
  Split,
  TimerReset,
  UserRoundCheck,
} from 'lucide-react';
import {
  requestFlowNodeFocus,
  requestFlowNodeProgress,
  usePublishedFlowDocument,
  usePublishedFlowSelection,
} from '../flow-store';
import { FLOW_NODE_DEFINITION_BY_TYPE, type FlowNodeType } from '../types';
import { validateFlowDocumentNode } from '../flow-validation';

const NODE_ICONS: Record<FlowNodeType, React.ComponentType<{ size?: number }>> = {
  start: Play,
  commonly: UserRoundCheck,
  auto: Bot,
  child: Milestone,
  synchro: TimerReset,
  end: Circle,
  branch: GitBranch,
  parallel: Split,
  instance: Repeat2,
  converge: GitMerge,
  youli: Route,
};

export function FlowOutlinePanel({ context }: { context: SidebarTabRenderContext }) {
  const locale = useCurrentLocale();
  const fileId = context.file?.id;
  const [query, setQuery] = React.useState('');
  const listRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => setQuery(''), [fileId]);
  React.useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [fileId, query]);
  const document = usePublishedFlowDocument(fileId);
  const selection = usePublishedFlowSelection(fileId);
  const isInstanceMode = document?.attrs?.editorMode === 'instance';
  const connectedNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const edge of document?.edges ?? []) {
      ids.add(edge.startNodeId);
      ids.add(edge.endNodeId);
    }
    return ids;
  }, [document?.edges]);

  if (!document) {
    return (
      <div className="flow-outline">
        <div className="flow-outline__empty">
          {workflowText('flowOutlinePanel.FlowOutlinePanel.openAWorkflowFileToViewItsNode')}
        </div>
      </div>
    );
  }

  const term = query.trim().toLocaleLowerCase();
  const visibleNodes = document.nodes
    .map((node) => {
      const definition = FLOW_NODE_DEFINITION_BY_TYPE[node.type];
      const label =
        typeof node.properties.nodeName === 'string' && node.properties.nodeName.trim()
          ? node.properties.nodeName
          : getFlowNodePresentation(definition).label;
      return { node, definition, label };
    })
    .filter(({ label }) => label.toLocaleLowerCase().includes(term));

  return (
    <div className="flow-outline flow-outline--definition">
      <SidebarSearch
        className="flow-outline__search"
        placeholder={workflowText('flowOutlinePanel.searchNodes')}
        aria-label={workflowText('flowOutlinePanel.searchNodes')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        addonAfter={<span className="flow-outline__count">{document.nodes.length}</span>}
      />
      <div className="flow-outline__list" ref={listRef}>
        {visibleNodes.length === 0 ? (
          <div className="flow-outline__empty">{workflowText('flowOutlinePanel.noMatches')}</div>
        ) : null}
        {visibleNodes.map(({ node, definition, label }) => {
          const Icon = NODE_ICONS[node.type];
          const isSelected = selection.kind === 'node' && selection.id === node.id;
          const validationIssues = validateFlowDocumentNode(node);
          const issueCount = validationIssues.length;
          const isOrphan =
            node.type !== 'start' && node.type !== 'end' && !connectedNodeIds.has(node.id);
          const warningText =
            validationIssues[0]?.message ??
            (isOrphan
              ? workflowText('flowOutlinePanel.warningText.nodeIsNotConnectedToTheWorkflow')
              : undefined);
          return (
            <button
              key={node.id}
              type="button"
              className={`flow-outline__row${isSelected ? ' flow-outline__row--selected' : ''}${issueCount > 0 ? ' flow-outline__row--error' : ''}${isOrphan && issueCount === 0 ? ' flow-outline__row--warning' : ''}`}
              title={warningText ?? label}
              aria-pressed={isSelected}
              onClick={() =>
                isInstanceMode
                  ? requestFlowNodeProgress(fileId, node.id)
                  : requestFlowNodeFocus(fileId, node.id)
              }
            >
              <span className="flow-outline__icon">
                <Icon size={14} />
              </span>
              <span className="flow-outline__content">
                <span className="flow-outline__label">{label}</span>
                <span className="flow-outline__type">
                  {getFlowNodePresentation(definition).label}
                </span>
              </span>
              {issueCount > 0 ? (
                <span className="flow-outline__badge">{issueCount > 99 ? '99+' : issueCount}</span>
              ) : warningText ? (
                <CircleAlert className="flow-outline__warning" size={13} />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
