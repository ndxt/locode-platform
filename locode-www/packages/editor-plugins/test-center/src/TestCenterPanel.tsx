import React from 'react';
import { FileExplorer } from '@shenbi/editor-plugin-files';
import type { FSTreeNode, FileType } from '@shenbi/editor-core';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { getPluginCommandAccess } from '@shenbi/editor-plugin-api';
import { buildCaseStats, loadTestTargetTree } from './file-tree';
import { loadTestCaseStatsIndex } from './storage';
import type { TestCenterStore } from './test-center-store';
import { useTestCenterState } from './test-center-store';
import type { TestCaseStats, TestTargetFile } from './types';

interface TestCenterPanelProps {
  context: SidebarTabRenderContext;
  store: TestCenterStore;
}

const TEST_CENTER_FILE_TYPES: readonly FileType[] = ['page', 'mobile', 'api'];
const TEST_CENTER_WORKBENCH_VIEW_ID = 'test-center';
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

function CaseCountMeta({ stats }: { stats: TestCaseStats }) {
  return (
    <span
      title={`通过 ${stats.passed}，失败 ${stats.failed}，跳过 ${stats.skipped}，未执行 ${stats.notRun}，启用 ${stats.enabled}，总数 ${stats.total}`}
      style={{
        color: 'var(--text-secondary)',
        fontSize: 11,
        opacity: 0.72,
      }}
    >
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

export function buildTestCenterOpenViewPayload(
  target: TestTargetFile | undefined,
  targetId: string,
) {
  const params: Record<string, string> = { targetFileId: targetId };
  if (target) {
    params.targetFileType = target.fileType;
    params.targetName = target.name;
    if (target.path) params.targetPath = target.path;
  }
  return {
    viewId: TEST_CENTER_WORKBENCH_VIEW_ID,
    instanceId: targetId,
    label: target ? `${target.name} · 用例` : '测试中心',
    activate: true,
    preview: true,
    params,
  };
}

export function TestCenterPanel({ context, store }: TestCenterPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const state = useTestCenterState(store);
  const openedGlobalTargetRef = React.useRef<string | undefined>(undefined);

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

  const orderedTargetIds = React.useMemo(() => {
    const treeIds = collectTargetIdsInTreeOrder(state.targetTree);
    if (treeIds.length > 0) return treeIds;
    return state.targets.map((target) => target.id);
  }, [state.targetTree, state.targets]);

  const runnableTargetIds = React.useMemo(
    () => orderedTargetIds.filter((targetId) => (stats[targetId]?.enabled ?? 0) > 0),
    [orderedTargetIds, stats],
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
    ? `本次执行：总数 ${globalRun.total}，完成 ${globalRun.completed}，通过 ${globalRun.passed}，失败 ${globalRun.failed}，跳过 ${globalRun.skipped}`
    : `总数 ${globalStats.total}，启用 ${globalStats.enabled}，通过 ${globalStats.passed}，失败 ${globalStats.failed}，跳过 ${globalStats.skipped}，未执行 ${globalStats.notRun}`;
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
    if (runnableTargetIds.length === 0 || globalStats.enabled === 0) return;
    openedGlobalTargetRef.current = undefined;
    store.startGlobalRun({
      targetIds: runnableTargetIds,
      total: globalStats.enabled,
      targetEnabledCounts: runnableTargetEnabledCounts,
    });
  }, [globalStats.enabled, runnableTargetEnabledCounts, runnableTargetIds, store]);

  const toggleGlobalRun = React.useCallback(() => {
    if (globalRun.status === 'running') {
      store.pauseGlobalRun();
      return;
    }
    if (globalRun.status === 'paused') {
      store.resumeGlobalRun();
      return;
    }
    startGlobalRun();
  }, [globalRun.status, startGlobalRun, store]);

  React.useEffect(() => {
    if (globalRun.status !== 'running' || !globalRun.currentTargetId) return;
    const openKey = `${globalRun.runId}:${globalRun.currentTargetId}`;
    if (openedGlobalTargetRef.current === openKey) return;
    openedGlobalTargetRef.current = openKey;
    void openWorkbench(globalRun.currentTargetId);
  }, [globalRun.currentTargetId, globalRun.runId, globalRun.status, openWorkbench]);

  const globalRunLabel =
    globalRun.status === 'running' ? '暂停' : globalRun.status === 'paused' ? '继续' : '全部执行';

  const toolbarExtra = (
    <div className="test-center-global-runbar" title={globalRunTitle}>
      <span className="test-center-global-runbar__stats">
        {displayedPassed}/{displayedEnabled}
      </span>
      {globalRun.status === 'running' ||
      globalRun.status === 'paused' ||
      globalRun.status === 'completed' ? (
        <span className="test-center-global-runbar__progress">
          {globalRun.completed}/{globalRun.total}
          {currentTarget ? ` · ${currentTarget.name}` : ''}
          {currentCase ? ` · ${currentCase.name}` : ''}
        </span>
      ) : null}
      <button
        type="button"
        className="test-center-global-runbar__button"
        disabled={globalStats.enabled === 0 || state.loadingTargets}
        onClick={toggleGlobalRun}
      >
        {globalRunLabel}
      </button>
    </div>
  );

  const renderNodeMeta = React.useCallback(
    (node: FSTreeNode) => {
      const targetStats = resolveTestCenterNodeStats(node, stats);
      return targetStats ? <CaseCountMeta stats={targetStats} /> : null;
    },
    [stats],
  );

  return (
    <FileExplorer
      tree={state.targetTree}
      activeFileId={state.selectedTargetId}
      readOnly
      visibleFileTypes={TEST_CENTER_FILE_TYPES}
      emptyText={state.loadingTargets ? '正在读取 VFS 文件...' : '没有可测试的页面或接口文件'}
      renderNodeMeta={renderNodeMeta}
      toolbarExtra={toolbarExtra}
      fileOpenTrigger="singleClick"
      onSelectFile={(fileId) => store.selectTarget(fileId)}
      onOpenFile={(fileId) => void openWorkbench(fileId)}
      onCreateFile={noopCreateFile}
      onCreateDirectory={noopCreateDirectory}
      onDeleteNode={noopDeleteNode}
      onRenameNode={noopRenameNode}
      onRefresh={() => void refresh()}
    />
  );
}
