// Isolated browser fixture for the production recovery UI. All documents stay in memory.
import { useCallback, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import type {
  FileType,
  FSNodeMetadata,
  VirtualFileSystemAdapter,
  WorkspaceSyncDetails,
  WorkspaceSyncRecoveryBackup,
} from '@shenbi/editor-core';
import { WorkspaceRecoveryPanel } from './components/WorkspaceRecoveryPanel';

const parameters = new URLSearchParams(window.location.search);
const fileType = (parameters.get('type') ?? 'api') as FileType;
const mode = parameters.get('mode') ?? 'blocked';
const name = `恢复验收-${fileType}`;
const node: FSNodeMetadata = {
  id: 'isolated-file',
  name,
  type: 'file',
  fileType,
  parentId: null,
  path: `/验收/${name}`,
  createdAt: 1,
  updatedAt: 1,
};
const backup: WorkspaceSyncRecoveryBackup = {
  id: 'isolated-backup',
  createdAt: 1,
  resolution: 'keep-local',
  files: [{ fileId: node.id, node, working: { preserved: '未保存原文' } }],
};
const details: WorkspaceSyncDetails = {
  summary: {
    mode: 'v2',
    revision: '1',
    pending: 0,
    syncing: 0,
    failed: 0,
    conflicts: 0,
    online: true,
  },
  operations: [],
  conflicts: [],
};
const doNothing = () => {};

function Fixture() {
  const [open, setOpen] = useState(true);
  const [openedFile, setOpenedFile] = useState('');
  const vfs = useMemo(
    () =>
      ({
        initialize: async () => {},
        listTree: async () => [node],
        getNode: async () => node,
        readFile: async () => ({ preserved: '原保存版本' }),
        writeFile: async () => {
          throw new Error('Fixture writes are not allowed');
        },
        createFile: async () => {
          throw new Error('Fixture writes are not allowed');
        },
        createDirectory: async () => {
          throw new Error('Fixture writes are not allowed');
        },
        deleteNode: async () => {
          throw new Error('Fixture writes are not allowed');
        },
        rename: async () => {
          throw new Error('Fixture writes are not allowed');
        },
        move: async () => {
          throw new Error('Fixture writes are not allowed');
        },
        getSyncDetails: async () => details,
        listSyncRecoveryBackups: async () => [backup],
        inspectSyncRecovery: async () => ({
          fileId: node.id,
          affectedFileIds: [node.id],
          expectedLocalRevisions: { [node.id]: 1 },
          localContent: { preserved: '原保存版本' },
          localContents: { [node.id]: { preserved: '原保存版本' } },
          localVersion: { available: true },
          remoteVersion: { available: false },
          conflicts: [],
          unknownOperationIds: [],
          restore: { allowed: false, reason: '仅提供隔离预览' },
          deletion: { allowed: false, reason: '原文件仍存在' },
        }),
        recoverWorkspace: async () => {
          if (mode === 'reload') return backup;
          throw Object.assign(
            new Error(
              `文件「${name}」的其他编辑会话仍有未保存内容。请在对应编辑窗口保存或导出后重新检查。本次尚未替换任何内容。`,
            ),
            { code: 'WORKSPACE_RECOVERY_BLOCKED', applied: false, fileIds: [node.id] },
          );
        },
        restoreSyncRecoveryBackup: async () => {
          throw Object.assign(
            new Error(
              '原模块已有该本体分组，不能另建第二份模型。原模型与备份均已保留，请打开已有本体。',
            ),
            {
              code: 'ONTOLOGY_RESTORE_SCOPE_OCCUPIED',
              applied: false,
              fileId: node.id,
              existingFileId: 'existing-model',
            },
          );
        },
      }) as unknown as VirtualFileSystemAdapter,
    [],
  );
  const getWorkingContent = useCallback(() => ({ preserved: '未保存原文' }), []);
  const getWorkingFileIds = useCallback(() => [node.id], []);
  return (
    <ConfigProvider locale={zhCN}>
      <output aria-label="已打开文件">{openedFile}</output>
      <WorkspaceRecoveryPanel
        open={open}
        projectId="isolated-recovery"
        fileId={node.id}
        vfs={vfs}
        getWorkingContent={getWorkingContent}
        getWorkingFileIds={getWorkingFileIds}
        onResolve={async () => true}
        onRetry={async () => {
          throw new Error(`文件「${name}」：远端草稿返回拒绝`);
        }}
        onClose={() => setOpen(false)}
        onChanged={doNothing}
        onReload={async () => {
          throw new Error('备份之后出现新的编辑，保留当前会话');
        }}
        onOpenFile={async (id) => {
          setOpenedFile(id);
          setOpen(false);
        }}
      />
    </ConfigProvider>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
