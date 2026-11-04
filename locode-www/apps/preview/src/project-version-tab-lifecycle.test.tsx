import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { TabState } from '@shenbi/editor-core';
import { AppShell } from '../../../packages/editor-ui/src/ui/AppShell';
import { createProjectVersionPlugin } from '../../../packages/editor-plugins/app-settings/src/version-plugin';
import { PROJECT_VERSION_COMMANDS as IDS } from '../../../packages/editor-plugins/app-settings/src/version-commands';

beforeEach(() => {
  const getComputedStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('preserves the real import session across a table file switch even when plugin contributions are rebuilt', async () => {
  let completeDesign!: (value: unknown) => void;
  const designResult = new Promise((resolve) => {
    completeDesign = resolve;
  });
  const session = {
    sessionId: 'active-import-session',
    state: 'WAITING_PUBLICATION',
    sessionRevision: '2',
    databaseCount: 0,
    sourceAvailable: true,
    source: { nodes: [], objects: [], counts: { objects: 0 } },
    selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
    databaseMappings: [],
    designs: [
      {
        tableName: 'PUBLISHED_ORDERS',
        targetServiceId: 'target-db',
        targetDraftId: 'target-table',
      },
    ],
    designDocuments: [],
    diagnostics: [],
    nextActions: ['verify-schema', 'abandon'],
  };
  const execute = vi.fn(async (command: string) => {
    if (command === IDS.status) return { enabled: false };
    if (command === IDS.pending) return null;
    if (command === IDS.importSessions) return [session];
    if (command === IDS.importSession) return session;
    if (command === IDS.targetOptions) return { resources: [], directories: [] };
    if (command === IDS.importDesignPlan)
      return { planId: 'design-plan', canExecute: true, designs: [], diagnostics: [] };
    if (command === IDS.importDesign) return designResult;
    throw new Error(command);
  });
  const tabs: TabState[] = [
    {
      kind: 'workbench',
      fileId: 'workbench:project-version.import',
      fileName: '导入模块',
      viewId: 'project-version.import',
      isDirty: false,
      isPreview: false,
    },
    {
      kind: 'file',
      fileId: 'table-file',
      fileName: '表结构文件',
      filePath: '/tables.db.json',
      docType: 'tableDesign',
      isDirty: false,
    },
  ];
  const props = {
    workspaceId: 'import-tab-project',
    children: null,
    tabs,
    plugins: [
      createProjectVersionPlugin(),
      defineEditorPlugin({
        id: 'table-fixture',
        name: 'Table fixture',
        contributes: {
          canvasRenderers: [
            {
              id: 'table-fixture',
              docTypes: ['tableDesign'],
              render: () => <div>表结构文件内容</div>,
            },
          ],
        },
      }),
    ],
    pluginContext: {
      backend: { applicationId: 'target-project' },
      commands: { execute },
    } as unknown as PluginContext,
    persistenceAdapter: {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    },
  };
  const { rerender } = render(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
  const sessionSelect = await screen.findByRole('combobox', { name: '继续已有导入会话' });
  await waitFor(() => expect(sessionSelect).toBeEnabled());
  fireEvent.mouseDown(sessionSelect.closest('.ant-select')!);
  fireEvent.click(await screen.findByText(/active-import-session ·/));
  await screen.findByText('PUBLISHED_ORDERS');
  const reads = execute.mock.calls.filter(([command]) => command === IDS.importSession).length;
  const lists = execute.mock.calls.filter(([command]) => command === IDS.importSessions).length;

  // The real Preview shell may rebuild plugin manifests as the ER host becomes active.
  // An unchanged view ID is still the same open tab, not a removed contribution.
  rerender(
    <AppShell
      {...props}
      plugins={[createProjectVersionPlugin(), props.plugins[1]!]}
      activeTabId="table-file"
    />,
  );
  expect(screen.getByText('表结构文件内容')).toBeVisible();
  expect(screen.getByText('PUBLISHED_ORDERS')).not.toBeVisible();
  rerender(
    <AppShell
      {...props}
      plugins={[createProjectVersionPlugin(), props.plugins[1]!]}
      activeTabId={tabs[0]!.fileId}
    />,
  );
  expect(screen.getByText('PUBLISHED_ORDERS')).toBeVisible();
  expect(
    screen.getByRole('combobox', { name: '继续已有导入会话' }).closest('.ant-select'),
  ).toHaveTextContent('active-import-session');
  expect(execute.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(
    reads,
  );
  expect(execute.mock.calls.filter(([command]) => command === IDS.importSessions)).toHaveLength(
    lists,
  );
  expect(
    execute.mock.calls.every(([command]) =>
      [IDS.status, IDS.pending, IDS.importSessions, IDS.importSession, IDS.targetOptions].includes(
        command as typeof IDS.status,
      ),
    ),
  ).toBe(true);

  const previewDesigns = screen.getByRole('button', { name: '预检数据库与表设计' });
  await waitFor(() => expect(previewDesigns).toBeEnabled());
  fireEvent.click(previewDesigns);
  await waitFor(() =>
    expect(execute).toHaveBeenCalledWith(IDS.importDesignPlan, expect.anything()),
  );
  const cancelledDialog = await screen.findByRole('dialog');
  fireEvent.click(within(cancelledDialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  fireEvent.click(previewDesigns);
  const confirmedDialog = await screen.findByRole('dialog');
  fireEvent.click(within(confirmedDialog).getByRole('button', { name: '确认生成表设计' }));
  await waitFor(() =>
    expect(execute).toHaveBeenCalledWith(IDS.importDesign, { plan: expect.anything() }),
  );
  // Project replacement closes clean file tabs before returning the operation receipt.
  rerender(
    <AppShell
      {...props}
      plugins={[createProjectVersionPlugin(), props.plugins[1]!]}
      tabs={[tabs[0]!]}
      activeTabId={tabs[0]!.fileId}
    />,
  );
  await act(async () => completeDesign({ operationId: 'design-operation', state: 'SUCCEEDED' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(await screen.findByText('design-operation')).toBeVisible();
  expect(execute.mock.calls.filter(([command]) => command === IDS.importDesign)).toHaveLength(1);
});
