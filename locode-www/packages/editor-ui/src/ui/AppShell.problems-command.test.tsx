import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  defineEditorPlugin,
  type FileProblemsPage,
  type PluginContext,
  type ReadFileProblemsRequest,
} from '@shenbi/editor-plugin-api';
import { EditorState, type FileTabState } from '@shenbi/editor-core';
import { createPageCanvasPlugin } from '@shenbi/editor-plugin-page-canvas';
import type { PageSchema } from '@shenbi/schema';
import { AppShell } from './AppShell';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { documentValidationProvider } from '../diagnostics/document-validation-provider';

beforeEach(() => {
  localStorage.clear();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(schema: PageSchema, additionalProblems = 0) {
  const state = new EditorState(schema);
  const replaceSchema = vi.fn((next: PageSchema) => state.setSchema(next));
  const execute = vi.fn();
  const onSchemaChange = vi.fn();
  const onDirtyChange = vi.fn();
  const provide = vi.spyOn(documentValidationProvider, 'provide');
  let context: PluginContext | undefined;
  const plugin = defineEditorPlugin({
    id: 'problem-reader-test',
    name: 'Problem reader test',
    activate: (value) => {
      context = value;
    },
    contributes: {
      diagnosticProviders: [
        {
          id: 'extra-problems',
          fileTypes: ['page'],
          provide: () =>
            Array.from({ length: additionalProblems }, (_, index) => ({
              code: `test.${index}`,
              level: index % 2 ? ('warning' as const) : ('info' as const),
              messageKey: 'validation.reportText',
              params: { text: `Problem ${index}` },
              target: { path: `/body/props/value${index}` },
            })),
        },
      ],
    },
  });
  const tab: FileTabState = {
    kind: 'file',
    fileId: 'page-file',
    filePath: '/pages/example.page.json',
    fileName: 'Example',
    fileType: 'page',
    schema,
    isDirty: false,
  };
  const pluginContext = {
    commands: { execute },
    document: {
      getSchema: () => state.getSchema(),
      replaceSchema,
      subscribe: (listener: (value: PageSchema) => void) =>
        state.subscribe((snapshot) => listener(snapshot.schema)),
    },
  };
  render(
    <AppShell
      workspaceId="problem-reader-test"
      tabs={[tab]}
      activeTabId={tab.fileId}
      plugins={[createPageCanvasPlugin(), plugin]}
      pluginContext={pluginContext}
      onCanvasDocumentSchemaChange={onSchemaChange}
      onCanvasDocumentDirtyChange={onDirtyChange}
    >
      <div>Canvas</div>
    </AppShell>,
  );
  return {
    state,
    provide,
    replaceSchema,
    execute,
    onSchemaChange,
    onDirtyChange,
    read: async (request: ReadFileProblemsRequest): Promise<FileProblemsPage> => {
      await waitFor(() => expect(context?.commands).toBeDefined());
      return context!.commands!.execute(
        'workspace.readProblems',
        request,
      ) as Promise<FileProblemsPage>;
    },
  };
}

it('routes the host command to the existing full report without rerunning checks or writing the page', async () => {
  const schema: PageSchema = { body: { id: 'root', component: 'Container' } };
  const app = setup(schema, 45);
  await waitFor(() =>
    expect(useDiagnosticStore.getState().files['page-file']?.status).toBe('ready'),
  );
  const callsBeforeRead = app.provide.mock.calls.length;
  const all = [];
  let reportVersion: string | undefined;
  let offset: number | undefined;
  do {
    const page = await app.read({ fileId: 'page-file', offset, reportVersion });
    expect(page.status).toBe('ready');
    expect(page.total).toBe(45);
    expect(page.file).toMatchObject({ id: 'page-file', path: '/pages/example.page.json' });
    expect(page.opened).toBe(false);
    expect(page.activated).toBe(false);
    all.push(...page.issues);
    reportVersion = page.reportVersion;
    offset = page.nextOffset;
    expect(page.complete).toBe(!page.hasMore);
  } while (offset !== undefined);
  expect(all.map((issue) => issue.message)).toEqual(
    Array.from({ length: 45 }, (_, index) => `Problem ${index}`),
  );
  expect(new Set(all.map((issue) => issue.level))).toEqual(new Set(['info', 'warning']));
  expect(app.provide).toHaveBeenCalledTimes(callsBeforeRead);
  expect(app.execute).not.toHaveBeenCalled();
  expect(app.replaceSchema).not.toHaveBeenCalled();
  expect(app.onSchemaChange).not.toHaveBeenCalled();
  expect(app.onDirtyChange).not.toHaveBeenCalled();
  expect(app.state.getSchema()).toBe(schema);
  expect(app.state.getIsDirty()).toBe(false);
});

it('reads the refreshed live document report and rejects continuation of the old body', async () => {
  const app = setup({ body: [] });
  await waitFor(() =>
    expect(useDiagnosticStore.getState().files['page-file']?.status).toBe('ready'),
  );
  const before = await app.read({ fileId: 'page-file' });
  expect(before.issues).toEqual([
    expect.objectContaining({ code: 'page.bodyRequired', message: expect.any(String) }),
  ]);
  const oldInput = useDiagnosticStore.getState().files['page-file'].inputVersion;

  act(() => app.state.setSchema({ body: { id: 'root', component: 'Container' } }));
  await waitFor(() => {
    expect(useDiagnosticStore.getState().files['page-file'].inputVersion).not.toBe(oldInput);
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-file')).toEqual([]);
  });
  const callsBeforeRead = app.provide.mock.calls.length;
  const after = await app.read({ fileId: 'page-file' });
  expect(after).toMatchObject({ status: 'ready', total: 0, complete: true, issues: [] });
  expect(after.reportVersion).not.toBe(before.reportVersion);
  expect(
    await app.read({ fileId: 'page-file', reportVersion: before.reportVersion }),
  ).toMatchObject({ status: 'stale', complete: false });
  expect(app.provide).toHaveBeenCalledTimes(callsBeforeRead);
  expect(app.execute).not.toHaveBeenCalled();
  expect(app.replaceSchema).not.toHaveBeenCalled();
});
