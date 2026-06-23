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
