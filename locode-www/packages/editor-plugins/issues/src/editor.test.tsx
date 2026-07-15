// @vitest-environment jsdom
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PluginContext, WorkbenchViewRenderContext } from '@shenbi/editor-plugin-api';
import { IssueSaveRegistry } from './save-registry';
import { IssueStore } from './store';
import type { IssueDraft, IssueRecord } from './types';
import { IssueComposeView, IssueDetailView } from './views';

const vditorCapture = vi.hoisted(() => ({
  upload: undefined as
    | {
        folderPath?: string;
        maxFileSize?: number;
        allowedMimeTypes?: string[];
        resolveUrl?: (file: { fileId?: string }) => string;
      }
    | undefined,
}));

vi.mock('@shenbi/vditor-tools', () => ({
  VditorContent: (props: typeof vditorCapture & { upload?: typeof vditorCapture.upload }) => {
    vditorCapture.upload = props.upload;
    return null;
  },
  VditorPreview: () => null,
  getVditorPreviewUrl: (file: { fileId?: string }) =>
    file.fileId ? `/apis/locode/file/download/preview/${file.fileId}` : '',
}));

function bootstrapResponse(path: string) {
  if (path.endsWith('/counts')) return { openCount: 1, closedCount: 0, totalCount: 1 };
  if (path.endsWith('/capabilities')) {
    return {
      userCode: 'u1',
      canCreate: true,
      canComment: true,
      canEditAny: false,
      canAssign: false,
      canManageLabels: false,
      canChangeState: false,
    };
  }
  if (path.includes('/sys/group/')) return [];
  if (path.endsWith('/label-suggestions')) return [];
  return undefined;
}

describe('Issue editor integration', () => {
  it('restores a draft, marks the workbench tab dirty and explicitly discards it', async () => {
    const savedDraft: IssueDraft = {
      taskTitle: '恢复的草稿',
      taskContent: '草稿正文',
      taskClass: 'B',
      taskPriority: 'A',
      labels: [],
    };
    const execute = vi.fn(async () => undefined);
    const remove = vi.fn(async () => undefined);
    const setJSON = vi.fn(async () => undefined);
    const confirm = vi.fn(async () => true);
    const context: PluginContext = {
      commands: { execute },
      dialogs: { confirm },
      persistence: {
        getJSON: vi.fn(async () => savedDraft),
        setJSON,
        remove,
      },
      backend: {
        applicationId: 'app-a',
        userCode: 'u1',
        request: async (path) => bootstrapResponse(path) as never,
      },
    };
    const tab: WorkbenchViewRenderContext = {
      fileId: 'workbench:issues.compose:new',
      fileName: '新建 Issue',
      viewId: 'issues.compose',
      instanceId: 'new',
    };

    render(
      <IssueComposeView
        context={context}
        tab={tab}
        store={new IssueStore()}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );

    await screen.findByDisplayValue('恢复的草稿');
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('tab.syncState', {
        fileId: tab.fileId,
        isDirty: true,
      }),
    );
    expect(vditorCapture.upload).toMatchObject({
      folderPath: 'static/issues',
      maxFileSize: 10 * 1024 * 1024,
      allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    });
    expect(vditorCapture.upload?.resolveUrl?.({ fileId: 'file-a' })).toBe(
      '/apis/locode/file/download/preview/file-a',
    );

    fireEvent.click(screen.getByRole('button', { name: /放\s*弃/ }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith('issues.drafts', expect.any(String)));
    expect(confirm).toHaveBeenCalled();
    expect(execute).toHaveBeenCalledWith('tab.close', { fileId: tab.fileId });
  });

  it('shows a deleted resource and disables navigation actions', async () => {
    const issue: IssueRecord = {
      taskId: 'task-1',
      issueNo: 12,
      taskTitle: '资源引用',
      taskContent: '[@页面 已删除](#locode-resource/page/missing-page)',
      taskState: 'O',
      taskClass: 'T',
      taskPriority: 'C',
      taskReporter: 'u1',
    };
    const context: PluginContext = {
      commands: { execute: vi.fn(async () => undefined) },
      filesystem: {
        createFile: async () => '',
        readFile: async () => '',
        writeFile: async () => undefined,
        deleteFile: async () => undefined,
        queryFileOptions: () => [],
      },
      backend: {
        applicationId: 'app-a',
        userCode: 'u1',
        request: async (path) => {
          const bootstrap = bootstrapResponse(path);
          if (bootstrap !== undefined) return bootstrap as never;
          if (path.endsWith('/comments'))
            return { objList: [], pageDesc: { totalRows: 0 } } as never;
          if (path.endsWith('/task-1')) return issue as never;
          return [] as never;
        },
      },
    };
    const store = new IssueStore();
    await act(async () => {
      await store.loadDetail(context, issue.taskId);
    });

    render(
      <IssueDetailView
        context={context}
        tab={{
          fileId: 'workbench:issues.detail:task-1',
          fileName: 'Issue 详情',
          viewId: 'issues.detail',
          instanceId: issue.taskId,
          params: { taskId: issue.taskId },
        }}
        store={store}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );

    expect(await screen.findByText(/资源已不存在/)).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: '在编辑器打开' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect((screen.getByRole('button', { name: '运行页' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
