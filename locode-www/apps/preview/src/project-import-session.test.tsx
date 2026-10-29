import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VersionImportSessionPanel } from '../../../packages/editor-plugins/app-settings/src/VersionImportSessionPanel';
import { PROJECT_VERSION_COMMANDS as IDS } from '../../../packages/editor-plugins/app-settings/src/version-commands';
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
  const invoke = vi.fn(async (command: string, payload?: unknown): Promise<unknown> => {
    if (command === IDS.importSessions) return [listed];
    if (command === IDS.importSession) return session;
    if (command === IDS.resumeTracking) return session.operation;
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
      operation={operation}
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
    expect(screen.getByRole('button', { name: '预览导入草稿' })).toBeEnabled();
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
    expect(
      screen.queryByRole('button', { name: '刷新目标资源与绑定选项' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '预览导入草稿' }));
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
    expect(screen.getByText('模块导入已完成，页面和接口为草稿，流程为版本 0。')).toBeVisible();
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

  it('freezes explicit preparation skips while still requiring every source database mapping', async () => {
    const { invoke } = host();
    await resume();
    fireEvent.click(screen.getByText('明确跳过', { selector: 'summary' }));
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

  it('keeps read-only ZIP inspection available while an original write blocks creating another session', async () => {
    const { invoke } = host(baseSession, baseSession, { state: 'UNKNOWN' });
    const normal = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, payload) =>
      command === IDS.upload ? source : normal(command, payload),
    );
    expect(await screen.findByRole('button', { name: '选择项目 ZIP 包' })).toBeEnabled();
    const file = new File(['zip'], 'source.zip', { type: 'application/zip' });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    const freeze = await screen.findByRole('button', { name: '冻结选择并创建导入会话' });
    expect(freeze).toBeDisabled();
    expect(invoke.mock.calls.some(([command]) => command === IDS.createImportSession)).toBe(false);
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
      screen.getByText('$.nodes.create.callParams.flowCode', { exact: false }),
    ).not.toBeVisible();
    expect(screen.getByText('必需 1 项')).toBeVisible();
    fireEvent.click(screen.getByText('引用位置（1）'));
    expect(screen.getByText('$.nodes.create.callParams.flowCode', { exact: false })).toBeVisible();
    expect(screen.queryByPlaceholderText('精确目标版本（服务端核对）')).not.toBeInTheDocument();
    expect(importBindingChoices(packageSource, drafts, all)).toEqual([
      { source: flow, target: { flowCode: 'target-flow' } },
    ]);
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
    const firstPath = screen.getByText(`${paths[0]}（必需）`);
    const lastPath = screen.getByText(`${paths[19]}（可选）`);
    expect(firstPath).not.toBeVisible();
    expect(lastPath).not.toBeVisible();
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
    expect(firstPath).toBeVisible();
    expect(lastPath).toBeVisible();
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
    fireEvent.click(screen.getByText('明确跳过', { selector: 'summary' }));
    const skip = screen.getByText('明确跳过', { selector: 'summary' }).closest('details')!;
    expect(within(skip).getAllByRole('checkbox')).toHaveLength(8);
    fireEvent.click(within(skip).getAllByRole('checkbox')[0]!);
    const pageSize = within(skip).getByRole('combobox');
    fireEvent.mouseDown(pageSize.closest('.ant-select')!);
    fireEvent.click(
      await screen.findByText('20 / page', { selector: '.ant-select-item-option-content' }),
    );
    expect(within(skip).getAllByRole('checkbox')).toHaveLength(20);
    expect(within(skip).getAllByRole('checkbox')[0]).toBeChecked();
  }, 15_000);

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
