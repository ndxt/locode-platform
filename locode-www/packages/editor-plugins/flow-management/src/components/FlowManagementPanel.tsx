import React, { useMemo, useState } from 'react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { FilePlus2, GitBranch, RefreshCw } from 'lucide-react';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function FlowManagementPanel({ context }: { context: SidebarTabRenderContext }) {
  const pluginContext = context.environment.pluginContext;
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const feedbackAccess = useMemo(
    () => (pluginContext ? getPluginFeedbackAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const [refreshToken, setRefreshToken] = useState(0);
  const flowFiles = useMemo(
    () => storageAccess?.filesystem?.queryFileOptions?.('flow') ?? [],
    [refreshToken, storageAccess?.filesystem],
  );

  const handleOpenFlow = (fileId: string) => {
    void commandAccess?.execute('tab.open', { fileId });
  };

  const handleCreateFlow = async () => {
    const defaultName = `新流程-${new Date().getHours()}${String(new Date().getMinutes()).padStart(2, '0')}`;
    const name = await (feedbackAccess?.dialogs?.prompt?.('请输入流程名称', defaultName) ??
      Promise.resolve(window.prompt('请输入流程名称', defaultName)));
    if (!name || !name.trim()) {
      return;
    }
    try {
      const result = await commandAccess?.execute('fs.createFile', {
        name: name.trim(),
        fileType: 'flow',
      });
      if (isRecord(result) && typeof result.id === 'string') {
        await commandAccess?.execute('tab.open', { fileId: result.id });
      }
      setRefreshToken((value) => value + 1);
    } catch (error) {
      feedbackAccess?.notifications?.error?.(
        error instanceof Error && error.message ? error.message : '创建流程失败',
      );
    }
  };

  return (
    <div className="flow-management-panel">
      <div className="flow-management-panel__toolbar">
        <button type="button" title="新建流程" onClick={handleCreateFlow}>
          <FilePlus2 size={14} />
        </button>
        <button type="button" title="刷新" onClick={() => setRefreshToken((value) => value + 1)}>
          <RefreshCw size={14} />
        </button>
      </div>
      <div className="flow-management-panel__header">
        <GitBranch size={15} />
        <span>流程定义</span>
      </div>
      {flowFiles.length === 0 ? (
        <div className="flow-management-panel__empty">暂无流程文件</div>
      ) : (
        <div className="flow-management-panel__list">
          {flowFiles.map((file) => {
            const fileId = typeof file.rawValue === 'string' ? file.rawValue : '';
            return (
              <button
                key={fileId || file.path}
                type="button"
                className="flow-management-panel__item"
                onClick={() => fileId && handleOpenFlow(fileId)}
              >
                <GitBranch size={14} />
                <span>{String(file.label ?? fileId)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
