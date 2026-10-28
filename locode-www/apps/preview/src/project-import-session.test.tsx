import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VersionImportSessionPanel } from '../../../packages/editor-plugins/app-settings/src/VersionImportSessionPanel';
import { PROJECT_VERSION_COMMANDS as IDS } from '../../../packages/editor-plugins/app-settings/src/version-commands';
import {
  VersionImportBindings,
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
  designDocuments: [],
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
  diagnostics: [],
};
const plannedDesign = {
  tableName: 'ORDERS',
  targetServiceId: 'X',
  action: 'CREATE',
  docName: '目标库X(2)',
  docId: 'new-design',
  targetDraftId: 'new-shared-draft',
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
) {
  let session = initial;
  const onPlan = vi.fn();
  const onOperation = vi.fn(async () => undefined);
  const beforeWrite = vi.fn(async () => true);
  const invoke = vi.fn(async (command: string, payload?: unknown): Promise<unknown> => {
    if (command === IDS.importSessions) return [listed];
    if (command === IDS.importSession) return session;
    if (command === IDS.targetOptions) return targets;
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
      };
    if (command === IDS.importDesign) {
      session = { ...session, state: 'WAITING_PUBLICATION', designs: [plannedDesign] };
      return { operationId: 'design-op', state: 'SUCCEEDED' };
    }
    if (command === IDS.verifyImportSchema) {
      session = { ...session, state: 'METADATA_VERIFIED', sessionRevision: '3' };
      return session;
    }
    if (command === IDS.importPlan)
      return {
        sessionId: 'session-1',
        planId: 'import-1',
        fingerprint: 'g',
        canExecute: true,
        diagnostics: [],
        actions: [],
        ...(payload as object),
      };
    if (command === IDS.abandonImportSession) {
      session = { ...session, state: 'ABANDONED', abandonmentVerified: true };
      return session;
    }
    if (command === IDS.pending) return null;
    throw new Error(command);
  });
  render(
    <VersionImportSessionPanel
      invoke={invoke}
      onPlan={onPlan}
      onOperation={onOperation}
      beforeWrite={beforeWrite}
      operation={undefined}
    />,
  );
  return { invoke, onPlan, onOperation, beforeWrite };
}
async function resume() {
  const select = await screen.findByRole('combobox', { name: '继续已有导入会话' });
  await waitFor(() => expect(select).toBeEnabled());
  fireEvent.mouseDown(select.closest('.ant-select')!);
  fireEvent.click(await screen.findByText(/session-1 ·/));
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
      await screen.findByText('模块导入已完成，页面和接口为草稿，流程为版本 0。'),
    ).toBeVisible();
    expect(screen.getByText('原冻结包缺失')).toBeVisible();
    expect(screen.queryByText('来源应用关联 0 个数据库')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '预览导入草稿' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开始新的模块导入' })).toBeEnabled();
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
    expect(invoke.mock.calls.filter(([command]) => command === IDS.importSessions)).toHaveLength(1);
    expect(invoke.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(1);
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
    expect(screen.queryByRole('button', { name: '预览导入草稿' })).not.toBeInTheDocument();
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
    await waitFor(() =>
      expect(within(screen.getByRole('dialog')).getByText('目标库X(2)')).toBeVisible(),
    );
    expect(invoke).toHaveBeenCalledWith(IDS.importDesignPlan, {
      sessionId: 'session-1',
      databaseMappings: [
        { sourceServiceId: 'A', targetServiceId: 'X' },
        { sourceServiceId: 'B', targetServiceId: 'X' },
      ],
      designTargets: [{ targetServiceId: 'X' }],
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
    const generated = screen.getByRole('row', { name: /目标库X\(2\)/ });
    expect(within(generated).getByText('目标库X(2)')).toBeVisible();
    expect(within(generated).getByText('new-design')).toBeVisible();
    expect(invoke.mock.calls.filter(([command]) => command === IDS.importDesign)).toHaveLength(1);
    expect(invoke.mock.calls.some(([command]) => command === IDS.import)).toBe(false);
  });

  it('resumes a waiting session without replaying its designs and previews dependents only after verification', async () => {
    const { invoke, onPlan } = host({ ...baseSession, state: 'WAITING_PUBLICATION' });
    await resume();
    expect(screen.queryByRole('button', { name: '预览导入草稿' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '核验物理表和元数据' }));
    const preview = await screen.findByRole('button', { name: '预览导入草稿' });
    fireEvent.click(preview);
    await waitFor(() => expect(onPlan).toHaveBeenCalled());
    expect(invoke).toHaveBeenCalledWith(IDS.importPlan, {
      sessionId: 'session-1',
      moduleBindings: [],
      resourceBindings: [],
      confirmedUpdateKeys: [],
      expectedRevision: '7',
      expectedGeneration: '3',
    });
    expect(
      invoke.mock.calls.some(([command]) =>
        [IDS.importDesign, IDS.import].includes(command as typeof IDS.import),
      ),
    ).toBe(false);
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
    expect(screen.getByRole('button', { name: '开始新的模块导入' })).toBeEnabled();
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
    expect(screen.getByText('$.nodes.create.callParams.flowCode', { exact: false })).toBeVisible();
    expect(screen.queryByPlaceholderText('精确目标版本（服务端核对）')).not.toBeInTheDocument();
    expect(importBindingChoices(packageSource, drafts, all)).toEqual([
      { source: flow, target: { flowCode: 'target-flow' } },
    ]);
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
