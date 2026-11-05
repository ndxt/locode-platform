import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditor, TabManager, type VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { VersionImportSkipActions } from '../../../packages/editor-plugins/app-settings/src/VersionImportSkipActions';
import { VersionImportSessionPanel } from '../../../packages/editor-plugins/app-settings/src/VersionImportSessionPanel';
import { PROJECT_VERSION_COMMANDS as IDS } from '../../../packages/editor-plugins/app-settings/src/version-commands';
import * as versionSelection from '../../../packages/editor-plugins/app-settings/src/VersionSelection';
import {
  importRoleGroups,
  toggleRoleGrantSkips,
} from '../../../packages/editor-plugins/app-settings/src/VersionImportRoles';
import {
  VersionImportBindings,
  VersionDatabaseMappings,
  importBindingChoices,
  importBindingSources,
  missingDatabaseMappings,
} from '../../../packages/editor-plugins/app-settings/src/VersionImportBindings';

const pageKey = { kind: 'page', portableKey: 'page-a' };
const dbKey = (id: string) => ({ kind: 'service', portableKey: id });
const source = {
  uploadId: 'upload-1',
  nodes: [],
  counts: { objects: 3 },
  objects: [
    {
      objectKey: pageKey,
      sourceKey: { pageId: 'page-a' },
      definitions: [{ state: 'DRAFT', locations: [{ role: 'BODY', path: '页面.json' }] }],
    },
    ...['A', 'B'].map((id) => ({
      objectKey: dbKey(id),
      sourceKey: { serviceId: id },
      serviceType: 'D',
      serviceName: `来源库${id}`,
      definitions: [],
    })),
  ],
  dependencies: [
    {
      fromObjectKey: pageKey,
      toObjectKey: dbKey('A'),
      required: true,
      dependencyType: 'RESOURCE',
      referencePath: '$.databaseId',
    },
  ],
};
const selection = { mode: 'SELECTED' as const, nodeIds: [], objectKeys: [pageKey] };
const targets = {
  generation: '3',
  projectRevision: '7',
  directories: [],
  resources: [
    { kind: 'service', key: { serviceId: 'X' }, serviceType: 'D', name: '目标库X' },
    { kind: 'service', key: { serviceId: 'mail' }, serviceType: 'M', name: '邮件服务' },
  ],
};
const baseSession = {
  sessionId: 'session-1',
  state: 'SOURCE_FROZEN',
  sessionRevision: '1',
  databaseCount: 2,
  sourceAvailable: true,
  source,
  selection,
  databaseMappings: [],
  designs: [],
  designDocuments: [],
  diagnostics: [],
  nextActions: ['abandon', 'replan'],
};
const plannedDesign = {
  tableName: 'ORDERS',
  targetServiceId: 'X',
  expectedDraftFingerprint: null,
  targetDraftId: 'new-shared-draft',
};
const plannedDocument = {
  docName: '来源数据库模型',
  docId: 'new-design',
  sourceDocId: 'source-design',
  targetNodeId: 'new-design-node',
  action: 'CREATE',
};

beforeEach(() => {
  const computed = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computed(element));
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

function host(
  initial: Record<string, unknown> = baseSession,
  listed: Record<string, unknown> = initial,
  operation: Record<string, unknown> | undefined = undefined,
) {
  let session = initial;
  const onPlan = vi.fn();
  const onOperation = vi.fn(async () => undefined);
  const beforeWrite = vi.fn(async () => true);
  const onInvalidatePlan = vi.fn();
  const invoke = vi.fn(async (command: string, payload?: unknown): Promise<unknown> => {
    if (command === IDS.importSessions) return [listed];
    if (command === IDS.importSession) return session;
    if (command === IDS.resumeTracking) return session.operation;
    if (command === IDS.targetOptions) return targets;
    if (command === 'tab.open' || command === 'workbench.openView') return undefined;
    if (command === IDS.saveImportDecisions) {
      const contentDecisions = { ...(payload as Record<string, unknown>) };
      if (contentDecisions.expectedSessionRevision !== session.sessionRevision)
        throw new Error('stale session revision');
      delete contentDecisions.sessionId;
      delete contentDecisions.expectedSessionRevision;
      session = {
        ...session,
        sessionRevision: String(Number(session.sessionRevision) + 1),
        contentDecisions,
      };
      return {
        sessionId: session.sessionId,
        sessionRevision: session.sessionRevision,
        contentDecisions,
      };
    }
    if (command === IDS.importDesignPlan)
      return {
        sessionId: 'session-1',
        planId: 'design-1',
        fingerprint: 'f',
        canExecute: true,
        expectedRevision: '7',
        expectedGeneration: '3',
        diagnostics: [],
        designs: [plannedDesign],
        designDocuments: [plannedDocument],
        tableGroups: [{ tableName: 'ORDERS', candidates: [{ sourceTableId: 'table-a' }] }],
      };
    if (command === IDS.importDesign) {
      session = {
        ...session,
        state: 'WAITING_PUBLICATION',
        designs: [plannedDesign],
        designDocuments: [plannedDocument],
      };
      return { operationId: 'design-op', state: 'SUCCEEDED' };
    }
    if (command === IDS.verifyImportSchema) {
      session = { ...session, state: 'METADATA_VERIFIED', sessionRevision: '3' };
      return session;
    }
    if (command === IDS.importPlan) {
      session = { ...session, sessionRevision: String(Number(session.sessionRevision) + 1) };
      return {
        sessionId: 'session-1',
        planId: 'import-1',
        fingerprint: 'g',
        canExecute: true,
        diagnostics: [],
        actions: [],
        ...(payload as object),
      };
    }
    if (command === IDS.abandonImportSession) {
      session = { ...session, state: 'ABANDONED', abandonmentVerified: true };
      return session;
    }
    if (command === IDS.pending) return null;
    throw new Error(command);
  });
  const rendered = render(
    <VersionImportSessionPanel
      invoke={invoke}
      onPlan={onPlan}
      onOperation={onOperation}
      beforeWrite={beforeWrite}
      operation={operation}
      onInvalidatePlan={onInvalidatePlan}
    />,
  );
  return { invoke, onPlan, onOperation, beforeWrite, onInvalidatePlan, rendered };
}
async function selectListedSession() {
  const select = await screen.findByRole('combobox', { name: '继续已有导入会话' });
  await waitFor(() => expect(select).toBeEnabled());
  fireEvent.mouseDown(select.closest('.ant-select')!);
  fireEvent.click(
    await screen.findByText(/session-1 ·/, { selector: '.ant-select-item-option-content' }),
  );
}
async function resume() {
  await selectListedSession();
  await screen.findByText('来源应用关联 2 个数据库');
}
async function mapDatabase(name: string) {
  const select = screen.getByRole('combobox', { name: `${name}目标数据库` });
  fireEvent.mouseDown(select.closest('.ant-select')!);
  await waitFor(() => expect(select).toHaveAttribute('aria-expanded', 'true'));
  const list = await waitFor(() => {
    const elements = document.querySelectorAll(
      '.ant-select-dropdown:not(.ant-select-dropdown-hidden)',
    );
    expect(elements).toHaveLength(1);
    return elements[0] as HTMLElement;
  });
  fireEvent.click(
    await within(list).findByText('目标库X (X)', { selector: '.ant-select-item-option-content' }),
  );
  await waitFor(() => expect(select.closest('.ant-select')).toHaveTextContent('目标库X'));
}

describe('durable module import', () => {
  const verifiedSession = {
    ...baseSession,
    state: 'METADATA_VERIFIED',
    databaseMappings: [
      { sourceServiceId: 'A', targetServiceId: 'X' },
      { sourceServiceId: 'B', targetServiceId: 'X' },
    ],
  };

  it('opens the prepared ER document through standard navigation and retains the import session', async () => {
    const tabs = new TabManager();
    const document = { tables: [{ id: 'prepared-table', name: 'ORDERS' }] };
    const vfs = {
      getNode: vi.fn().mockResolvedValue({
        id: plannedDocument.targetNodeId,
        name: plannedDocument.docName,
        path: '/prepared.db.json',
        type: 'file',
        docType: 'tableDesign',
      }),
      readFile: vi.fn().mockResolvedValue(document),
    } as unknown as VirtualFileSystemAdapter;
    const editor = createEditor({ tabManager: tabs, vfs, projectId: 'target-project' });
    const { invoke } = host({
      ...baseSession,
      state: 'WAITING_PUBLICATION',
      designs: [plannedDesign],
      designDocuments: [plannedDocument],
    });
    const original = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) =>
      command.startsWith('tab.') || command.startsWith('file.')
        ? editor.commands.execute(command, payload)
        : original(command, payload),
    );
    await resume();
    fireEvent.click(await screen.findByRole('button', { name: '打开表结构文件' }));
    await waitFor(() =>
      expect(tabs.getActiveTab()).toMatchObject({
        fileId: plannedDocument.targetNodeId,
        kind: 'file',
        docType: 'tableDesign',
        loadState: 'ready',
      }),
    );
    expect(editor.sessions.getSession(plannedDocument.targetNodeId)?.workingContent).toEqual(
      document,
    );
    expect(vfs.readFile).toHaveBeenCalledWith('target-project', plannedDocument.targetNodeId);
    expect(screen.getByRole('button', { name: '核验物理表和元数据' })).toBeVisible();
    expect(
      invoke.mock.calls.some(
        ([command]) => command === IDS.importDesign || command.includes('pin'),
      ),
    ).toBe(false);
    editor.destroy();
  });

  it('refreshes database candidates without discarding selections and opens the resource repair page', async () => {
    const { invoke } = host();
    await resume();
    await mapDatabase('来源库A');
    fireEvent.click(screen.getByRole('button', { name: '刷新目标资源与绑定选项' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenLastCalledWith(IDS.targetOptions, { stage: 'design' }),
    );
    expect(
      screen.getByRole('combobox', { name: '来源库A目标数据库' }).closest('.ant-select'),
    ).toHaveTextContent('目标库X');
    fireEvent.click(screen.getByRole('button', { name: '管理关联数据库' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('workbench.openView', { viewId: 'dictionary.resources' }),
    );
  });

  it('shows actionable empty database options and re-reads only the current stage', async () => {
    const { invoke } = host();
    const original = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) =>
      command === IDS.targetOptions ? { ...targets, resources: [] } : original(command, payload),
    );
    await resume();
    expect(await screen.findByText(/当前应用没有可选数据库/)).toBeVisible();
    expect(screen.getByRole('button', { name: '管理关联数据库' })).toBeEnabled();
    expect(invoke).toHaveBeenCalledWith(IDS.targetOptions, { stage: 'design' });
  });

  it('restores saved bindings and skipped grants and uses the latest session revision when saving', async () => {
    const key = { kind: 'role', portableKey: 'source-role' };
    const confirmedUpdateKeys = [{ kind: 'page', sourceKey: { pageId: 'page-a' } }];
    const { invoke, onPlan } = host({
      ...verifiedSession,
      source: {
        ...source,
        objects: [...source.objects, { objectKey: key, sourceKey: { roleCode: 'source-role' } }],
        dependencies: [],
      },
      selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
      contentDecisions: {
        resourceBindings: [{ source: key, target: { roleCode: 'existing-role' } }],
        skippedObjectKeys: [{ kind: 'role', portableKey: 'grant-1' }],
        confirmedUpdateKeys,
      },
    });
    await resume();
    fireEvent.click(screen.getByRole('button', { name: '保存映射与跳过选择' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        IDS.saveImportDecisions,
        expect.objectContaining({
          expectedSessionRevision: '1',
          resourceBindings: [{ source: key, target: { roleCode: 'existing-role' } }],
          skippedObjectKeys: [{ kind: 'role', portableKey: 'grant-1' }],
          confirmedUpdateKeys,
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '保存映射与跳过选择' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: '保存映射与跳过选择' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        IDS.saveImportDecisions,
        expect.objectContaining({ expectedSessionRevision: '2' }),
      ),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: '预览导入内容' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '预览导入内容' }));
    await waitFor(() => expect(onPlan).toHaveBeenCalled());
    expect(invoke).toHaveBeenCalledWith(
      IDS.importPlan,
      expect.objectContaining({ confirmedUpdateKeys }),
    );
    expect(onPlan.mock.calls[0]![0]).toMatchObject({ confirmedUpdateKeys });
  });

  it('reads back the revision of a blocked content plan before confirming its updates', async () => {
    const { invoke, onPlan } = host(verifiedSession);
    const normal = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) => {
      const value = await normal(command, payload);
      if (command !== IDS.importPlan) return value;
      const confirmed = (payload as { confirmedUpdateKeys: unknown[] }).confirmedUpdateKeys;
      return {
        ...(value as object),
        canExecute: confirmed.length > 0,
        diagnostics: confirmed.length
          ? []
          : [
              {
                code: 'update_confirmation_required',
                severity: 'ERROR',
                sourceKey: { kind: 'page', sourceKey: { pageId: 'page-a' } },
              },
            ],
      };
    });
    await resume();
    const preview = screen.getByRole('button', { name: '预览导入内容' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    await waitFor(() => expect(onPlan).toHaveBeenCalled());
    const plan = onPlan.mock.calls[0]![0];
    expect(plan).toMatchObject({ data: { canExecute: false }, updateKeys: [pageKey] });
    await act(async () => {
      expect(await plan.replan([pageKey], [])).toMatchObject({ canExecute: true });
    });
    await act(async () => {
      expect(await plan.replan([pageKey], [])).toMatchObject({ canExecute: true });
    });
    expect(
      invoke.mock.calls
        .filter(([command]) => command === IDS.saveImportDecisions)
        .map(([, payload]) => (payload as Record<string, unknown>).expectedSessionRevision),
    ).toEqual(['1', '3', '5']);
    expect(invoke.mock.calls.filter(([command]) => command === IDS.importPlan)).toHaveLength(3);
    expect(invoke).toHaveBeenLastCalledWith(IDS.importSession, { sessionId: 'session-1' });
    expect(invoke).toHaveBeenCalledWith(
      IDS.importPlan,
      expect.objectContaining({ expectedGeneration: '3', expectedRevision: '7' }),
    );
    expect(invoke.mock.calls.some(([command]) => command === IDS.import)).toBe(false);
  });

  it('shows publication failures with per-object reasons and retries only through the session command', async () => {
    const publication = {
      state: 'PARTIAL',
      results: [
        { kind: 'page', targetId: 'published-page', name: '已发布页面', status: 'SUCCEEDED' },
        {
          kind: 'api',
          targetId: 'bad-api',
          name: '待修正接口',
          status: 'FAILED',
          message: '目标接口缺少参数定义',
        },
      ],
    };
    const initial = { ...verifiedSession, state: 'COMPLETED', publication };
    const { invoke, beforeWrite } = host(initial);
    const original = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) =>
      command === IDS.retryImportPublication
        ? {
            ...initial,
            publication: {
              state: 'COMPLETED',
              results: publication.results.map((row) => ({ ...row, status: 'SUCCEEDED' })),
            },
          }
        : original(command, payload),
    );
    await resume();
    expect(await screen.findByText('目标接口缺少参数定义')).toBeVisible();
    expect(screen.queryByText('已发布页面')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重试未发布项（1）' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(IDS.retryImportPublication, {
        sessionId: 'session-1',
        expectedSessionRevision: '1',
      }),
    );
    expect(beforeWrite).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '重试未发布项（1）' })).not.toBeInTheDocument(),
    );
  });

  it('keeps controls busy until concurrent work settles and ignores a late older session revision', async () => {
    const setup = host(verifiedSession);
    const { invoke, rendered, ...props } = setup;
    const original = invoke.getMockImplementation()!;
    await resume();
    let releaseSave!: () => void;
    let releaseRead!: () => void;
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const readGate = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    let lateRead = true;
    invoke.mockImplementation(async (command, payload) => {
      if (command === IDS.saveImportDecisions) await saveGate;
      if (command === IDS.importSession && lateRead) {
        await readGate;
        return verifiedSession;
      }
      return original(command, payload);
    });
    fireEvent.click(screen.getByRole('button', { name: '保存映射与跳过选择' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(IDS.saveImportDecisions, expect.anything()),
    );
    rendered.rerender(
      <VersionImportSessionPanel
        {...props}
        invoke={invoke}
        operation={{ operationId: 'completed-operation', state: 'SUCCEEDED' }}
      />,
    );
    await waitFor(() =>
      expect(invoke.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(
        2,
      ),
    );
    await act(async () => {
      releaseSave();
    });
    expect(screen.getByRole('button', { name: '保存映射与跳过选择' })).toBeDisabled();
    await act(async () => {
      lateRead = false;
      releaseRead();
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '保存映射与跳过选择' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: '保存映射与跳过选择' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        IDS.saveImportDecisions,
        expect.objectContaining({ expectedSessionRevision: '2' }),
      ),
    );
  });

  it('disables database mappings while refreshed candidates are loading without losing the selected target', async () => {
    const { invoke } = host();
    await resume();
    await mapDatabase('来源库A');
    const original = invoke.getMockImplementation()!;
    let releaseTargets!: () => void;
    const pending = new Promise<void>((resolve) => {
      releaseTargets = resolve;
    });
    invoke.mockImplementation(async (command, payload) => {
      if (command === IDS.targetOptions) await pending;
      return original(command, payload);
    });
    fireEvent.click(screen.getByRole('button', { name: '刷新目标资源与绑定选项' }));
    expect(screen.getByRole('combobox', { name: '来源库A目标数据库' })).toBeDisabled();
    await act(async () => {
      releaseTargets();
    });
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: '来源库A目标数据库' })).toBeEnabled(),
    );
    expect(
      screen.getByRole('combobox', { name: '来源库A目标数据库' }).closest('.ant-select'),
    ).toHaveTextContent('目标库X');
  });

  it('retains persisted mappings when candidate loading fails and retries without reselecting targets', async () => {
    const { invoke } = host({ ...baseSession, databaseMappings: verifiedSession.databaseMappings });
    const original = invoke.getMockImplementation()!;
    let fail = true;
    invoke.mockImplementation(async (command, payload) => {
      if (command === IDS.targetOptions && fail) throw new Error('候选资源读取失败');
      return original(command, payload);
    });
    await resume();
    expect(await screen.findByText('候选资源读取失败')).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '刷新目标资源与绑定选项' })).toBeEnabled(),
    );
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '刷新目标资源与绑定选项' }));
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: '来源库A目标数据库' })).toBeEnabled(),
    );
    expect(
      screen.getByRole('combobox', { name: '来源库A目标数据库' }).closest('.ant-select'),
    ).toHaveTextContent('目标库X');
    expect(
      screen.getByRole('combobox', { name: '来源库B目标数据库' }).closest('.ant-select'),
    ).toHaveTextContent('目标库X');
  });

  it('makes verified mappings read-only and cancels an explicit edit without any server write', async () => {
    const { invoke, onInvalidatePlan } = host(verifiedSession);
    const original = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) =>
      command === IDS.targetOptions
        ? {
            ...targets,
            resources: [
              ...targets.resources,
              { kind: 'service', key: { serviceId: 'Y' }, serviceType: 'D', name: '目标库Y' },
            ],
          }
        : original(command, payload),
    );
    await resume();
    expect(screen.queryByRole('combobox', { name: '来源库A目标数据库' })).not.toBeInTheDocument();
    expect(screen.getAllByText('目标库X (X)')).toHaveLength(2);
    onInvalidatePlan.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '重新调整数据库映射' }));
    expect(onInvalidatePlan).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '预览导入内容' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '重新核验物理表和元数据' })).toBeDisabled();
    expect(screen.getByText(/正在调整数据库映射/)).toBeVisible();
    const database = screen.getByRole('combobox', { name: '来源库A目标数据库' });
    fireEvent.mouseDown(database.closest('.ant-select')!);
    fireEvent.click(
      await screen.findByText('目标库Y (Y)', { selector: '.ant-select-item-option-content' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '取消调整，保留原映射' }));
    expect(screen.queryByRole('combobox', { name: '来源库A目标数据库' })).not.toBeInTheDocument();
    expect(screen.getAllByText('目标库X (X)')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '预览导入内容' })).toBeEnabled();
    expect(
      invoke.mock.calls.some(([command]) =>
        [IDS.importDesignPlan, IDS.importDesign, IDS.importPlan, IDS.verifyImportSchema].includes(
          command as typeof IDS.importPlan,
        ),
      ),
    ).toBe(false);
  });

  it('does not apply an edited mapping until confirmation and requires verification after preparing its tables', async () => {
    const { invoke } = host(verifiedSession);
    await resume();
    fireEvent.click(screen.getByRole('button', { name: '重新调整数据库映射' }));
    const preview = screen.getByRole('button', { name: '预检数据库与表设计' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(IDS.importDesignPlan, expect.anything()),
    );
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText('数据库及表设计预检')).toBeVisible());
    expect(invoke.mock.calls.filter(([command]) => command === IDS.importDesign)).toHaveLength(0);
    expect(
      invoke.mock.calls.filter(([command]) => command === IDS.verifyImportSchema),
    ).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '确认生成表设计' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith(IDS.importDesign, expect.anything()));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '预览导入内容' })).not.toBeInTheDocument(),
    );
    expect(
      invoke.mock.calls.filter(([command]) => command === IDS.verifyImportSchema),
    ).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '核验物理表和元数据' }));
    await screen.findByRole('button', { name: '预览导入内容' });
    expect(screen.queryByRole('combobox', { name: '来源库A目标数据库' })).not.toBeInTheDocument();
    expect(
      invoke.mock.calls.filter(([command]) => command === IDS.verifyImportSchema),
    ).toHaveLength(1);
  });
  const grants = Array.from({ length: 41 }, (_, index) => ({
    objectKey: { kind: 'role', portableKey: `grant-${index}` },
    sourceKey: { roleCode: 'source-role', optApiId: `menu-${index}` },
    definitions: [],
  }));
  const roleSource = {
    ...source,
    objects: [...source.objects, ...grants],
    dependencies: [
      ...source.dependencies,
      ...grants.map((grant) => ({
        fromObjectKey: grant.objectKey,
        toObjectKey: { kind: 'role', portableKey: 'source-role' },
        required: true,
        referencePath: '$.roleCode',
      })),
    ],
  };
  const roleSession = {
    ...baseSession,
    state: 'METADATA_VERIFIED',
    source: roleSource,
    selection: versionSelection.ALL_VERSION_CONTENT,
  };

  it('finds a missing role used only by a workflow and skips only the selected role grants', () => {
    const flow = { kind: 'flow', portableKey: 'f1' };
    const data = {
      ...roleSource,
      objects: [
        ...roleSource.objects,
        { objectKey: flow, sourceKey: { flowCode: 'f1' } },
        {
          objectKey: { kind: 'role', portableKey: 'source-role' },
          sourceKey: { roleCode: 'source-role' },
        },
      ],
      dependencies: [
        ...roleSource.dependencies,
        {
          fromObjectKey: flow,
          toObjectKey: { kind: 'role', portableKey: 'workflow-only-role' },
          required: true,
          referencePath: '$.flowJsonDesc.nodeList[0].roleCode',
        },
      ],
    };
    const groups = importRoleGroups(data, versionSelection.ALL_VERSION_CONTENT);
    expect(groups.map((group) => group.roleCode)).toEqual(['source-role', 'workflow-only-role']);
    const selected = toggleRoleGrantSkips(groups[0]!, [pageKey], true);
    expect(selected).toHaveLength(42);
    expect(selected).not.toContainEqual({ kind: 'role', portableKey: 'source-role' });
    expect(selected).not.toContainEqual(flow);
    expect(toggleRoleGrantSkips(groups[0]!, selected, false)).toEqual([pageKey]);
  });

  it('creates a named project role once, then previews with the fresh identity and context', async () => {
    const { invoke, beforeWrite } = host(roleSession);
    const original = invoke.getMockImplementation()!;
    let created = false;
    let finish!: (value: unknown) => void;
    invoke.mockImplementation(async (command, payload) => {
      if (command === 'permission.role.create') {
        await new Promise((resolve) => {
          finish = resolve;
        });
        created = true;
        return { id: 'target-role', code: 'target-role', name: '审批角色' };
      }
      if (command === IDS.targetOptions && created)
        return {
          ...targets,
          projectRevision: '8',
          generation: '4',
          resources: [
            ...targets.resources,
            { kind: 'role', key: { roleCode: 'target-role' }, name: '审批角色' },
          ],
        };
      return original(command, payload);
    });
    await resume();
    fireEvent.click(await screen.findByRole('button', { name: '新建目标角色' }));
    const dialog = screen.getByRole('dialog');
    const create = within(dialog).getByRole('button', { name: '创建并绑定' });
    expect(create).toBeDisabled();
    fireEvent.change(within(dialog).getByRole('textbox', { name: '角色名称（必填）' }), {
      target: { value: '审批角色' },
    });
    fireEvent.click(create);
    await waitFor(() => expect(create).toBeDisabled());
    fireEvent.click(create);
    expect(
      invoke.mock.calls.filter(([command]) => command === 'permission.role.create'),
    ).toHaveLength(1);
    expect(beforeWrite).toHaveBeenCalledTimes(1);
    finish(undefined);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '预览导入内容' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        IDS.importPlan,
        expect.objectContaining({
          expectedRevision: '8',
          expectedGeneration: '4',
          resourceBindings: [
            {
              source: { kind: 'role', portableKey: 'source-role' },
              target: { roleCode: 'target-role' },
            },
          ],
        }),
      ),
    );
  });

  it('prefills the actual source role name and still requires a nonempty name after editing', async () => {
    host({
      ...roleSession,
      source: {
        ...roleSource,
        objects: [
          {
            objectKey: { kind: 'role', portableKey: 'named-role' },
            sourceKey: { roleCode: 'named-role' },
            roleName: '项目审核员',
          },
          ...roleSource.objects,
        ],
      },
    });
    await resume();
    fireEvent.click(await screen.findByRole('button', { name: /按默认规则处理的角色（1 组/ }));
    const row = screen.getByText('named-role', { selector: 'strong' }).closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: '新建目标角色' }));
    const dialog = screen.getByRole('dialog');
    const name = within(dialog).getByRole('textbox', { name: '角色名称（必填）' });
    expect(name).toHaveValue('项目审核员');
    expect(within(dialog).getByRole('button', { name: '创建并绑定' })).toBeEnabled();
    fireEvent.change(name, { target: { value: '  ' } });
    expect(within(dialog).getByRole('button', { name: '创建并绑定' })).toBeDisabled();
  });

  it('skips all 41 grants in a source role in one action without skipping pages or role definitions', async () => {
    const { invoke } = host(roleSession);
    await resume();
    fireEvent.click(
      await screen.findByRole('checkbox', { name: '跳过角色 source-role 的 41 条授权' }),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: '预览导入内容' })).toBeEnabled());
    expect(invoke).toHaveBeenCalledWith(
      IDS.saveImportDecisions,
      expect.objectContaining({ skippedObjectKeys: grants.map((grant) => grant.objectKey) }),
    );
    fireEvent.click(screen.getByRole('button', { name: '预览导入内容' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        IDS.importPlan,
        expect.objectContaining({ skippedObjectKeys: grants.map((grant) => grant.objectKey) }),
      ),
    );
  });

  it('shows the missing source role first and leaves normal roles collapsed until requested', async () => {
    host({
      ...roleSession,
      source: {
        ...roleSource,
        objects: [
          {
            objectKey: { kind: 'role', portableKey: 'normal-role' },
            sourceKey: { roleCode: 'normal-role' },
          },
          ...roleSource.objects,
        ],
      },
    });
    await resume();
    expect(
      await screen.findByRole('combobox', { name: '为 source-role 选择目标角色' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('combobox', { name: '为 normal-role 选择目标角色' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /按默认规则处理的角色（1 组/ }));
    expect(screen.getByRole('combobox', { name: '为 normal-role 选择目标角色' })).toBeVisible();
  });

  it('shows the persisted retention categories in a completed import report', async () => {
    host({
      ...baseSession,
      state: 'COMPLETED',
      importReport: {
        diagnostics: [],
        retention: {
          counts: { TARGET_CONFIG: 0, EXISTING_RESOURCE: 0, SOURCE_CONTEXT: 1 },
          objects: [
            {
              category: 'SOURCE_CONTEXT',
              reason: 'SOURCE_CONTEXT',
              sourceKey: { kind: 'page', key: { pageId: 'source-only-page' } },
              name: '报告中的来源上下文',
            },
          ],
        },
      },
    });
    await resume();
    expect(screen.queryByText(/报告中的来源上下文/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /来源上下文：1 项/ }));
    expect(screen.getByText(/报告中的来源上下文/)).toBeVisible();
  });

  it('preserves completed receipts when their frozen source is missing', async () => {
    const { invoke } = host({
      ...baseSession,
      state: 'COMPLETED',
      sourceAvailable: false,
      source: null,
      databaseCount: null,
      nextActions: ['create-session'],
      diagnostics: [
        { severity: 'ERROR', message: '原冻结包缺失', resolutionActions: ['create-session'] },
      ],
    });
    const select = await screen.findByRole('combobox', { name: '继续已有导入会话' });
    await waitFor(() => expect(select).toBeEnabled());
    fireEvent.mouseDown(select.closest('.ant-select')!);
    fireEvent.click(await screen.findByText(/session-1 ·/));
    expect(
      await screen.findByText(
        '模块内容已导入。页面、接口先写草稿，流程先写版本 0；本体版本 0 写草稿，正版本同时同步根草稿、正式内容及依赖。',
      ),
    ).toBeVisible();
    expect(screen.getByText('原冻结包缺失')).toBeVisible();
    expect(screen.queryByText('来源应用关联 0 个数据库')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '预览导入内容' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导入项目 ZIP 包' })).toBeEnabled();
    expect(invoke.mock.calls.some(([command]) => command === IDS.targetOptions)).toBe(false);
  });

  it('requires original-operation review for a missing source with an unresolved write', async () => {
    const { invoke, onOperation } = host({
      ...baseSession,
      state: 'WAITING_PUBLICATION',
      sourceAvailable: false,
      source: null,
      nextActions: ['query-operation'],
      operation: { operationId: 'original-op', state: 'NEEDS_REVIEW' },
    });
    await resume();
    expect(screen.queryByRole('button', { name: '核验物理表和元数据' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '放弃此导入会话' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '核对原阶段操作' }));
    await waitFor(() =>
      expect(onOperation).toHaveBeenCalledWith({
        operationId: 'original-op',
        state: 'NEEDS_REVIEW',
      }),
    );
    expect(
      invoke.mock.calls.some(([command]) =>
        [IDS.importDesign, IDS.import, IDS.verifyImportSchema, IDS.abandonImportSession].includes(
          command as typeof IDS.import,
        ),
      ),
    ).toBe(false);
  });

  it('shows the freshly read selected session state when the session list is stale', async () => {
    const { invoke } = host(
      { ...baseSession, state: 'COMPLETED' },
      { ...baseSession, state: 'WAITING_PUBLICATION' },
    );
    await resume();
    const select = screen.getByRole('combobox', { name: '继续已有导入会话' });
    expect(select.closest('.ant-select')).toHaveTextContent('session-1 · 导入完成');
    expect(select.closest('.ant-select')).not.toHaveTextContent('等待结构发布');
    expect(invoke.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(1);
    await selectListedSession();
    await waitFor(() =>
      expect(invoke.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(
        2,
      ),
    );
  });

  it('recovers from an unavailable session list and a failed detail read using the history selector', async () => {
    const list = vi
      .fn()
      .mockRejectedValueOnce(new Error('历史列表暂不可用'))
      .mockResolvedValue([baseSession]);
    const detail = vi
      .fn()
      .mockRejectedValueOnce(new Error('会话暂不可用'))
      .mockResolvedValue(baseSession);
    const invoke = vi.fn(async (command: string) => {
      if (command === IDS.importSessions) return list();
      if (command === IDS.importSession) return detail();
      if (command === IDS.targetOptions) return targets;
      if (command === IDS.pending) return null;
      throw new Error(command);
    });
    render(
      <VersionImportSessionPanel
        invoke={invoke}
        onPlan={vi.fn()}
        onOperation={vi.fn()}
        beforeWrite={vi.fn()}
        operation={undefined}
      />,
    );
    expect(await screen.findByText('历史列表暂不可用')).toBeVisible();
    expect(screen.getByRole('button', { name: '导入项目 ZIP 包' })).toBeEnabled();
    await selectListedSession();
    expect(await screen.findByText('会话暂不可用')).toBeVisible();
    await resume();
    expect(detail).toHaveBeenCalledTimes(2);
    expect(list.mock.calls.length).toBeGreaterThan(1);
  });

  it('identifies the database, table, verification layer and exact column values for schema drift', async () => {
    host({
      ...baseSession,
      state: 'WAITING_PUBLICATION',
      diagnostics: [
        {
          severity: 'ERROR',
          code: 'import.session.metadata_stale',
          tableName: 'ORDERS',
          targetServiceId: 'X',
          layer: 'physical',
          differences: [
            { columnName: 'AMOUNT', field: 'scale', expected: 2, actual: 3 },
            { field: 'tableType', expected: 'T', actual: 'V' },
          ],
        },
      ],
    });
    await resume();
    expect(screen.getByText('X · ORDERS')).toBeVisible();
    expect(screen.getByText('物理结构 · AMOUNT.scale：预期 2；实际 3')).toBeVisible();
    expect(screen.getByText('物理结构 · tableType：预期 "T"；实际 "V"')).toBeVisible();
    expect(screen.queryByRole('button', { name: '预览导入内容' })).not.toBeInTheDocument();
  });

  it('retains partial verification after grouping routine scope notices as information', async () => {
    const unverified = ['check constraints, triggers and runtime behavior'];
    host({
      ...baseSession,
      state: 'METADATA_VERIFIED',
      verificationStatus: 'PARTIALLY_VERIFIED',
      designs: [plannedDesign],
      designDocuments: [plannedDocument],
      verification: [
        {
          targetDraftId: plannedDesign.targetDraftId,
          verificationStatus: 'PARTIALLY_VERIFIED',
          unverified,
        },
      ],
      diagnostics: [{ severity: 'WARN', tableName: 'ORDERS', targetServiceId: 'X', unverified }],
    });
    await resume();
    expect(screen.getAllByText('部分核验，仍有未核实项')).toHaveLength(1);
    expect(screen.getByText('检查约束与触发器：1 张表未核验')).toBeVisible();
    expect(screen.getByText('业务运行行为：1 张表未核验')).toBeVisible();
    expect(
      screen.getByText('表设计 1 项，已核验 1 项，设计文件 1 项。未核实范围见核验状态与说明。'),
    ).toBeVisible();
    expect(screen.queryByRole('row', { name: /^ORDERS / })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'ER文件预览' })).not.toBeInTheDocument();
    expect(screen.queryByText('已核验')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '预览导入内容' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /表设计与元数据明细（1）/ }));
    expect(screen.getByRole('row', { name: /^ORDERS / })).toBeVisible();
    expect(screen.getByRole('region', { name: 'ER文件预览' })).toBeVisible();
    expect(screen.getAllByText('部分核验，仍有未核实项')).toHaveLength(2);
  });

  it('keeps optional manual bindings closed while allowing the default ID-rule preview', async () => {
    const { invoke, onPlan } = host({ ...baseSession, state: 'METADATA_VERIFIED' });
    await resume();
    expect(
      screen.getByText('默认按 ID 映射规则预检；出现冲突或需要指定目标时，再展开手动调整。'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: '刷新目标资源与绑定选项' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '预览导入内容' }));
    await waitFor(() => expect(onPlan).toHaveBeenCalled());
    expect(invoke).toHaveBeenCalledWith(
      IDS.importPlan,
      expect.objectContaining({ moduleBindings: [], resourceBindings: [] }),
    );
    fireEvent.click(screen.getByRole('button', { name: /手动调整目标绑定（可选）/ }));
    expect(screen.getByRole('button', { name: '刷新目标资源与绑定选项' })).toBeEnabled();
  });

  it('collapses completed schema evidence but preserves its summary and receipt', async () => {
    host({
      ...baseSession,
      state: 'COMPLETED',
      designs: [plannedDesign],
      verification: [{ ...plannedDesign, verificationStatus: 'VERIFIED' }],
    });
    await resume();
    expect(
      screen.getByText('表设计 1 项，已核验 1 项，设计文件 0 项。未核实范围见核验状态与说明。'),
    ).toBeVisible();
    expect(screen.queryByRole('row', { name: /^ORDERS / })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        '模块内容已导入。页面、接口先写草稿，流程先写版本 0；本体版本 0 写草稿，正版本同时同步根草稿、正式内容及依赖。',
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /表设计与元数据明细（1）/ }));
    expect(screen.getByRole('row', { name: /^ORDERS / })).toBeVisible();
  });

  it('keeps unresolved schema differences visible even in the metadata-verified stage', async () => {
    host({
      ...baseSession,
      state: 'METADATA_VERIFIED',
      designs: [plannedDesign],
      diagnostics: [
        {
          severity: 'ERROR',
          message: '物理结构仍需处理',
          tableName: 'ORDERS',
          targetServiceId: 'X',
          layer: 'physical',
          differences: [{ columnName: 'AMOUNT', field: 'scale', expected: 2, actual: 3 }],
        },
      ],
    });
    await resume();
    expect(screen.queryByRole('button', { name: /表设计与元数据明细/ })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /^ORDERS / })).toBeVisible();
    expect(screen.getByText('物理结构仍需处理')).toBeVisible();
    expect(screen.getByText('物理结构 · AMOUNT.scale：预期 2；实际 3')).toBeVisible();
  });

  it('requires every source database even for a partial selection and permits many sources to one target', async () => {
    const { invoke, onOperation } = host();
    await resume();
    expect(screen.getByText('来源库B')).toBeInTheDocument();
    const preview = screen.getByRole('button', { name: '预检数据库与表设计' });
    expect(preview).toBeDisabled();
    await mapDatabase('来源库A');
    expect(preview).toBeDisabled();
    await mapDatabase('来源库B');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '预检数据库与表设计' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: '预检数据库与表设计' }));
    await screen.findByRole('button', { name: '确认生成表设计' });
    expect(within(screen.getByRole('dialog')).queryByRole('table')).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /查看自动处理明细/ }),
    );
    await waitFor(() =>
      expect(within(screen.getByRole('dialog')).getByText('来源数据库模型')).toBeVisible(),
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('table')).toHaveLength(2);
    expect(within(dialog).getByRole('row', { name: /ORDERS/ })).toHaveTextContent('新建表草稿');
    expect(within(dialog).getByRole('region', { name: 'ER文件预览' })).toHaveTextContent(
      '新建文件',
    );
    expect(invoke).toHaveBeenCalledWith(IDS.importDesignPlan, {
      sessionId: 'session-1',
      databaseMappings: [
        { sourceServiceId: 'A', targetServiceId: 'X' },
        { sourceServiceId: 'B', targetServiceId: 'X' },
      ],
      tableChoices: [],
      skippedObjectKeys: [],
      expectedSessionRevision: '1',
      expectedRevision: '7',
      expectedGeneration: '3',
    });
    fireEvent.click(screen.getByRole('button', { name: '确认生成表设计' }));
    await waitFor(() =>
      expect(onOperation).toHaveBeenCalledWith({ operationId: 'design-op', state: 'SUCCEEDED' }),
    );
    await screen.findByRole('button', { name: '核验物理表和元数据' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const generated = screen.getByRole('row', { name: /来源数据库模型/ });
    expect(within(generated).getByText('来源数据库模型')).toBeVisible();
    expect(within(generated).getByText('new-design')).not.toBeVisible();
    fireEvent.click(within(generated).getByText('查看标识'));
    expect(within(generated).getByText('new-design')).toBeVisible();
    expect(invoke.mock.calls.filter(([command]) => command === IDS.importDesign)).toHaveLength(1);
    expect(invoke.mock.calls.some(([command]) => command === IDS.import)).toBe(false);
  }, 15_000);

  it('previews table drafts and independent ER files using their native plan fields', async () => {
    const { invoke } = host();
    const normal = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) => {
      const result = await normal(command, payload);
      if (command !== IDS.importDesignPlan) return result;
      return {
        ...(result as Record<string, unknown>),
        designs: [
          plannedDesign,
          {
            ...plannedDesign,
            tableName: 'ORDER_ITEMS',
            targetDraftId: 'existing-draft',
            expectedDraftFingerprint: 'saved-draft-fingerprint',
          },
        ],
        designDocuments: [
          plannedDocument,
          {
            ...plannedDocument,
            docId: 'existing-design',
            docName: '另一个ER模型',
            action: 'UPDATE',
          },
        ],
        diagnostics: [
          {
            severity: 'WARN',
            message: '部分结构仍需独立核对',
            resolutionActions: ['continue'],
          },
        ],
      };
    });
    await resume();
    await mapDatabase('来源库A');
    await mapDatabase('来源库B');
    fireEvent.click(screen.getByRole('button', { name: '预检数据库与表设计' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        within(dialog).getByText('表草稿 2 项（新增 1、覆盖 1），设计文件 2 项'),
      ).toBeVisible(),
    );
    expect(within(dialog).queryByRole('table')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /查看自动处理明细/ }));
    expect(within(dialog).getAllByRole('table')).toHaveLength(2);
    expect(within(dialog).queryByRole('combobox', { name: /的来源结构/ })).toBeNull();
    const tableRow = within(dialog).getByRole('row', { name: /^ORDERS / });
    expect(tableRow).toHaveTextContent('new-shared-draft');
    expect(tableRow).toHaveTextContent('新建表草稿');
    expect(tableRow).not.toHaveTextContent('来源数据库模型');
    expect(within(dialog).getByRole('row', { name: /ORDER_ITEMS/ })).toHaveTextContent(
      '按来源覆盖已有草稿',
    );
    const files = within(dialog).getByRole('region', { name: 'ER文件预览' });
    expect(within(files).getByRole('row', { name: /来源数据库模型/ })).toHaveTextContent(
      '新建文件',
    );
    expect(within(files).getByRole('row', { name: /另一个ER模型/ })).toHaveTextContent(
      '替换文件内容',
    );
    expect(within(dialog).getByText('继续导入')).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('importSession.actions.continue');
    expect(invoke.mock.calls.some(([command]) => command === IDS.importDesign)).toBe(false);
  }, 15_000);

  it('resumes a waiting session without replaying its designs and previews dependents only after verification', async () => {
    const { invoke, onPlan } = host({ ...baseSession, state: 'WAITING_PUBLICATION' });
    await resume();
    expect(screen.queryByRole('button', { name: '预览导入内容' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '核验物理表和元数据' }));
    const preview = await screen.findByRole('button', { name: '预览导入内容' });
    fireEvent.click(preview);
    await waitFor(() => expect(onPlan).toHaveBeenCalled());
    expect(invoke).toHaveBeenCalledWith(IDS.importPlan, {
      sessionId: 'session-1',
      moduleBindings: [],
      resourceBindings: [],
      confirmedUpdateKeys: [],
      skippedObjectKeys: [],
      expectedRevision: '7',
      expectedGeneration: '3',
    });
    expect(
      invoke.mock.calls.some(([command]) =>
        [IDS.importDesign, IDS.import].includes(command as typeof IDS.import),
      ),
    ).toBe(false);
  }, 15_000);

  it('keeps the next step and verification failures before the prepared table details', async () => {
    const { invoke, onPlan } = host({
      ...baseSession,
      state: 'WAITING_PUBLICATION',
      designs: [plannedDesign],
    });
    await resume();
    expect(screen.getAllByText(/等待表结构发布/).length).toBeGreaterThan(0);
    const original = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) => {
      if (command === IDS.verifyImportSchema)
        return {
          ...baseSession,
          state: 'WAITING_PUBLICATION',
          designs: [plannedDesign],
          diagnostics: [
            {
              severity: 'ERROR',
              message: 'ORDERS 草稿已变化',
              tableName: 'ORDERS',
              targetServiceId: 'X',
            },
          ],
        };
      return original(command, payload);
    });
    fireEvent.click(screen.getByRole('button', { name: '核验物理表和元数据' }));
    const next = await screen.findByRole('region', { name: '下一步操作' });
    await within(next).findByText('表结构核验未通过，还有 1 项问题需要处理。');
    const problems = screen.getByRole('region', { name: '结构核验说明' });
    expect(problems).toHaveTextContent('ORDERS 草稿已变化');
    const table = screen.getByRole('row', { name: /ORDERS.*查看标识/ });
    expect(next.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(problems.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: '预览导入内容' })).not.toBeInTheDocument();
    expect(onPlan).not.toHaveBeenCalled();
  });

  it('shows verification progress on its own button and offers the next step after success', async () => {
    const { invoke } = host({ ...baseSession, state: 'WAITING_PUBLICATION' });
    await resume();
    let finishVerification!: (value: unknown) => void;
    const original = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) => {
      if (command === IDS.verifyImportSchema)
        return new Promise((resolve) => {
          finishVerification = resolve;
        });
      return original(command, payload);
    });
    const verify = screen.getByRole('button', { name: '核验物理表和元数据' });
    fireEvent.click(verify);
    await waitFor(() => expect(verify).toHaveClass('ant-btn-loading'));
    expect(screen.getByRole('button', { name: '预检数据库与表设计' })).not.toHaveClass(
      'ant-btn-loading',
    );
    expect(screen.getByRole('button', { name: '预检数据库与表设计' })).toBeDisabled();
    finishVerification({ ...baseSession, state: 'METADATA_VERIFIED' });
    const preview = await screen.findByRole('button', { name: '预览导入内容' });
    expect(screen.getByRole('region', { name: '下一步操作' })).toContainElement(preview);
    expect(screen.getByText(/表结构核验已通过。下一步点击/)).toBeInTheDocument();
    expect(invoke.mock.calls.some(([command]) => command === IDS.importPlan)).toBe(false);
  });

  it('can reverify expired metadata evidence before explicitly requesting a new import preview', async () => {
    const { invoke, onPlan } = host({ ...baseSession, state: 'METADATA_VERIFIED' });
    await resume();
    const original = invoke.getMockImplementation()!;
    let finishVerification!: () => Promise<void>;
    let expired = true;
    invoke.mockImplementation(async (command, payload) => {
      if (command === IDS.importPlan && expired) throw new Error('metadata_changed');
      if (command === IDS.verifyImportSchema)
        return new Promise((resolve) => {
          finishVerification = async () => resolve(await original(command, payload));
        });
      return original(command, payload);
    });
    fireEvent.click(screen.getByRole('button', { name: '预览导入内容' }));
    await screen.findByText('metadata_changed');
    const next = screen.getByRole('region', { name: '下一步操作' });
    const verify = within(next).getByRole('button', { name: '重新核验物理表和元数据' });
    await waitFor(() => expect(verify).toBeEnabled());
    fireEvent.click(verify);
    await waitFor(() => expect(verify).toHaveClass('ant-btn-loading'));
    expect(within(next).getByRole('button', { name: '预览导入内容' })).toBeDisabled();
    expect(within(next).getByRole('button', { name: '预览导入内容' })).not.toHaveClass(
      'ant-btn-loading',
    );
    expect(invoke).toHaveBeenCalledWith(IDS.verifyImportSchema, {
      sessionId: 'session-1',
      idempotencyKey: expect.any(String),
    });
    expired = false;
    await act(finishVerification);
    await waitFor(() => expect(verify).toBeEnabled());
    expect(screen.queryByText('metadata_changed')).not.toBeInTheDocument();
    expect(onPlan).not.toHaveBeenCalled();
    expect(invoke.mock.calls.filter(([command]) => command === IDS.importPlan)).toHaveLength(1);
    expect(
      invoke.mock.calls.some(([command]) =>
        [IDS.importDesignPlan, IDS.importDesign, IDS.import].includes(command as typeof IDS.import),
      ),
    ).toBe(false);
    fireEvent.click(within(next).getByRole('button', { name: '预览导入内容' }));
    await waitFor(() => expect(onPlan).toHaveBeenCalledTimes(1));
  });

  it('offers a confirmed exit from publication waiting without deleting designs or publishing DDL', async () => {
    const { invoke } = host({ ...baseSession, state: 'WAITING_PUBLICATION' });
    await resume();
    fireEvent.click(screen.getByRole('button', { name: '放弃此导入会话' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/物理表和元数据会保留/)).toBeInTheDocument();
    expect(invoke.mock.calls.some(([command]) => command === IDS.abandonImportSession)).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: '确认放弃并保留已完成内容' }));
    await screen.findByText('已放弃');
    expect(invoke).toHaveBeenCalledWith(IDS.abandonImportSession, {
      sessionId: 'session-1',
      expectedSessionRevision: '1',
    });
    expect(screen.getByRole('button', { name: '导入项目 ZIP 包' })).toBeEnabled();
    expect(
      invoke.mock.calls.some(([command]) =>
        [IDS.importDesign, IDS.import, IDS.verifyImportSchema].includes(
          command as typeof IDS.import,
        ),
      ),
    ).toBe(false);
  });

  it('freezes explicit preparation skips while still requiring every source database mapping', async () => {
    const { invoke } = host();
    await resume();
    fireEvent.click(screen.getByRole('button', { name: /明确跳过/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: '准备阶段明确跳过 页面.json' }));
    expect(screen.getByRole('button', { name: '预检数据库与表设计' })).toBeDisabled();
    await mapDatabase('来源库A');
    await mapDatabase('来源库B');
    fireEvent.click(screen.getByRole('button', { name: '预检数据库与表设计' }));
    await screen.findByRole('dialog');
    expect(invoke).toHaveBeenCalledWith(
      IDS.importDesignPlan,
      expect.objectContaining({
        skippedObjectKeys: [pageKey],
        databaseMappings: [
          { sourceServiceId: 'A', targetServiceId: 'X' },
          { sourceServiceId: 'B', targetServiceId: 'X' },
        ],
      }),
    );
    expect(invoke.mock.calls.some(([command]) => command === IDS.importDesign)).toBe(false);
  });

  it('requires an explicit source for a same-name table group and freezes that choice in a new design plan', async () => {
    const { invoke } = host();
    const normal = invoke.getMockImplementation()!;
    const group = {
      targetServiceId: 'X',
      tableName: 'ORDERS',
      sourceTableIds: ['table-a', 'table-b'],
      candidates: [
        { sourceServiceId: 'A', sourceTableId: 'table-a', tableName: 'ORDERS' },
        { sourceServiceId: 'B', sourceTableId: 'table-b', tableName: 'ORDERS' },
      ],
    };
    invoke.mockImplementation(async (command, payload) => {
      if (command !== IDS.importDesignPlan) return normal(command, payload);
      const body = payload as { tableChoices: unknown[] };
      return {
        sessionId: 'session-1',
        planId: body.tableChoices.length ? 'chosen-plan' : 'needs-source',
        canExecute: Boolean(body.tableChoices.length),
        tableGroups: [
          { ...group, ...(body.tableChoices.length ? { chosenSourceTableId: 'table-b' } : {}) },
        ],
        designs: [plannedDesign],
        diagnostics: body.tableChoices.length
          ? []
          : [
              {
                severity: 'ERROR',
                code: 'import.session.table_source_selection_required',
                message: '请选择同名表来源',
              },
            ],
      };
    });
    await resume();
    await mapDatabase('来源库A');
    await mapDatabase('来源库B');
    fireEvent.click(screen.getByRole('button', { name: '预检数据库与表设计' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: '确认生成表设计' })).toBeDisabled();
    const sourceSelect = within(dialog).getByRole('combobox', { name: 'X / ORDERS 的来源结构' });
    expect(sourceSelect).toHaveValue('');
    fireEvent.mouseDown(sourceSelect.closest('.ant-select')!);
    fireEvent.click(await screen.findByText('B / ORDERS / table-b'));
    expect(within(dialog).getByRole('button', { name: '确认生成表设计' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: '按来源选择重新预检' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        IDS.importDesignPlan,
        expect.objectContaining({
          tableChoices: [{ targetServiceId: 'X', tableName: 'ORDERS', sourceTableId: 'table-b' }],
        }),
      ),
    );
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: '确认生成表设计' })).toBeEnabled(),
    );
    expect(invoke.mock.calls.some(([command]) => command === IDS.importDesign)).toBe(false);
    expect(screen.queryByRole('combobox', { name: /目标表设计/ })).not.toBeInTheDocument();
  });

  it('keeps the current session until a new ZIP is ready and blocks creation during an unresolved write', async () => {
    const { invoke } = host(baseSession, baseSession, { state: 'UNKNOWN' });
    await resume();
    const select = screen.getByRole('combobox', { name: '继续已有导入会话' });
    const upload = screen.getByRole('button', { name: '导入项目 ZIP 包' });
    const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const openPicker = vi.spyOn(fileInput(), 'click');
    fireEvent.click(upload);
    expect(openPicker).toHaveBeenCalledTimes(1);
    fireEvent(fileInput(), new Event('cancel'));
    expect(select.closest('.ant-select')).toHaveTextContent('session-1');
    expect(invoke.mock.calls.some(([command]) => command === IDS.upload)).toBe(false);

    const normal = invoke.getMockImplementation()!;
    let failTargetRead = true;
    invoke.mockImplementation(async (command, payload) => {
      if (command === IDS.upload) return source;
      if (command === IDS.targetOptions && failTargetRead) throw new Error('目标目录读取失败');
      return normal(command, payload);
    });
    const file = new File(['zip'], 'source.zip', { type: 'application/zip' });
    fireEvent.change(fileInput(), { target: { files: [file] } });
    expect(await screen.findByText('目标目录读取失败')).toBeVisible();
    expect(select.closest('.ant-select')).toHaveTextContent('session-1');
    expect(
      screen.queryByRole('button', { name: '冻结选择并创建导入会话' }),
    ).not.toBeInTheDocument();

    failTargetRead = false;
    fireEvent.change(fileInput(), { target: { files: [file] } });
    const freeze = await screen.findByRole('button', { name: '冻结选择并创建导入会话' });
    expect(freeze).toBeDisabled();
    expect(select.closest('.ant-select')).not.toHaveTextContent('session-1');
    expect(
      invoke.mock.calls.some(
        ([command]) => command === IDS.createImportSession || command === IDS.abandonImportSession,
      ),
    ).toBe(false);
  });

  it('uses server abandon capability even when the source is present', async () => {
    const { invoke, onOperation } = host({
      ...baseSession,
      state: 'WAITING_PUBLICATION',
      nextActions: ['query-operation'],
      operation: { operationId: 'original-op', state: 'RUNNING' },
    });
    await resume();
    expect(screen.getByRole('button', { name: '放弃此导入会话' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '核对原阶段操作' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(IDS.resumeTracking, { operationId: 'original-op' }),
    );
    expect(onOperation).toHaveBeenCalledWith({ operationId: 'original-op', state: 'RUNNING' });
  });

  it('requires a takeover reason before reading a different owner’s protected source', async () => {
    const summary = {
      sessionId: 'session-1',
      state: 'SOURCE_FROZEN',
      sessionRevision: '1',
      sourceAvailable: false,
      nextActions: [],
      canTakeOver: true,
    };
    const { invoke } = host(baseSession, summary);
    const normal = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) =>
      command === IDS.takeOverImportSession ? baseSession : normal(command, payload),
    );
    const select = await screen.findByRole('combobox', { name: '继续已有导入会话' });
    await waitFor(() => expect(select).toBeEnabled());
    fireEvent.mouseDown(select.closest('.ant-select')!);
    fireEvent.click(await screen.findByText(/session-1 ·/));
    const takeover = await screen.findByRole('button', { name: '核实并接管会话' });
    expect(takeover).toBeDisabled();
    expect(invoke.mock.calls.some(([command]) => command === IDS.importSession)).toBe(false);
    fireEvent.change(screen.getByRole('textbox', { name: '接管核实理由' }), {
      target: { value: '已核对原操作与完成事实' },
    });
    fireEvent.click(takeover);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(IDS.takeOverImportSession, {
        sessionId: 'session-1',
        expectedSessionRevision: '1',
        reason: '已核对原操作与完成事实',
      }),
    );
    expect(await screen.findByText('来源应用关联 2 个数据库')).toBeVisible();
    expect(
      invoke.mock.calls.some(([command]) => command === IDS.importDesign || command === IDS.import),
    ).toBe(false);
  });

  it('reviews an unfinished publication independently and never replays DDL or synchronizes metadata automatically', async () => {
    const { invoke } = host({
      ...baseSession,
      state: 'WAITING_PUBLICATION',
      designs: [plannedDesign],
    });
    const normal = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) =>
      command === IDS.publishAttempts
        ? [{ attemptId: 'attempt-1', status: 'running', receiptFingerprint: 'frozen-receipt' }]
        : command === IDS.reconcilePublishAttempt
          ? {
              status: 'reconciled',
              nextAction: 'SYNC_METADATA_AND_PREVIEW',
              automaticRetryAllowed: false,
            }
          : normal(command, payload),
    );
    await resume();
    fireEvent.click(screen.getByRole('button', { name: '核对未完成的表发布' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: '核对本次发布事实' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(IDS.reconcilePublishAttempt, {
        tableId: 'new-shared-draft',
        attemptId: 'attempt-1',
        receiptFingerprint: 'frozen-receipt',
      }),
    );
    expect(await within(dialog).findByText(/物理表存在：先正常同步元数据/)).toBeVisible();
    expect(
      invoke.mock.calls.some(([command]) =>
        [IDS.importDesign, IDS.import, IDS.verifyImportSchema].includes(
          command as typeof IDS.import,
        ),
      ),
    ).toBe(false);
  });

  it('retains required external flow identity bindings and the full RolePower key', () => {
    const power = { kind: 'role', portableKey: 'permission' };
    const external = { kind: 'flow', portableKey: 'external-flow' };
    const packageSource = {
      objects: [{ objectKey: power, sourceKey: { roleCode: 'role', optApiId: 'api' } }],
      dependencies: [
        {
          fromObjectKey: power,
          toObjectKey: external,
          required: true,
          dependencyType: 'PROJECT',
        },
      ],
    };
    const rows = importBindingSources(packageSource);
    const drafts = {
      [rows[0]!.token]: { target: { roleCode: 'target-role' } },
      [rows[1]!.token]: { target: { flowCode: 'target-flow' } },
    };
    const all = { mode: 'ALL' as const, nodeIds: [], objectKeys: [] };
    expect(() => importBindingChoices(packageSource, drafts, all)).toThrow('完整');
    Object.assign(drafts[rows[0]!.token]!.target, { optApiId: 'target-owned-api' });
    expect(importBindingChoices(packageSource, drafts, all)).toEqual([
      { source: power, target: { roleCode: 'target-role', optApiId: 'target-owned-api' } },
      { source: external, target: { flowCode: 'target-flow' } },
    ]);
  });

  it('binds a required flow by native identity without a target-version input or payload', () => {
    const flow = { kind: 'flow', portableKey: 'external-flow' };
    const packageSource = {
      objects: [source.objects[0]],
      dependencies: [
        {
          fromObjectKey: pageKey,
          toObjectKey: flow,
          required: true,
          dependencyType: 'PROJECT',
          referencePath: '$.nodes.create.callParams.flowCode',
        },
      ],
    };
    const row = importBindingSources(packageSource).find((item) => item.source.kind === 'flow')!;
    const drafts = { [row.token]: { target: { flowCode: 'target-flow' } } };
    const all = { mode: 'ALL' as const, nodeIds: [], objectKeys: [] };
    render(
      <VersionImportBindings
        source={packageSource}
        targets={{
          resources: [{ kind: 'flow', key: { flowCode: 'target-flow' }, name: 'Target flow' }],
        }}
        value={drafts}
        onChange={vi.fn()}
        selection={all}
      />,
    );
    expect(
      screen.queryByText('$.nodes.create.callParams.flowCode', { exact: false }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('必需 1 项')).toBeVisible();
    fireEvent.click(screen.getByText('引用位置（1）'));
    expect(screen.getByText('$.nodes.create.callParams.flowCode', { exact: false })).toBeVisible();
    expect(screen.queryByPlaceholderText('精确目标版本（服务端核对）')).not.toBeInTheDocument();
    expect(importBindingChoices(packageSource, drafts, all)).toEqual([
      { source: flow, target: { flowCode: 'target-flow' } },
    ]);
  });

  it('commits a complete manual binding on blur and leaves incomplete edits local', () => {
    const onCommit = vi.fn();
    const onChange = vi.fn();
    const token = JSON.stringify(['page', 'page-a']);
    const props = { source, targets, onCommit, onChange, selection };
    const rendered = render(
      <VersionImportBindings {...props} value={{ [token]: { manual: true, target: {} } }} />,
    );
    fireEvent.click(screen.getByText('高级：明确绑定原键'));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'target-page' } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    const draft = { [token]: { manual: true, target: { pageId: 'target-page' } } };
    rendered.rerender(<VersionImportBindings {...props} value={draft} />);
    fireEvent.blur(screen.getByRole('textbox'));
    expect(onCommit).toHaveBeenCalledWith(draft);
  });

  it('collapses long database references without hiding required counts or target mapping', async () => {
    const onChange = vi.fn();
    const paths = Array.from({ length: 20 }, (_, index) => `$.nodes[${index}].config.databaseId`);
    const packageSource = {
      ...source,
      dependencies: paths.map((referencePath, index) => ({
        fromObjectKey: pageKey,
        toObjectKey: dbKey('A'),
        referencePath,
        required: index < 19,
        dependencyType: 'RESOURCE',
      })),
    };
    render(
      <VersionDatabaseMappings
        source={packageSource}
        targets={targets}
        value={{}}
        onChange={onChange}
      />,
    );
    expect(screen.getByText('来源库A')).toBeVisible();
    expect(screen.getByText('A', { selector: 'code' })).toBeVisible();
    expect(screen.getByText('必需 19 项')).toBeVisible();
    expect(screen.queryByText(`${paths[0]}（必需）`)).not.toBeInTheDocument();
    expect(screen.queryByText(`${paths[19]}（可选）`)).not.toBeInTheDocument();
    const select = screen.getByRole('combobox', { name: '来源库A目标数据库' });
    expect(select).toBeVisible();
    expect(select).toBeEnabled();
    fireEvent.mouseDown(select.closest('.ant-select')!);
    fireEvent.click(
      await screen.findByText('目标库X (X)', { selector: '.ant-select-item-option-content' }),
    );
    expect(onChange).toHaveBeenCalledWith({
      [JSON.stringify(['service', 'A'])]: { target: { serviceId: 'X' } },
    });
    fireEvent.click(screen.getByText('引用位置（20）'));
    expect(screen.getByText(`${paths[0]}（必需）`)).toBeVisible();
    expect(screen.getByText(`${paths[19]}（可选）`)).toBeVisible();
  });

  it('lets the optional skip table change its page size without losing selected objects', async () => {
    const extraPages = Array.from({ length: 19 }, (_, index) => ({
      objectKey: { kind: 'page', portableKey: `page-extra-${index}` },
      sourceKey: { pageId: `page-extra-${index}` },
      definitions: [{ state: 'DRAFT', locations: [{ role: 'BODY', path: `页面-${index}.json` }] }],
    }));
    host({
      ...baseSession,
      source: { ...source, objects: [...source.objects, ...extraPages] },
      selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
    });
    await resume();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /明确跳过/ }));
    const skip = screen
      .getByRole('button', { name: /明确跳过/ })
      .closest<HTMLElement>('.ant-collapse-item')!;
    expect(within(skip).getAllByRole('checkbox')).toHaveLength(8);
    fireEvent.click(within(skip).getAllByRole('checkbox')[0]!);
    const pageSize = skip.querySelector('.ant-pagination-options .ant-select')!;
    fireEvent.mouseDown(pageSize);
    fireEvent.click(
      await screen.findByText('20 / page', { selector: '.ant-select-item-option-content' }),
    );
    expect(within(skip).getAllByRole('checkbox')).toHaveLength(20);
    expect(within(skip).getAllByRole('checkbox')[0]).toBeChecked();
  }, 15_000);

  it('resolves a large source selection once and leaves collapsed reference lists unmounted during verification', async () => {
    const resolveSelection = vi.spyOn(versionSelection, 'selectedVersionObjectTokens');
    let renderedReferencePaths = 0;
    const objects = Array.from({ length: 2314 }, (_, index) => ({
      objectKey: { kind: 'role', portableKey: `role-${index}` },
      sourceKey: { roleCode: `role-${index}` },
      definitions: [],
    }));
    const packageSource = {
      ...source,
      objects: [...source.objects, ...objects],
      dependencies: Array.from({ length: 5305 }, (_, index) => ({
        fromObjectKey: pageKey,
        toObjectKey: index < 774 ? dbKey('A') : objects[index % objects.length]!.objectKey,
        required: true,
        dependencyType: index < 774 ? 'RESOURCE' : 'PROJECT',
        get referencePath() {
          renderedReferencePaths++;
          return `$.nodes[${index}].config.databaseId`;
        },
      })),
    };
    const { invoke } = host({
      ...baseSession,
      state: 'METADATA_VERIFIED',
      source: packageSource,
      selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
    });
    await resume();
    expect(resolveSelection).toHaveBeenCalledTimes(1);
    expect(renderedReferencePaths).toBe(0);
    expect(screen.getByText('引用位置（774）')).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重新核验物理表和元数据' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(IDS.verifyImportSchema, expect.anything()),
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '重新核验物理表和元数据' })).toBeEnabled(),
    );
    expect(resolveSelection).toHaveBeenCalledTimes(1);
    expect(renderedReferencePaths).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: '重新调整数据库映射' }));
    fireEvent.click(screen.getByRole('button', { name: /明确跳过/ }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(8);
    expect(resolveSelection).toHaveBeenCalledTimes(1);
  });

  it('rejects non-database mappings and keeps unused database choices in a partial import', () => {
    const rows = importBindingSources(source).filter((row) => row.serviceType === 'D');
    const drafts = Object.fromEntries(
      rows.map((row) => [row.token, { target: { serviceId: 'X' } }]),
    );
    expect(missingDatabaseMappings(source, targets, drafts)).toEqual([]);
    expect(importBindingChoices(source, drafts, selection)).toHaveLength(2);
    drafts[rows[1]!.token]!.target.serviceId = 'mail';
    expect(
      missingDatabaseMappings(source, targets, drafts).map((row) => row.nativeKey?.serviceId),
    ).toEqual(['B']);
  });
});

describe('import issue batches', () => {
  it('skips and clears the selected issue group across pages, preserving frozen design omissions', () => {
    const keys = Array.from({ length: 25 }, (_, index) => ({
      kind: 'api',
      portableKey: `api-${index}`,
    }));
    const locked = [keys[0]!];
    const objects = keys.map((objectKey, index) => ({
      objectKey,
      sourceKey: { optApiId: `native-${index}` },
    }));
    const diagnostics = objects.slice(0, 20).map((object) => ({
      severity: 'ERROR',
      code: 'missing_role',
      message: '角色需要映射',
      sourceKey: { kind: 'api', sourceKey: object.sourceKey },
    }));
    const packageSource = { objects, dependencies: [], nodes: [] };
    const onChange = vi.fn();
    const props = { source: packageSource, objects, diagnostics, locked, onChange };
    const rendered = render(<VersionImportSkipActions {...props} value={locked} />);
    fireEvent.click(screen.getByRole('button', { name: '跳过此组（19）' }));
    const selected = onChange.mock.calls[0]![0];
    expect(selected).toHaveLength(20);
    expect(selected).toContainEqual(keys[0]);
    expect(selected).not.toContainEqual(keys[24]);
    rendered.rerender(<VersionImportSkipActions {...props} value={selected} />);
    fireEvent.click(screen.getByRole('button', { name: '清除此组选择' }));
    expect(onChange).toHaveBeenLastCalledWith(locked);
  });
});
