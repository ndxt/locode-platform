import { i18n } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { FileExplorer } from '@shenbi/editor-plugin-files';
import type { FSTreeNode, FileType } from '@shenbi/editor-core';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { getPluginCommandAccess } from '@shenbi/editor-plugin-api';
import { BugPlay, LoaderCircle, Pause, Play, Square } from 'lucide-react';
import { buildTestCenterOpenViewPayload } from './constants';
import { buildCaseStats, loadTestTargetTree } from './file-tree';
import { loadTestCaseStatsIndex } from './storage';
import type { TestCenterStore } from './test-center-store';
import { useTestCenterState } from './test-center-store';
import type { TestCaseStats } from './types';
export { buildTestCenterOpenViewPayload } from './constants';

interface TestCenterPanelProps {
  context: SidebarTabRenderContext;
  store: TestCenterStore;
}

const TEST_CENTER_FILE_TYPES: readonly FileType[] = ['page', 'mobile', 'api'];
const EMPTY_CASE_STATS: TestCaseStats = {
  total: 0,
  enabled: 0,
  passed: 0,
  failed: 0,
  skipped: 0,
  notRun: 0,
};

const noopCreateFile = () => {};
const noopCreateDirectory = () => {};
const noopDeleteNode = () => {};
const noopRenameNode = () => {};

function isTestTargetFileNode(node: FSTreeNode) {
  return (
    node.type === 'file' &&
    (TEST_CENTER_FILE_TYPES as readonly string[]).includes(String(node.fileType ?? ''))
  );
}

export function resolveTestCenterNodeStats(
  node: FSTreeNode,
  statsByTarget: Record<string, TestCaseStats>,
) {
  if (!isTestTargetFileNode(node)) return undefined;
  return statsByTarget[node.id] ?? EMPTY_CASE_STATS;
}

function CaseCountMeta({
  stats,
  isRunning,
}: {
  stats: TestCaseStats;
  isRunning?: boolean | undefined;
}) {
  useCurrentLocale();
  return (
    <span
      title={i18n.t('counts.tooltip', {
        ns: 'pluginTestCenter',
        passed: stats.passed,
        failed: stats.failed,
        skipped: stats.skipped,
        notRun: stats.notRun,
        enabled: stats.enabled,
        total: stats.total,
      })}
      className={`test-center-case-count-meta${isRunning ? ' is-running' : ''}`}
    >
      {isRunning ? (
        <>
          <LoaderCircle
            size={12}
            className="test-center-case-count-meta__spinner"
            aria-hidden="true"
          />
          <span className="test-center-case-count-meta__running-text">
            {i18n.t('status.executing', { ns: 'pluginTestCenter' })}
          </span>
        </>
      ) : null}
      {stats.passed}/{stats.total}
    </span>
  );
}

function collectTargetIdsInTreeOrder(nodes: FSTreeNode[], result: string[] = []) {
  for (const node of nodes) {
    if (isTestTargetFileNode(node)) result.push(node.id);
    if (node.children?.length) collectTargetIdsInTreeOrder(node.children, result);
  }
  return result;
}

function aggregateStats(statsByTarget: Record<string, TestCaseStats>, targetIds: string[]) {
  return targetIds.reduce<TestCaseStats>(
    (acc, targetId) => {
      const stats = statsByTarget[targetId] ?? EMPTY_CASE_STATS;
      acc.total += stats.total;
      acc.enabled += stats.enabled;
      acc.passed += stats.passed;
      acc.failed += stats.failed;
      acc.skipped += stats.skipped;
      acc.notRun += stats.notRun;
      return acc;
    },
    { ...EMPTY_CASE_STATS },
  );
}

function collectRunnableTargetIdsFromSelection(
  orderedTargetIds: string[],
  selectedTargetId: string | undefined,
  statsByTarget: Record<string, TestCaseStats>,
) {
  const selectedIndex = selectedTargetId ? orderedTargetIds.indexOf(selectedTargetId) : -1;
  const candidates = selectedIndex >= 0 ? orderedTargetIds.slice(selectedIndex) : orderedTargetIds;
  return candidates.filter((targetId) => (statsByTarget[targetId]?.enabled ?? 0) > 0);
}

function areStringArraysEqual(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  return left.every((item, index) => item === right[index]);
}

export function TestCenterPanel({ context, store }: TestCenterPanelProps) {
  useCurrentLocale();
  const pluginContext = context.environment.pluginContext;
  const state = useTestCenterState(store);
  const openedGlobalTargetRef = React.useRef<string | undefined>(undefined);
  const [visibleFileOrder, setVisibleFileOrder] = React.useState<string[]>([]);

  const refresh = React.useCallback(async () => {
    if (!pluginContext) return;
    store.setLoading({ loadingTargets: true });
    try {
      const [{ tree, targets }, statsByTarget] = await Promise.all([
        loadTestTargetTree(pluginContext),
        loadTestCaseStatsIndex(pluginContext).catch(() => ({})),
      ]);
      store.setTargets(targets, tree);
      store.mergeCaseStats(statsByTarget);
    } catch {
      store.setTargets([], []);
    } finally {
      store.setLoading({ loadingTargets: false });
    }
  }, [pluginContext, store]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const stats = React.useMemo(
    () => ({
      ...state.caseStatsByTarget,
      ...buildCaseStats(Object.values(state.casesByTarget).flat(), state.resultsByCaseId),
    }),
    [state.caseStatsByTarget, state.casesByTarget, state.resultsByCaseId],
  );

  const openWorkbench = React.useCallback(
    async (targetId: string) => {
      store.selectTarget(targetId);
      if (!pluginContext) return;
      const target = store.getState().targets.find((item) => item.id === targetId);
      const commands = getPluginCommandAccess(pluginContext);
      if (!commands.canExecute()) return;
      await commands.execute(
        'workbench.openView',
        buildTestCenterOpenViewPayload(target, targetId),
      );
    },
    [pluginContext, store],
  );

  const targetIdSet = React.useMemo(
    () => new Set(state.targets.map((target) => target.id)),
    [state.targets],
  );

  const orderedTargetIds = React.useMemo(() => {
    const visibleTargetIds = visibleFileOrder.filter((targetId) => targetIdSet.has(targetId));
    if (visibleTargetIds.length > 0) return visibleTargetIds;
    const treeIds = collectTargetIdsInTreeOrder(state.targetTree);
    if (treeIds.length > 0) return treeIds;
    return state.targets.map((target) => target.id);
  }, [state.targetTree, state.targets, targetIdSet, visibleFileOrder]);

  const handleVisibleFileOrderChange = React.useCallback((fileIds: string[]) => {
    setVisibleFileOrder((current) => (areStringArraysEqual(current, fileIds) ? current : fileIds));
  }, []);

  const runnableTargetIds = React.useMemo(
    () => collectRunnableTargetIdsFromSelection(orderedTargetIds, state.selectedTargetId, stats),
    [orderedTargetIds, state.selectedTargetId, stats],
  );

  const runnableTargetEnabledCounts = React.useMemo(
    () =>
      runnableTargetIds.reduce<Record<string, number>>((acc, targetId) => {
        acc[targetId] = stats[targetId]?.enabled ?? 0;
        return acc;
      }, {}),
    [runnableTargetIds, stats],
  );

  const globalStats = React.useMemo(
    () => aggregateStats(stats, orderedTargetIds),
    [orderedTargetIds, stats],
  );

  const globalRun = state.globalRun;
  const shouldShowRunSnapshot = globalRun.status !== 'idle';
  const displayedPassed = shouldShowRunSnapshot ? globalRun.passed : globalStats.passed;
  const displayedEnabled = shouldShowRunSnapshot ? globalRun.total : globalStats.enabled;
  const globalRunTitle = shouldShowRunSnapshot
    ? i18n.t('counts.run', {
        ns: 'pluginTestCenter',
        total: globalRun.total,
        completed: globalRun.completed,
        passed: globalRun.passed,
        failed: globalRun.failed,
        skipped: globalRun.skipped,
      })
    : i18n.t('counts.overall', {
        ns: 'pluginTestCenter',
        total: globalStats.total,
        enabled: globalStats.enabled,
        passed: globalStats.passed,
        failed: globalStats.failed,
        skipped: globalStats.skipped,
        notRun: globalStats.notRun,
      });
  const currentTarget = globalRun.currentTargetId
    ? state.targets.find((item) => item.id === globalRun.currentTargetId)
    : undefined;
  const currentCase =
    globalRun.currentTargetId && globalRun.currentCaseId
      ? state.casesByTarget[globalRun.currentTargetId]?.find(
          (item) => item.caseId === globalRun.currentCaseId,
        )
      : undefined;

  const startGlobalRun = React.useCallback(() => {
    const runTotal = runnableTargetIds.reduce(
      (sum, targetId) => sum + (stats[targetId]?.enabled ?? 0),
      0,
    );
    if (runnableTargetIds.length === 0 || runTotal === 0) return;
    openedGlobalTargetRef.current = undefined;
    store.startGlobalRun({
      targetIds: runnableTargetIds,
      total: runTotal,
      targetEnabledCounts: runnableTargetEnabledCounts,
    });
  }, [runnableTargetEnabledCounts, runnableTargetIds, stats, store]);

  const handlePrimaryGlobalRun = React.useCallback(() => {
    if (globalRun.status === 'paused') {
      store.resumeGlobalRun();
      return;
    }
    startGlobalRun();
  }, [globalRun.status, startGlobalRun, store]);

  const pauseGlobalRun = React.useCallback(() => {
    store.pauseGlobalRun();
  }, [store]);

  const stopGlobalRun = React.useCallback(() => {
    store.stopGlobalRun();
  }, [store]);

  React.useEffect(() => {
    if (globalRun.status !== 'running' || !globalRun.currentTargetId) return;
    const openKey = `${globalRun.runId}:${globalRun.currentTargetId}`;
    if (openedGlobalTargetRef.current === openKey) return;
    openedGlobalTargetRef.current = openKey;
    void openWorkbench(globalRun.currentTargetId);
  }, [globalRun.currentTargetId, globalRun.runId, globalRun.status, openWorkbench]);

  const isGlobalRunRunning = globalRun.status === 'running' || globalRun.status === 'stopping';
  const isGlobalRunPaused = globalRun.status === 'paused';
  const canStartGlobalRun = runnableTargetIds.length > 0 && !state.loadingTargets;

  const toolbarExtra = (
    <div className="test-center-global-runbar" title={globalRunTitle}>
      <span className="test-center-global-runbar__stats">
        {displayedPassed}/{displayedEnabled}
      </span>
      {globalRun.status === 'running' ||
      globalRun.status === 'stopping' ||
      globalRun.status === 'paused' ||
      globalRun.status === 'stopped' ||
      globalRun.status === 'completed' ? (
        <span className="test-center-global-runbar__progress">
          {globalRun.completed}/{globalRun.total}
          {currentTarget ? ` · ${currentTarget.name}` : ''}
          {currentCase ? ` · ${currentCase.name}` : ''}
        </span>
      ) : null}
      {isGlobalRunRunning ? (
        <>
          <button
            type="button"
            className="test-center-global-runbar__icon-button"
            title={i18n.t('actions.pause', { ns: 'pluginTestCenter' })}
            aria-label={i18n.t('actions.pauseAll', { ns: 'pluginTestCenter' })}
            disabled={globalRun.status === 'stopping'}
            onClick={pauseGlobalRun}
          >
            <Pause size={14} />
          </button>
          <button
            type="button"
            className="test-center-global-runbar__icon-button is-stop"
            title={i18n.t('actions.stop', { ns: 'pluginTestCenter' })}
            aria-label={i18n.t('actions.stopAll', { ns: 'pluginTestCenter' })}
            onClick={stopGlobalRun}
          >
            <Square size={13} />
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="test-center-global-runbar__icon-button"
            title={
              isGlobalRunPaused
                ? i18n.t('actions.resume', { ns: 'pluginTestCenter' })
                : i18n.t('actions.runAll', { ns: 'pluginTestCenter' })
            }
            aria-label={
              isGlobalRunPaused
                ? i18n.t('actions.resumeAll', { ns: 'pluginTestCenter' })
                : i18n.t('actions.runAllCases', { ns: 'pluginTestCenter' })
            }
            disabled={!isGlobalRunPaused && !canStartGlobalRun}
            onClick={handlePrimaryGlobalRun}
          >
            <Play size={14} />
          </button>
          {isGlobalRunPaused ? (
            <button
              type="button"
              className="test-center-global-runbar__icon-button is-stop"
              title={i18n.t('actions.stop', { ns: 'pluginTestCenter' })}
              aria-label={i18n.t('actions.stopAll', { ns: 'pluginTestCenter' })}
              onClick={stopGlobalRun}
            >
              <Square size={13} />
            </button>
          ) : null}
        </>
      )}
    </div>
  );

  const renderNodeMeta = React.useCallback(
    (node: FSTreeNode) => {
      const targetStats = resolveTestCenterNodeStats(node, stats);
      const isRunning =
        node.id === globalRun.currentTargetId &&
        (globalRun.status === 'running' || globalRun.status === 'stopping');
      return targetStats ? <CaseCountMeta stats={targetStats} isRunning={isRunning} /> : null;
    },
    [globalRun.currentTargetId, globalRun.status, stats],
  );

  return (
    <div className="test-center-sidebar">
      <div className="test-center-sidebar__brand">
        <span className="test-center-sidebar__logo">
          <BugPlay size={19} />
        </span>
        <div>
          <strong>{i18n.t('title', { ns: 'pluginTestCenter' })}</strong>
          <small>{i18n.t('sidebar.subtitle', { ns: 'pluginTestCenter' })}</small>
        </div>
      </div>
      <div className="test-center-sidebar__tree">
        <FileExplorer
          tree={state.targetTree}
          activeFileId={state.selectedTargetId}
          readOnly
          visibleFileTypes={TEST_CENTER_FILE_TYPES}
          emptyText={
            state.loadingTargets
              ? i18n.t('loading.files', { ns: 'pluginTestCenter' })
              : i18n.t('empty.targets', { ns: 'pluginTestCenter' })
          }
          renderNodeMeta={renderNodeMeta}
          toolbarExtra={toolbarExtra}
          onVisibleFileOrderChange={handleVisibleFileOrderChange}
          fileOpenTrigger="singleClick"
          onSelectFile={(fileId) => store.selectTarget(fileId)}
          onOpenFile={(fileId) => void openWorkbench(fileId)}
          onCreateFile={noopCreateFile}
          onCreateDirectory={noopCreateDirectory}
          onDeleteNode={noopDeleteNode}
          onRenameNode={noopRenameNode}
          onRefresh={() => void refresh()}
        />
      </div>
    </div>
  );
}
