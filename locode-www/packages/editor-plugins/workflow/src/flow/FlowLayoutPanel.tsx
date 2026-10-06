import { workflowLayoutIssueText } from '../layout-presentation';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import type { WorkflowLayoutOptions, WorkflowLayoutResult } from '@shenbi/workflow-layout';
import type { FlowDocumentSchema } from '../types';

const PROTECTION_REASONS: Record<string, string> = {
  get fixed() {
    return workflowText('flowLayoutPanel.PROTECTION_REASONS.fixed.fixed');
  },
  get 'outside-scope'() {
    return workflowText(
      'flowLayoutPanel.PROTECTION_REASONS.outside-scope.outsideTheSelectionRemainsUnchanged',
    );
  },
  get 'manual-position'() {
    return workflowText(
      'flowLayoutPanel.PROTECTION_REASONS.manual-position.preserveManualPositions',
    );
  },
  get 'legacy-position'() {
    return workflowText(
      'flowLayoutPanel.PROTECTION_REASONS.legacy-position.preserveExistingPositions',
    );
  },
  get 'protected-container'() {
    return workflowText(
      'flowLayoutPanel.PROTECTION_REASONS.protected-container.withinAProtectedArea',
    );
  },
  get 'route-only'() {
    return workflowText(
      'flowLayoutPanel.PROTECTION_REASONS.route-only.routeEdgesOnlyPreservePositions',
    );
  },
  get 'manual-route'() {
    return workflowText('flowLayoutPanel.PROTECTION_REASONS.manual-route.preserveManualEdges');
  },
  get 'fixed-container-route'() {
    return workflowText(
      'flowLayoutPanel.PROTECTION_REASONS.fixed-container-route.preserveEdgesWithinFixedAreas',
    );
  },
};

function protectionLabel(
  result: WorkflowLayoutResult<FlowDocumentSchema>,
  item: WorkflowLayoutResult['protection'][number],
) {
  const document = result.document;
  if (item.kind === 'node') {
    const node = document.nodes.find((node) => node.id === item.id);
    return String(
      node?.properties?.nodeName ?? workflowText('flowLayoutPanel.protectionLabel.nodes'),
    );
  }
  if (item.kind === 'group')
    return (
      document.groups?.find((group) => group.id === item.id)?.name ??
      workflowText('flowLayoutPanel.protectionLabel.group')
    );
  if (item.kind === 'stage')
    return String(
      document.stages?.find((stage) => stage.stageCode === item.id)?.stageName ??
        workflowText('flowLayoutPanel.protectionLabel.stageLane'),
    );
  return String(
    document.edges.find((edge) => edge.id === item.id)?.properties?.transName ??
      workflowText('flowLayoutPanel.protectionLabel.edge'),
  );
}

export function FlowLayoutPanel({
  result,
  busy,
  hasSelection,
  showCandidate,
  resetManualRoutes,
  onResetManualRoutes,
  onRun,
  onToggle,
  onApply,
  onClose,
}: {
  result?: WorkflowLayoutResult<FlowDocumentSchema> | undefined;
  busy: boolean;
  hasSelection: boolean;
  showCandidate: boolean;
  resetManualRoutes: boolean;
  onResetManualRoutes(value: boolean): void;
  onRun(operation: NonNullable<WorkflowLayoutOptions['operation']>, selection: boolean): void;
  onToggle(value: boolean): void;
  onApply(): void;
  onClose(): void;
}) {
  const locale = useCurrentLocale();
  const changed = result
    ? Object.values(result.changes).reduce((sum, ids) => sum + ids.length, 0)
    : 0;
  const applicable =
    result?.status === 'candidate' &&
    changed > 0 &&
    !result.quality.issues.some((issue) => issue.severity === 'error');
  return (
    <section
      className="flow-layout-panel nodrag nopan"
      aria-label={workflowText('flowLayoutPanel.FlowLayoutPanel.aria-label.layoutTools')}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header>
        <strong>
          {result
            ? workflowText('flowLayoutPanel.FlowLayoutPanel.layoutPreview')
            : workflowText('flowLayoutPanel.FlowLayoutPanel.arrangeLayout')}
        </strong>
        <button
          aria-label={workflowText('flowLayoutPanel.FlowLayoutPanel.aria-label.closeLayoutTools')}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      {!result && !busy ? (
        <>
          <p>
            {workflowText(
              'flowLayoutPanel.FlowLayoutPanel.manualPositionsFixedAreasAndManualEdgesAre',
            )}
          </p>
          <div className="flow-layout-panel__actions">
            {hasSelection ? (
              <button onClick={() => onRun('rearrange', true)}>
                {workflowText('flowLayoutPanel.FlowLayoutPanel.arrangeSelectedArea')}
              </button>
            ) : null}
            <button onClick={() => onRun('optimize', false)}>
              {workflowText('flowLayoutPanel.FlowLayoutPanel.arrangeLayout')}
            </button>
            <button onClick={() => onRun('route', hasSelection)}>
              {workflowText('flowLayoutPanel.FlowLayoutPanel.routeEdgesOnly')}
            </button>
            <button onClick={() => onRun('rearrange', false)}>
              {workflowText('flowLayoutPanel.FlowLayoutPanel.rearrangeTheEntireGraph')}
            </button>
          </div>
          <label>
            <input
              type="checkbox"
              checked={resetManualRoutes}
              onChange={(event) => onResetManualRoutes(event.target.checked)}
            />
            {workflowText('flowLayoutPanel.FlowLayoutPanel.recalculateManualEdges')}
          </label>
          <small>
            {workflowText(
              'flowLayoutPanel.FlowLayoutPanel.fullRearrangementStillPreservesExplicitlyFixedPositionsPreview',
            )}
          </small>
        </>
      ) : null}
      {busy ? (
        <p role="status">
          {workflowText(
            'flowLayoutPanel.FlowLayoutPanel.calculatingPreviewTheOriginalGraphRemainsUnchanged',
          )}
        </p>
      ) : null}
      {result ? (
        <>
          <div className="flow-layout-panel__switch">
            <button aria-pressed={!showCandidate} onClick={() => onToggle(false)}>
              {workflowText('flowLayoutPanel.FlowLayoutPanel.originalGraph')}
            </button>
            <button aria-pressed={showCandidate} onClick={() => onToggle(true)}>
              {workflowText('flowLayoutPanel.FlowLayoutPanel.candidateLayout')}
            </button>
          </div>
          <p role="status">
            {result.status === 'blocked'
              ? workflowText(
                  'flowLayoutPanel.FlowLayoutPanel.constraintConflictThisLayoutCannotBeApplied',
                )
              : changed === 0 || result.status === 'unchanged'
                ? workflowText(
                    'flowLayoutPanel.FlowLayoutPanel.noChangesNeededExistingLayoutRetained',
                  )
                : workflowText('flowLayoutPanel.layoutChanges', {
                    nodeCount: result.changes.nodeIds.length,
                    edgeCount: result.changes.edgeIds.length,
                  })}
            {workflowText('layout.protectedCount', { count: result.protection.length })}
          </p>
          <table>
            <thead>
              <tr>
                <th>{workflowText('flowLayoutPanel.FlowLayoutPanel.metrics')}</th>
                <th>{workflowText('flowLayoutPanel.FlowLayoutPanel.originalGraph')}</th>
                <th>{workflowText('flowLayoutPanel.FlowLayoutPanel.candidate')}</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['crossings', workflowText('flowLayoutPanel.FlowLayoutPanel.crossings')],
                  ['bends', workflowText('flowLayoutPanel.FlowLayoutPanel.bends')],
                  ['totalLength', workflowText('flowLayoutPanel.FlowLayoutPanel.edgeLength')],
                  ['area', workflowText('flowLayoutPanel.FlowLayoutPanel.area')],
                  ['localBalance', workflowText('flowLayoutPanel.FlowLayoutPanel.branchImbalance')],
                  [
                    'displacement',
                    workflowText('flowLayoutPanel.FlowLayoutPanel.movementDistance'),
                  ],
                ] as const
              ).map(([key, label]) => (
                <tr key={key}>
                  <td>{label}</td>
                  <td>
                    {key === 'localBalance'
                      ? `${(result.metrics.before[key] * 100).toFixed(1)}%`
                      : Math.round(result.metrics.before[key]).toLocaleString(locale)}
                  </td>
                  <td>
                    {key === 'localBalance'
                      ? `${(result.metrics.after[key] * 100).toFixed(1)}%`
                      : Math.round(result.metrics.after[key]).toLocaleString(locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <small>
            {workflowText(
              'flowLayoutPanel.FlowLayoutPanel.lowerBranchImbalanceIsBetterAreaIncludesText',
            )}
          </small>
          {result.quality.issues.length ? (
            <ul className="flow-layout-panel__issues">
              {result.quality.issues.slice(0, 5).map((issue, index) => (
                <li key={index}>{workflowLayoutIssueText(issue)}</li>
              ))}
            </ul>
          ) : null}
          {result.protection.length ? (
            <details>
              <summary>{workflowText('flowLayoutPanel.FlowLayoutPanel.protectedContent')}</summary>
              <ul>
                {result.protection.slice(0, 20).map((item, index) => (
                  <li key={index} title={item.id}>
                    {protectionLabel(result, item)}：
                    {PROTECTION_REASONS[item.reason] ??
                      workflowText('flowLayoutPanel.FlowLayoutPanel.unchanged')}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <small>
            {workflowText(
              'flowLayoutPanel.FlowLayoutPanel.compareTheOriginalGraphDuringPreviewEditingProperties',
            )}
          </small>
        </>
      ) : null}
      <footer>
        <button onClick={onClose}>
          {busy
            ? workflowText('flowLayoutPanel.FlowLayoutPanel.cancelCalculation')
            : workflowText('cancel')}
        </button>
        {result ? (
          <button
            className="flow-layout-panel__apply"
            disabled={!applicable || busy}
            onClick={onApply}
          >
            {workflowText('flowLayoutPanel.FlowLayoutPanel.applyLayout')}
          </button>
        ) : null}
      </footer>
    </section>
  );
}
