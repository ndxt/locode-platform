// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { ChatTimeline } from '../packages/web-ui/src/chat/ChatTimeline.js';
import { summarizeToolResult } from '../packages/web-ui/src/chat/toolDisplay.js';
import type { PermissionRequestEvent, TimelineItem } from '../packages/web-ui/src/chat/types.js';
import {
  formatWorkspacePath,
  formatWorkspacePathText,
  formatWorkspaceToolValue,
} from '../packages/web-ui/src/chat/workspacePathDisplay.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const rootPath = '/workspace';
const documentPath = '/workspace/docs/请假审批-需求文档.md';
const relativeDocumentPath = 'docs/请假审批-需求文档.md';
const timestamp = 1_700_000_000_000;
const base = { createdAt: timestamp, updatedAt: timestamp };
let mountedRoot: Root | undefined;

beforeEach(async () => {
  await changeLanguage('zh-CN');
});

afterEach(async () => {
  if (mountedRoot) await act(async () => mountedRoot?.unmount());
  mountedRoot = undefined;
  document.body.innerHTML = '';
});

describe('workspace path display boundaries', () => {
  it.each([
    ['/workspace/docs/需求.md', '/workspace', 'docs/需求.md'],
    ['/workspace/docs/需求.md', '/workspace/', 'docs/需求.md'],
    ['/workspace', '/workspace', '.'],
    ['/workspace/', '/workspace', '.'],
    ['workspace/docs/需求.md', '/workspace', 'workspace/docs/需求.md'],
    ['docs/需求.md', '/workspace', 'docs/需求.md'],
    ['/workspace-other/docs/需求.md', '/workspace', '/workspace-other/docs/需求.md'],
    ['/other/workspace/docs/需求.md', '/workspace', '/other/workspace/docs/需求.md'],
    [
      'https://example.test/workspace/docs/需求.md',
      '/workspace',
      'https://example.test/workspace/docs/需求.md',
    ],
  ])('formats %s only within the actual root', (path, root, expected) => {
    expect(formatWorkspacePath(path, root)).toBe(expected);
  });

  it('keeps every display value unchanged when the host omits its workspace root', () => {
    const value = { file_path: documentPath, content: documentPath };
    expect(formatWorkspacePath(documentPath)).toBe(documentPath);
    expect(formatWorkspacePathText(`Create ${documentPath}`)).toBe(`Create ${documentPath}`);
    expect(formatWorkspaceToolValue(value)).toEqual(value);
  });

  it('formats standalone path tokens without changing URLs or other roots', () => {
    expect(
      formatWorkspacePathText(
        `Create ${documentPath}\nMove "${documentPath}" -> /workspace/docs/新版.md`,
        rootPath,
      ),
    ).toBe(`Create ${relativeDocumentPath}\nMove "${relativeDocumentPath}" -> docs/新版.md`);
    const external =
      'https://example.test/workspace/docs/x.md /other/workspace/docs/x.md /workspace-other/x.md workspace/docs/x.md';
    expect(formatWorkspacePathText(external, rootPath)).toBe(external);
  });

  it.each(['https://example.test/?next=/workspace/docs/x.md', 'C:/workspace/docs/x.md'])(
    'keeps a workspace-like substring inside %s unchanged',
    (external) => {
      expect(formatWorkspacePathText(external, rootPath)).toBe(external);
    },
  );

  it.each(['Read', 'Grep'])('preserves file source text in a successful %s result', (toolName) => {
    const result = 'const target = "/workspace/docs/example.md";';
    const item: Extract<TimelineItem, { type: 'tool' }> = {
      ...base,
      type: 'tool',
      id: `source-${toolName}`,
      toolUseId: `source-${toolName}`,
      toolName,
      input: { file_path: documentPath },
      status: 'succeeded',
      progress: [],
      result,
    };
    expect(summarizeToolResult(item, undefined, rootPath)).toBe(result);
    expect(item.result).toBe(result);
  });

  it('formats only path fields and preserves source text, patches, and the original object', () => {
    const structuredPatch = [
      { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`+${documentPath}`] },
    ];
    const input = {
      path: documentPath,
      filePath: documentPath,
      file_path: documentPath,
      sourcePath: documentPath,
      source_path: documentPath,
      destinationPath: '/workspace/docs/新版.md',
      destination_path: '/workspace/docs/新版.md',
      cwd: rootPath,
      outputFile: documentPath,
      content: `Keep ${documentPath}`,
      old_string: documentPath,
      new_string: documentPath,
      structuredPatch,
      query: documentPath,
      nested: [{ filePath: documentPath, content: documentPath }],
    };
    const original = structuredClone(input);
    expect(formatWorkspaceToolValue(input, rootPath)).toEqual({
      ...input,
      path: relativeDocumentPath,
      filePath: relativeDocumentPath,
      file_path: relativeDocumentPath,
      sourcePath: relativeDocumentPath,
      source_path: relativeDocumentPath,
      destinationPath: 'docs/新版.md',
      destination_path: 'docs/新版.md',
      cwd: '.',
      outputFile: relativeDocumentPath,
      nested: [{ filePath: relativeDocumentPath, content: documentPath }],
    });
    expect(input).toEqual(original);
  });
});

describe('project-relative Agent timeline paths', () => {
  it('renders the Write permission and created-file cards from the screenshot without the virtual root', async () => {
    const request = permissionRequest();
    const items: TimelineItem[] = [
      {
        ...base,
        type: 'permission',
        id: 'permission-write',
        requestId: request.requestId,
        toolUseId: 'write-1',
        toolName: 'Write',
        input: request.input,
        message: request.message,
        status: 'pending',
      },
      {
        ...base,
        type: 'file_change',
        id: 'created-file',
        toolUseId: 'write-1',
        filePath: documentPath,
        mode: 'write_create',
      },
    ];
    const original = structuredClone(items);
    const onResolvePermission = vi.fn();
    const onOpenFile = vi.fn();
    const container = await renderTimeline(items, {
      pendingPermissions: [request],
      onResolvePermission,
      onOpenFile,
    });
    expect(container.querySelector('.permission-card p')?.textContent).toBe(
      `Create ${relativeDocumentPath}`,
    );
    expect(container.querySelector('.file-card-path')?.textContent).toBe(relativeDocumentPath);
    expect(container.textContent).not.toContain(rootPath);
    await act(async () =>
      container.querySelector<HTMLButtonElement>('.permission-allow-main')!.click(),
    );
    expect(onResolvePermission).toHaveBeenCalledWith(
      'permission-write',
      { behavior: 'allow' },
      undefined,
    );
    await act(async () => container.querySelector<HTMLButtonElement>('.file-card-open')!.click());
    expect(onOpenFile).toHaveBeenCalledWith(documentPath);
    expect(items).toEqual(original);
    expect(request.input).toEqual({ file_path: documentPath, content: '# 需求文档' });
    expect(request.message).toBe(`Create ${documentPath}`);
  });

  it('renders file reads, both Move paths, and task output paths while opening the original targets', async () => {
    const destinationPath = '/workspace/docs/请假审批-修订.md';
    const items: TimelineItem[] = [
      {
        ...base,
        type: 'file_read',
        id: 'read-file',
        toolUseId: 'read-1',
        filePath: documentPath,
        startLine: 1,
        numLines: 2,
        totalLines: 4,
      },
      {
        ...base,
        type: 'file_change',
        id: 'move-file',
        toolUseId: 'move-1',
        filePath: destinationPath,
        sourcePath: documentPath,
        destinationPath,
        mode: 'move_file',
      },
      {
        ...base,
        type: 'task',
        id: 'task-result',
        taskId: 'task-1',
        status: 'completed',
        outputFile: documentPath,
      },
      {
        ...base,
        type: 'tool',
        id: 'move-tool',
        toolUseId: 'move-2',
        toolName: 'Move',
        input: { source_path: documentPath, destination_path: destinationPath },
        progress: [],
        status: 'succeeded',
      },
    ];
    const onOpenFile = vi.fn();
    const container = await renderTimeline(items, { onOpenFile });
    expect(container.textContent).toContain(relativeDocumentPath);
    expect(container.textContent).toContain(`${relativeDocumentPath} -> docs/请假审批-修订.md`);
    expect(container.textContent).not.toContain(rootPath);
    expect(container.querySelector('.file-read-path, .file-read-row')?.textContent).toContain(
      relativeDocumentPath,
    );
    await act(async () => container.querySelector<HTMLButtonElement>('.file-card-open')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('.task-card button')!.click());
    expect(onOpenFile.mock.calls).toEqual([[destinationPath], [documentPath]]);
  });

  it('formats expanded tool detail path fields while retaining source content and edit diff lines', async () => {
    const literal = 'const root = "/workspace/docs/literal.md";';
    const structuredPatch = [
      { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${literal}`, `+${literal}`] },
    ];
    const items: TimelineItem[] = [
      {
        ...base,
        type: 'tool',
        id: 'edit-tool',
        toolUseId: 'edit-1',
        toolName: 'Edit',
        input: { file_path: documentPath, old_string: literal, new_string: literal },
        progress: [{ filePath: documentPath, content: literal }],
        preview: { filePath: documentPath, content: literal },
        result: { filePath: documentPath, content: literal },
        status: 'succeeded',
      },
      {
        ...base,
        type: 'file_change',
        id: 'edited-file',
        toolUseId: 'edit-1',
        filePath: documentPath,
        mode: 'edit_applied',
        structuredPatch,
      },
    ];
    const original = structuredClone(items);
    const container = await renderTimeline(items);
    expect(container.querySelector('.tool-summary')?.textContent).toBe(relativeDocumentPath);
    const details = Array.from(container.querySelectorAll('.tool-card pre')).map((pre) =>
      JSON.parse(pre.textContent ?? ''),
    );
    expect(details).toHaveLength(4);
    expect(details[0]).toEqual({
      file_path: relativeDocumentPath,
      old_string: literal,
      new_string: literal,
    });
    expect(details.slice(1)).toEqual(
      Array.from({ length: 3 }, () => ({ filePath: relativeDocumentPath, content: literal })),
    );
    expect(container.querySelector('.diff-preview')?.textContent).toContain(
      `-${literal}\n+${literal}`,
    );
    expect(items).toEqual(original);
  });

  it('retains absolute paths in a shared timeline whose host supplies no workspace root', async () => {
    const items: TimelineItem[] = [
      {
        ...base,
        type: 'file_change',
        id: 'raw-file',
        toolUseId: 'write-raw',
        filePath: documentPath,
        mode: 'write_create',
      },
    ];
    const container = await renderTimeline(items, { workspaceRoot: undefined });
    expect(container.querySelector('.file-card-path')?.textContent).toBe(documentPath);
  });
});

function permissionRequest(): PermissionRequestEvent {
  return {
    type: 'permission_request',
    requestId: 'permission-write',
    toolUseId: 'write-1',
    toolName: 'Write',
    input: { file_path: documentPath, content: '# 需求文档' },
    message: `Create ${documentPath}`,
  };
}

async function renderTimeline(
  items: TimelineItem[],
  overrides: Partial<React.ComponentProps<typeof ChatTimeline>> = {},
): Promise<HTMLDivElement> {
  const container = document.createElement('div');
  document.body.append(container);
  mountedRoot = createRoot(container);
  await act(async () =>
    mountedRoot?.render(
      React.createElement(ChatTimeline, {
        items,
        workspaceRoot: rootPath,
        running: false,
        pendingPermissions: [],
        onResolvePermission: vi.fn(),
        onRetryLastError: vi.fn(),
        onOpenFile: vi.fn(),
        ...overrides,
      }),
    ),
  );
  return container;
}
