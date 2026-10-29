import React from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { DiagnosticProviderContribution, FileProblem } from '@shenbi/editor-plugin-api';
import type { FileTabState } from '@shenbi/editor-core';
import { useFileProblemsReader } from './useFileProblemsReader';
import { fileProblemsInputVersion } from '../diagnostics/file-problems';
import { useDiagnosticStore } from '../store/diagnosticStore';

const file: FileTabState = {
  kind: 'file',
  fileId: 'file',
  docType: 'page',
  filePath: '/file.page.json',
  fileName: 'File',
  isDirty: false,
};
const content = { body: { component: 'Input' } };
const issue: FileProblem = {
  code: 'required',
  level: 'error',
  messageKey: 'validation.reportText',
  params: { text: 'Current field issue' },
  target: { path: '/body/props/value' },
};

function options(provider?: DiagnosticProviderContribution) {
  const provide = vi.fn(() => [issue]);
  const execute = vi.fn();
  const resolvedProvider = provider ?? { id: 'document', docTypes: ['page'], provide };
  useDiagnosticStore
    .getState()
    .replaceFileDiagnostics(
      'file',
      { [resolvedProvider.id]: [issue] },
      'ui-report',
      fileProblemsInputVersion('scope', 'file', content),
    );
  return {
    scope: 'scope',
    tabs: [file],
    activeTabId: 'file',
    providers: [resolvedProvider],
    pluginContext: { commands: { execute } },
    refreshVersion: 'ui-report',
    getContent: () => content,
    provide,
    execute,
  };
}

afterEach(() => {
  cleanup();
  useDiagnosticStore.getState().clearAllDiagnostics();
  vi.useRealTimers();
});

it('uses the UI report without calling a provider, opening a tab or writing content', async () => {
  const input = options();
  const hook = renderHook(() => useFileProblemsReader(input));
  const page = await hook.result.current({ fileId: 'file' });
  expect(page).toMatchObject({
    status: 'ready',
    total: 1,
    complete: true,
    source: 'saved',
    activated: false,
    opened: false,
  });
  expect(page.issues[0]).toMatchObject({
    message: 'Current field issue',
    origin: { fileId: 'file', path: '/file.page.json' },
  });
  expect(input.provide).not.toHaveBeenCalled();
  expect(input.execute).not.toHaveBeenCalled();
});

it('remains readable after StrictMode effect cleanup and setup', async () => {
  const input = options();
  const hook = renderHook(() => useFileProblemsReader(input), {
    wrapper: ({ children }) => <React.StrictMode>{children}</React.StrictMode>,
  });
  expect(await hook.result.current({ fileId: 'file' })).toMatchObject({
    status: 'ready',
    complete: true,
  });
});

it('exposes stable content identity across report refreshes and distinguishes real body changes', async () => {
  let current = content;
  const input = { ...options(), getContent: () => current };
  const hook = renderHook(() => useFileProblemsReader(input));
  const first = await hook.result.current({ fileId: 'file' });
  expect(first.details?.contentVersion).toBe(fileProblemsInputVersion('scope', 'file', current));
  act(() => {
    useDiagnosticStore
      .getState()
      .replaceFileDiagnostics(
        'file',
        { document: [issue] },
        'refreshed-report',
        fileProblemsInputVersion('scope', 'file', current),
      );
  });
  const refreshed = await hook.result.current({ fileId: 'file' });
  expect(refreshed.details?.contentVersion).toBe(first.details?.contentVersion);
  current = { body: { component: 'Select' } };
  act(() => {
    useDiagnosticStore
      .getState()
      .replaceFileDiagnostics(
        'file',
        { document: [issue] },
        'edited-report',
        fileProblemsInputVersion('scope', 'file', current),
      );
  });
  const edited = await hook.result.current({ fileId: 'file' });
  expect(edited.issues).toEqual(refreshed.issues);
  expect(edited.details?.contentVersion).not.toBe(first.details?.contentVersion);
});

it('does not mistake an old ready report for a report of the edited input', async () => {
  vi.useFakeTimers();
  const input = options();
  const hook = renderHook(() =>
    useFileProblemsReader({ ...input, getContent: () => ({ body: [] }) }),
  );
  const pending = hook.result.current({ fileId: 'file' });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(12_001);
  });
  expect(await pending).toMatchObject({ status: 'checking', complete: false });
  expect(input.provide).not.toHaveBeenCalled();
});

it('keeps native domain freshness and pending edits when the tab dirty flag has not caught up', async () => {
  const provider: DiagnosticProviderContribution = {
    id: 'native',
    provide: vi.fn(() => []),
    readReport: () => ({
      status: 'incomplete',
      revision: 'native-1',
      issues: [
        {
          ...issue,
          origin: { fileId: 'file', unsaved: true, resourceId: 'tableDesign', tableName: 'table' },
        },
      ],
      details: { bodyStatus: 'complete', artifactStatus: 'unchecked', unsavedTableCount: 1 },
    }),
  };
  const input = options(provider);
  const hook = renderHook(() => useFileProblemsReader(input));
  const page = await hook.result.current({ fileId: 'file' });
  expect(page).toMatchObject({
    status: 'incomplete',
    complete: false,
    source: 'working',
    total: 1,
    hasMore: false,
  });
  expect(page.details).toEqual({
    contentVersion: fileProblemsInputVersion('scope', 'file', content),
    providers: [
      {
        id: 'native',
        status: 'incomplete',
        bodyStatus: 'complete',
        artifactStatus: 'unchecked',
        unsavedTableCount: 1,
      },
    ],
  });
  expect(provider.provide).not.toHaveBeenCalled();
});

it('preserves rich native reasons and related identities while resolving an external origin path', async () => {
  const provider: DiagnosticProviderContribution = {
    id: 'native',
    provide: vi.fn(() => []),
    readReport: () => ({
      status: 'ready',
      revision: 'native-1',
      issues: [
        {
          ...issue,
          details: ['Detailed native reason'],
          related: [{ kind: 'ontology-file', id: 'external', localPath: '/objects/0' }],
          origin: { fileId: 'external' },
        },
      ],
    }),
  };
  const input = options(provider);
  const listTree = vi.fn(async () => [
    {
      id: 'directory',
      name: 'models',
      type: 'directory' as const,
      path: '/models',
      children: [
        {
          id: 'external',
          name: 'External',
          type: 'file' as const,
          path: '/models/external.ontology.json',
          docType: 'ontology',
        },
      ],
    },
  ]);
  const hook = renderHook(() =>
    useFileProblemsReader({
      ...input,
      pluginContext: { ...input.pluginContext, filesystem: { listTree } as never },
    }),
  );
  const page = await hook.result.current({ fileId: 'file' });
  expect(page.issues[0]).toMatchObject({
    details: ['Detailed native reason'],
    related: [{ kind: 'ontology-file', id: 'external', localPath: '/objects/0' }],
    origin: { fileId: 'external', path: '/models/external.ontology.json' },
  });
  expect(listTree).toHaveBeenCalledOnce();
});

it('cancels waiting reads when the hook leaves its workspace', async () => {
  const input = options();
  useDiagnosticStore.getState().setFileStatus('file', 'checking');
  const hook = renderHook(() => useFileProblemsReader(input));
  const pending = hook.result.current({ fileId: 'file' });
  const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await Promise.resolve();
  hook.unmount();
  await rejected;
});
