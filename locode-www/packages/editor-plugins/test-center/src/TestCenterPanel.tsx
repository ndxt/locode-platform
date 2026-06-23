import React from 'react';
import { FileExplorer } from '@shenbi/editor-plugin-files';
import type { FSTreeNode, FileType } from '@shenbi/editor-core';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { getPluginCommandAccess } from '@shenbi/editor-plugin-api';
import { buildCaseStats, loadTestTargetTree } from './file-tree';
import type { TestCenterStore } from './test-center-store';
import { useTestCenterState } from './test-center-store';
import type { TestTargetFile } from './types';

interface TestCenterPanelProps {
  context: SidebarTabRenderContext;
  store: TestCenterStore;
}

const TEST_CENTER_FILE_TYPES: readonly FileType[] = ['page', 'mobile', 'api'];
const TEST_CENTER_WORKBENCH_VIEW_ID = 'test-center';

const noopCreateFile = () => {};
const noopCreateDirectory = () => {};
const noopDeleteNode = () => {};
const noopRenameNode = () => {};

function CaseCountMeta({ enabled, total }: { enabled: number; total: number }) {
  return (
    <span
      title={`${enabled}/${total} 个启用用例`}
      style={{
        color: 'var(--text-secondary)',
        fontSize: 11,
        opacity: 0.72,
      }}
    >
      {enabled}/{total}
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
      const { tree, targets } = await loadTestTargetTree(pluginContext);
      store.setTargets(targets, tree);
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
    () => buildCaseStats(Object.values(state.casesByTarget).flat()),
    [state.casesByTarget],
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
      const targetStats = stats[node.id];
      return <CaseCountMeta enabled={targetStats?.enabled ?? 0} total={targetStats?.total ?? 0} />;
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
