import React from 'react';
import {
  getPluginBackendAccess,
  getPluginStorageAccess,
  type PluginContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import {
  CheckCircle2,
  FilePlus2,
  Play,
  PlaySquare,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { runApiTestCase } from './api-runner';
import { runPageTestCase } from './page-runner';
import { buildPresetTestCasesForTarget } from './presets';
import { createLocalTestCaseDraft, createTestCaseDraftClient } from './storage';
import type { TestCenterStore } from './test-center-store';
import { useTestCenterState } from './test-center-store';
import type {
  TestCaseDraft,
  TestCaseDraftInput,
  TestCaseStats,
  TestRunResult,
  TestTargetFile,
} from './types';
import { isApiTestCaseContent } from './types';

interface TestCenterWorkbenchViewProps {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
  store: TestCenterStore;
}

type TestCaseTemplateId =
  | 'api-normal-query'
  | 'api-pagination'
  | 'api-sort'
  | 'api-missing-required'
  | 'api-create'
  | 'api-update'
  | 'api-delete'
  | 'api-empty'
  | 'page-button-click'
  | 'page-form-validation'
  | 'page-table-page-sort'
  | 'page-modal-drawer'
  | 'page-empty';

interface TestCaseTemplate {
  id: TestCaseTemplateId;
  label: string;
  description: string;
}

const API_CASE_TEMPLATES: TestCaseTemplate[] = [
  { id: 'api-normal-query', label: '正常查询', description: 'GET 请求与 200 状态断言' },
  { id: 'api-pagination', label: '分页查询', description: 'page/pageSize 与标准列表返回' },
  { id: 'api-sort', label: '排序查询', description: 'sort/order 参数与升序断言' },
  { id: 'api-missing-required', label: '参数缺失', description: '必填参数缺失的失败断言' },
  { id: 'api-create', label: '创建事务', description: 'POST 创建，使用内存数据回滚' },
  { id: 'api-update', label: '更新事务', description: 'PUT 更新，使用内存数据回滚' },
  { id: 'api-delete', label: '删除事务', description: 'DELETE 删除，使用内存数据回滚' },
  { id: 'api-empty', label: '自定义空白', description: '只生成最小接口用例结构' },
];

const PAGE_CASE_TEMPLATES: TestCaseTemplate[] = [
  { id: 'page-button-click', label: '按钮点击', description: '点击按钮并检查页面仍可见' },
  { id: 'page-form-validation', label: '表单校验', description: '校验必填错误提示' },
  { id: 'page-table-page-sort', label: '表格分页/排序', description: '检查分页与排序交互' },
  { id: 'page-modal-drawer', label: '弹框/抽屉', description: '检查弹框或抽屉打开' },
  { id: 'page-empty', label: '自定义空白', description: '只生成最小页面用例结构' },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isPageSchema(value: unknown): value is PageSchema {
  return isRecord(value) && 'body' in value;
}

function statusText(result: TestRunResult | undefined) {
  if (!result) return '未执行';
  if (result.status === 'passed') return '通过';
  if (result.status === 'failed') return '失败';
  return '跳过';
}

function resultClass(result: TestRunResult | undefined) {
  return result ? `test-center-result-${result.status}` : 'test-center-result-idle';
}

function getStringParam(tab: WorkbenchViewRenderContext, key: string): string | undefined {
  const value = tab.params?.[key];
  return typeof value === 'string' && value ? value : undefined;
}

function getTabTargetFileId(tab: WorkbenchViewRenderContext): string | undefined {
  return getStringParam(tab, 'targetFileId');
}

function isTestTargetFileType(value: unknown): value is TestTargetFile['fileType'] {
  return value === 'page' || value === 'mobile' || value === 'api';
}

function createTargetFromTab(tab: WorkbenchViewRenderContext): TestTargetFile | undefined {
  const targetFileId = getTabTargetFileId(tab);
  const targetFileType = tab.params?.targetFileType;
  if (!targetFileId || !isTestTargetFileType(targetFileType)) return undefined;
  const targetName = getStringParam(tab, 'targetName') ?? tab.fileName.replace(/\s*·\s*用例$/, '');
  const targetPath = getStringParam(tab, 'targetPath');
  return {
    id: targetFileId,
    name: targetName || targetFileId,
    fileType: targetFileType,
    ...(targetPath ? { path: targetPath } : {}),
  };
}

function findTarget(
  state: ReturnType<typeof useTestCenterState>,
  targetFileId: string | undefined,
) {
  const id = targetFileId ?? state.selectedTargetId;
  return state.targets.find((target) => target.id === id);
}

function getDefaultTemplateId(target: TestTargetFile): TestCaseTemplateId {
  return target.fileType === 'api' ? 'api-normal-query' : 'page-button-click';
}

function getTemplatesForTarget(target: TestTargetFile): TestCaseTemplate[] {
  return target.fileType === 'api' ? API_CASE_TEMPLATES : PAGE_CASE_TEMPLATES;
}

function buildDefaultCase(
  target: TestTargetFile,
  applicationId?: string,
  options?: {
    name?: string | undefined;
    enabled?: boolean | undefined;
    tags?: string[] | undefined;
    templateId?: TestCaseTemplateId | undefined;
  },
): TestCaseDraftInput {
  const templateId = options?.templateId ?? getDefaultTemplateId(target);
  const base = {
    applicationId,
    targetFileId: target.id,
    targetFileType: target.fileType,
    targetPath: target.path,
    enabled: options?.enabled ?? true,
    source: 'manual' as const,
    tags: options?.tags?.length ? options.tags : ['manual'],
  };
  if (target.fileType === 'api') {
    const queryBase = {
      kind: 'api' as const,
      executionMode: 'sandbox' as const,
      method: 'GET' as const,
      path: target.path,
      expected: { status: 200 },
      assertions: [{ target: 'status', operator: 'equals' as const, expected: 200 }],
      sandbox: { seedData: [] },
    };
    const contentByTemplate: Record<string, TestCaseDraftInput['content']> = {
      'api-normal-query': {
        ...queryBase,
        query: { page: 1, pageSize: 10 },
      },
      'api-pagination': {
        ...queryBase,
        query: { page: 1, pageSize: 10 },
        expected: { status: 200, template: 'standardList' },
      },
      'api-sort': {
        ...queryBase,
        query: { sort: 'createdAt', order: 'asc' },
      },
      'api-missing-required': {
        ...queryBase,
        query: {},
        requestSchema: { required: ['id'] },
        expected: { status: 400 },
        assertions: [{ target: 'status', operator: 'equals', expected: 400 }],
      },
      'api-create': {
        ...queryBase,
        method: 'POST',
        body: { name: '测试数据' },
        expected: { status: 200, template: 'standardMutation' },
      },
      'api-update': {
        ...queryBase,
        method: 'PUT',
        params: { id: '1' },
        body: { name: '更新数据' },
        expected: { status: 200, template: 'standardMutation' },
      },
      'api-delete': {
        ...queryBase,
        method: 'DELETE',
        params: { id: '1' },
        expected: { status: 200, template: 'standardMutation' },
      },
      'api-empty': {
        kind: 'api',
        executionMode: 'sandbox',
        method: 'GET',
        path: target.path,
        assertions: [],
        sandbox: { seedData: [] },
      },
    };
    return {
      ...base,
      name: options?.name?.trim() || '新建接口用例',
      content: contentByTemplate[templateId] ?? contentByTemplate['api-normal-query']!,
    };
  }
  const contentByTemplate: Record<string, TestCaseDraftInput['content']> = {
    'page-button-click': {
      kind: 'page',
      mockParams: {},
      mockApiRoutes: [],
      steps: [
        { type: 'click', locator: { component: 'Button' }, name: '点击按钮' },
        { type: 'assertVisible', locator: { css: '[data-shenbi-node-id]' }, name: '页面节点可见' },
      ],
    },
    'page-form-validation': {
      kind: 'page',
      mockParams: {},
      mockApiRoutes: [],
      steps: [
        { type: 'click', locator: { role: 'button', text: '提交' }, name: '点击提交' },
        { type: 'assertFormError', locator: { component: 'Form' }, name: '表单校验提示可见' },
      ],
    },
    'page-table-page-sort': {
      kind: 'page',
      mockParams: {},
      mockApiRoutes: [],
      steps: [
        { type: 'assertTablePage', locator: { component: 'Table' }, expected: 1, name: '分页可用' },
        {
          type: 'assertTableSort',
          locator: { component: 'Table' },
          expected: 'asc',
          name: '排序可用',
        },
      ],
    },
    'page-modal-drawer': {
      kind: 'page',
      mockParams: {},
      mockApiRoutes: [],
      steps: [
        { type: 'click', locator: { component: 'Button' }, name: '点击入口' },
        { type: 'assertModalOpen', locator: { component: 'Modal' }, name: '弹框打开' },
        { type: 'assertDrawerOpen', locator: { component: 'Drawer' }, name: '抽屉打开' },
      ],
    },
    'page-empty': {
      kind: 'page',
      mockParams: {},
      mockApiRoutes: [],
      steps: [],
    },
  };
  return {
    ...base,
    name: options?.name?.trim() || '新建页面用例',
    content: contentByTemplate[templateId] ?? contentByTemplate['page-button-click']!,
  };
}

async function loadSchema(context: PluginContext, target: TestTargetFile) {
  if (target.fileType === 'api') return undefined;
  const storage = getPluginStorageAccess(context);
  try {
    const content = await storage.filesystem?.readFile(target.id);
    return isPageSchema(content) ? content : undefined;
  } catch {
    return undefined;
  }
}

function renderNode(node: SchemaNode | SchemaNode[] | unknown): React.ReactNode {
  if (Array.isArray(node))
    return node.map((item, index) => (
      <React.Fragment key={index}>{renderNode(item)}</React.Fragment>
    ));
  if (!isRecord(node) || typeof node.component !== 'string') return null;
  const schemaNode = node as SchemaNode;
  const component = schemaNode.component.toLowerCase();
  const commonProps = {
    'data-shenbi-node-id': schemaNode.id,
    'data-shenbi-component-type': schemaNode.component,
  };
  const label = String(
    schemaNode.props?.children ?? schemaNode.props?.title ?? schemaNode.component,
  );
  const children = (
    <>
      <span className="test-center-preview-label">{label}</span>
      {renderNode(schemaNode.children)}
      {Object.entries(schemaNode.slots ?? {}).map(([key, slot]) => (
        <React.Fragment key={key}>{renderNode(slot)}</React.Fragment>
      ))}
    </>
  );
  if (component.includes('button')) return <button {...commonProps}>{label}</button>;
  if (component.includes('input')) return <input {...commonProps} placeholder={label} />;
  if (component.includes('select')) {
    return (
      <select {...commonProps}>
        <option>{label}</option>
      </select>
    );
  }
  if (component.includes('table')) {
    return (
      <div {...commonProps} className="test-center-preview-table">
        <div>Table</div>
        <div className="ant-pagination">1</div>
      </div>
    );
  }
  if (component.includes('modal')) {
    return (
      <div {...commonProps} className="ant-modal" role="dialog">
        {children}
      </div>
    );
  }
  if (component.includes('drawer')) {
    return (
      <div {...commonProps} className="ant-drawer">
        {children}
      </div>
    );
  }
  return (
    <div {...commonProps} className="test-center-preview-node">
      {children}
    </div>
  );
}

function SchemaPreview({
  schema,
  previewRef,
}: {
  schema: PageSchema | undefined;
  previewRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="test-center-preview-surface" ref={previewRef}>
      {schema ? (
        renderNode(schema.body)
      ) : (
        <div className="test-center-empty">页面 schema 预览未加载</div>
      )}
    </div>
  );
}

function makeCaseStats(cases: TestCaseDraft[]): TestCaseStats {
  return {
    total: cases.length,
    enabled: cases.filter((item) => item.enabled).length,
    lastStatus: [...cases].reverse().find((item) => item.lastRun)?.lastRun?.status,
  };
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function updateCaseLocally(
  testCase: TestCaseDraft,
  patch: Partial<TestCaseDraftInput>,
): TestCaseDraft {
  return {
    ...testCase,
    ...(patch.applicationId !== undefined ? { applicationId: patch.applicationId } : {}),
    ...(patch.targetPath !== undefined ? { targetPath: patch.targetPath } : {}),
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    ...(patch.source !== undefined ? { source: patch.source } : {}),
    ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
    ...(patch.content !== undefined ? { content: patch.content } : {}),
    ...(patch.lastRun !== undefined ? { lastRun: patch.lastRun } : {}),
    updatedAt: new Date().toISOString(),
  };
}

export function TestCenterWorkbenchView({ context, tab, store }: TestCenterWorkbenchViewProps) {
  const state = useTestCenterState(store);
  const tabTargetFileId = getTabTargetFileId(tab);
  const fallbackTarget = React.useMemo(() => createTargetFromTab(tab), [tab]);
  const target = findTarget(state, tabTargetFileId) ?? fallbackTarget;
  const cases = target ? (state.casesByTarget[target.id] ?? []) : [];
  const activeCaseId = target ? state.activeCaseIdByTarget[target.id] : undefined;
  const activeCase = cases.find((item) => item.caseId === activeCaseId) ?? cases[0];
  const activeResult = activeCase
    ? (state.resultsByCaseId[activeCase.caseId] ?? activeCase.lastRun)
    : undefined;
  const backend = React.useMemo(() => getPluginBackendAccess(context), [context]);
  const client = React.useMemo(() => createTestCaseDraftClient(context), [context]);
  const [name, setName] = React.useState('');
  const [enabled, setEnabled] = React.useState(true);
  const [tags, setTags] = React.useState('');
  const [jsonText, setJsonText] = React.useState('');
  const [schema, setSchema] = React.useState<PageSchema | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [draftBackendUnavailable, setDraftBackendUnavailable] = React.useState(false);
  const [persistenceWarning, setPersistenceWarning] = React.useState<string | undefined>();
  const [workbenchError, setWorkbenchError] = React.useState<string | undefined>();
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false);
  const [createName, setCreateName] = React.useState('');
  const [createTemplateId, setCreateTemplateId] = React.useState<TestCaseTemplateId | undefined>();
  const [createEnabled, setCreateEnabled] = React.useState(true);
  const [createTags, setCreateTags] = React.useState('manual');
  const [reloadCasesEpoch, setReloadCasesEpoch] = React.useState(0);
  const previewRef = React.useRef<HTMLDivElement | null>(null);
  const loadedCaseTargetsRef = React.useRef(new Set<string>());
  const failedCaseTargetsRef = React.useRef(new Set<string>());

  React.useEffect(() => {
    if (tabTargetFileId && state.selectedTargetId !== tabTargetFileId) {
      store.selectTarget(tabTargetFileId);
    }
  }, [state.selectedTargetId, store, tabTargetFileId]);

  React.useEffect(() => {
    if (!target) return;
    const targetId = target.id;
    if (!client) {
      setDraftBackendUnavailable(true);
      setPersistenceWarning('后端草稿未接入');
      setWorkbenchError(undefined);
      store.setCaseLoadState(targetId, 'failed');
      return;
    }
    if (loadedCaseTargetsRef.current.has(targetId) || failedCaseTargetsRef.current.has(targetId)) {
      return;
    }
    let disposed = false;
    setWorkbenchError(undefined);
    setPersistenceWarning(undefined);
    setDraftBackendUnavailable(false);
    store.setCaseLoadState(targetId, 'loading');
    void client
      .list({ applicationId: backend.applicationId, targetFileId: targetId })
      .then((items) => {
        loadedCaseTargetsRef.current.add(targetId);
        store.setCases(targetId, items);
      })
      .catch((error) => {
        failedCaseTargetsRef.current.add(targetId);
        store.setCaseLoadState(targetId, 'failed');
        if (!disposed) {
          setDraftBackendUnavailable(true);
          setPersistenceWarning(formatError(error));
        }
      });
    return () => {
      disposed = true;
    };
  }, [backend.applicationId, client, reloadCasesEpoch, store, target]);

  React.useEffect(() => {
    if (!target) {
      setSchema(undefined);
      return;
    }
    let disposed = false;
    void loadSchema(context, target).then((value) => {
      if (!disposed) setSchema(value);
    });
    return () => {
      disposed = true;
    };
  }, [context, target]);

  React.useEffect(() => {
    if (!activeCase) {
      setName('');
      setEnabled(true);
      setTags('');
      setJsonText('');
      return;
    }
    setName(activeCase.name);
    setEnabled(activeCase.enabled);
    setTags(activeCase.tags.join(', '));
    setJsonText(JSON.stringify(activeCase.content, null, 2));
  }, [activeCase]);

  React.useEffect(() => {
    if (!target) return;
    setCreateName(target.fileType === 'api' ? '新建接口用例' : '新建页面用例');
    setCreateTemplateId(getDefaultTemplateId(target));
    setCreateEnabled(true);
    setCreateTags('manual');
  }, [target]);

  const saveActiveCase = React.useCallback(async () => {
    if (!activeCase) return;
    let content: TestCaseDraft['content'];
    try {
      content = JSON.parse(jsonText) as TestCaseDraft['content'];
    } catch (error) {
      setWorkbenchError(formatError(error));
      return;
    }
    const patch: Partial<TestCaseDraftInput> = {
      name,
      enabled,
      tags: tags
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      content,
    };
    setBusy(true);
    try {
      let saved: TestCaseDraft;
      if (client) {
        try {
          saved = await client.update(activeCase.caseId, patch);
          setDraftBackendUnavailable(false);
          setPersistenceWarning(undefined);
        } catch (error) {
          saved = updateCaseLocally(activeCase, patch);
          setDraftBackendUnavailable(true);
          setPersistenceWarning(formatError(error));
        }
      } else {
        saved = updateCaseLocally(activeCase, patch);
        setDraftBackendUnavailable(true);
        setPersistenceWarning('后端草稿未接入');
      }
      store.upsertCase(saved);
      setWorkbenchError(undefined);
    } catch (error) {
      setWorkbenchError(formatError(error));
    } finally {
      setBusy(false);
    }
  }, [activeCase, client, enabled, jsonText, name, store, tags]);

  const createCase = React.useCallback(async () => {
    if (!target) return;
    setBusy(true);
    try {
      const input = buildDefaultCase(target, backend.applicationId, {
        name: createName,
        enabled: createEnabled,
        tags: createTags
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        templateId: createTemplateId,
      });
      let created: TestCaseDraft;
      if (client) {
        try {
          created = await client.create(input);
          setDraftBackendUnavailable(false);
          setPersistenceWarning(undefined);
        } catch (error) {
          created = createLocalTestCaseDraft(input);
          setDraftBackendUnavailable(true);
          setPersistenceWarning(formatError(error));
        }
      } else {
        created = createLocalTestCaseDraft(input);
        setDraftBackendUnavailable(true);
        setPersistenceWarning('后端草稿未接入');
      }
      store.upsertCase(created);
      setCreateDialogOpen(false);
      setWorkbenchError(undefined);
    } catch (error) {
      setWorkbenchError(formatError(error));
    } finally {
      setBusy(false);
    }
  }, [
    backend.applicationId,
    client,
    createEnabled,
    createName,
    createTags,
    createTemplateId,
    store,
    target,
  ]);

  const createPresets = React.useCallback(async () => {
    if (!target) return;
    setBusy(true);
    try {
      const drafts = buildPresetTestCasesForTarget(target, schema).map((draft) => ({
        ...draft,
        applicationId: backend.applicationId,
      }));
      let saved: TestCaseDraft[];
      if (client) {
        try {
          saved = await client.batch(drafts);
          setDraftBackendUnavailable(false);
          setPersistenceWarning(undefined);
        } catch (error) {
          saved = drafts.map((draft) => createLocalTestCaseDraft(draft));
          setDraftBackendUnavailable(true);
          setPersistenceWarning(formatError(error));
        }
      } else {
        saved = drafts.map((draft) => createLocalTestCaseDraft(draft));
        setDraftBackendUnavailable(true);
        setPersistenceWarning('后端草稿未接入');
      }
      for (const item of saved) store.upsertCase(item);
      setWorkbenchError(undefined);
    } catch (error) {
      setWorkbenchError(formatError(error));
    } finally {
      setBusy(false);
    }
  }, [backend.applicationId, client, schema, store, target]);

  const removeCase = React.useCallback(async () => {
    if (!target || !activeCase) return;
    setBusy(true);
    try {
      if (client) {
        try {
          await client.remove(activeCase.caseId);
          setDraftBackendUnavailable(false);
          setPersistenceWarning(undefined);
        } catch (error) {
          setDraftBackendUnavailable(true);
          setPersistenceWarning(formatError(error));
        }
      } else {
        setDraftBackendUnavailable(true);
        setPersistenceWarning('后端草稿未接入');
      }
      store.removeCase(target.id, activeCase.caseId);
      setWorkbenchError(undefined);
    } catch (error) {
      setWorkbenchError(formatError(error));
    } finally {
      setBusy(false);
    }
  }, [activeCase, client, store, target]);

  const runOne = React.useCallback(
    async (testCase: TestCaseDraft) => {
      setBusy(true);
      try {
        const storage = getPluginStorageAccess(context);
        const result = isApiTestCaseContent(testCase.content)
          ? await runApiTestCase(testCase, {
              remoteExecutor: storage.filesystem?.executeFile
                ? { executeFile: storage.filesystem.executeFile }
                : undefined,
            })
          : await runPageTestCase(testCase, {
              root: previewRef.current ?? undefined,
            });
        store.setResult(testCase.caseId, result);
        const localUpdated = updateCaseLocally(testCase, { lastRun: result });
        store.upsertCase(localUpdated);
        if (client) {
          try {
            const updated = await client.update(testCase.caseId, { lastRun: result });
            store.upsertCase(updated);
            setDraftBackendUnavailable(false);
            setPersistenceWarning(undefined);
          } catch (error) {
            setDraftBackendUnavailable(true);
            setPersistenceWarning(formatError(error));
          }
        } else {
          setDraftBackendUnavailable(true);
          setPersistenceWarning('后端草稿未接入');
        }
        setWorkbenchError(undefined);
      } catch (error) {
        setWorkbenchError(formatError(error));
      } finally {
        setBusy(false);
      }
    },
    [client, context, store],
  );

  const runEnabled = React.useCallback(async () => {
    for (const testCase of cases.filter((item) => item.enabled)) {
      await runOne(testCase);
    }
  }, [cases, runOne]);

  const reloadCases = React.useCallback(() => {
    if (!target) return;
    loadedCaseTargetsRef.current.delete(target.id);
    failedCaseTargetsRef.current.delete(target.id);
    store.setCaseLoadState(target.id, 'idle');
    setPersistenceWarning(undefined);
    setWorkbenchError(undefined);
    setReloadCasesEpoch((value) => value + 1);
  }, [store, target]);

  const stats = React.useMemo(() => makeCaseStats(cases), [cases]);
  const showPersistenceWarning = !client || draftBackendUnavailable;
  const caseLoadState = target ? (state.caseLoadStateByTarget[target.id] ?? 'idle') : 'idle';
  const isLoadingCases = caseLoadState === 'loading';

  if (!target) {
    return <div className="test-center-workbench-empty">请先在左侧选择页面或接口文件</div>;
  }

  return (
    <div className="test-center-workbench">
      <div className="test-center-case-column">
        <div className="test-center-section-header">
          <div>
            <div className="test-center-section-title">{target.name}</div>
            <div className="test-center-muted">
              {target.path ? `${target.path} · ` : ''}
              {stats.enabled}/{stats.total} 个启用用例
            </div>
          </div>
          <div className="test-center-actions">
            <button
              type="button"
              className="test-center-icon-action"
              title="新增用例"
              aria-label="新增用例"
              disabled={busy}
              onClick={() => setCreateDialogOpen(true)}
            >
              <FilePlus2 size={14} />
            </button>
            <button
              type="button"
              className="test-center-icon-action"
              title="生成启发用例"
              aria-label="生成启发用例"
              disabled={busy}
              onClick={() => void createPresets()}
            >
              <Sparkles size={14} />
            </button>
            <button
              type="button"
              className="test-center-icon-action"
              title="批量执行启用用例"
              aria-label="批量执行启用用例"
              disabled={busy}
              onClick={() => void runEnabled()}
            >
              <PlaySquare size={14} />
            </button>
            <button
              type="button"
              className="test-center-icon-action"
              title="刷新草稿用例"
              aria-label="刷新草稿用例"
              disabled={busy || isLoadingCases}
              onClick={() => reloadCases()}
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        {createDialogOpen ? (
          <div className="test-center-dialog-backdrop" role="presentation">
            <div
              className="test-center-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="新增用例"
            >
              <div className="test-center-dialog-header">
                <strong>新增用例</strong>
                <button
                  type="button"
                  className="test-center-icon-action"
                  title="关闭"
                  aria-label="关闭新增用例"
                  onClick={() => setCreateDialogOpen(false)}
                >
                  <X size={14} />
                </button>
              </div>
              <label className="test-center-form-field">
                <span>名称</span>
                <input value={createName} onChange={(event) => setCreateName(event.target.value)} />
              </label>
              <div className="test-center-form-field">
                <span>模板</span>
                <div className="test-center-template-list">
                  {getTemplatesForTarget(target).map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      className={`test-center-template-item${
                        createTemplateId === template.id ? ' is-active' : ''
                      }`}
                      onClick={() => {
                        setCreateTemplateId(template.id);
                        if (!createName.trim()) setCreateName(template.label);
                      }}
                    >
                      <strong>{template.label}</strong>
                      <span>{template.description}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="test-center-form-field">
                <span>标签</span>
                <input
                  value={createTags}
                  onChange={(event) => setCreateTags(event.target.value)}
                  placeholder="manual, smoke"
                />
              </label>
              <label className="test-center-checkbox">
                <input
                  type="checkbox"
                  checked={createEnabled}
                  onChange={(event) => setCreateEnabled(event.target.checked)}
                />
                启用
              </label>
              <div className="test-center-dialog-actions">
                <button type="button" onClick={() => setCreateDialogOpen(false)}>
                  取消
                </button>
                <button
                  type="button"
                  disabled={busy || !createName.trim()}
                  onClick={() => void createCase()}
                >
                  创建
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {showPersistenceWarning ? (
          <div className="test-center-warning">
            后端草稿未接入，当前用例仅保存在本次会话，可继续生成和执行。
            {persistenceWarning ? <span> {persistenceWarning}</span> : null}
          </div>
        ) : null}
        {workbenchError ? <div className="test-center-error">{workbenchError}</div> : null}
        {isLoadingCases ? <div className="test-center-empty">正在加载用例...</div> : null}

        <div className="test-center-case-list">
          {cases.map((testCase) => {
            const result = state.resultsByCaseId[testCase.caseId] ?? testCase.lastRun;
            return (
              <button
                key={testCase.caseId}
                type="button"
                className={`test-center-case-item${testCase.caseId === activeCase?.caseId ? ' is-active' : ''}`}
                onClick={() => store.setActiveCase(testCase.targetFileId, testCase.caseId)}
              >
                <span className="test-center-case-name">{testCase.name}</span>
                <span className="test-center-case-meta">
                  {testCase.source}
                  <span className={resultClass(result)}>{statusText(result)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="test-center-detail-column">
        {activeCase ? (
          <>
            <div className="test-center-editor-toolbar">
              <label className="test-center-inline-field">
                名称
                <input value={name} onChange={(event) => setName(event.target.value)} />
              </label>
              <label className="test-center-checkbox">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(event) => setEnabled(event.target.checked)}
                />
                启用
              </label>
              <label className="test-center-inline-field">
                标签
                <input value={tags} onChange={(event) => setTags(event.target.value)} />
              </label>
              <button
                type="button"
                className="test-center-icon-action"
                title="保存用例"
                aria-label="保存用例"
                disabled={busy}
                onClick={() => void saveActiveCase()}
              >
                <Save size={14} />
              </button>
              <button
                type="button"
                className="test-center-icon-action"
                title="执行当前用例"
                aria-label="执行当前用例"
                disabled={busy}
                onClick={() => void runOne(activeCase)}
              >
                <Play size={14} />
              </button>
              <button
                type="button"
                className="test-center-icon-action"
                title="删除当前用例"
                aria-label="删除当前用例"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('确定删除当前测试用例吗？')) {
                    void removeCase();
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>

            <div className="test-center-detail-grid">
              <section className="test-center-card">
                <div className="test-center-card-title">用例 JSON</div>
                <textarea value={jsonText} onChange={(event) => setJsonText(event.target.value)} />
              </section>
              <section className="test-center-card">
                <div className="test-center-card-title">
                  执行结果
                  <span className={resultClass(activeResult)}>{statusText(activeResult)}</span>
                </div>
                <div className="test-center-result-list">
                  {(activeResult?.assertionResults ?? []).map((item, index) => (
                    <div key={`${item.name}-${index}`} className="test-center-assertion-row">
                      <CheckCircle2 size={14} />
                      <span>{item.name}</span>
                      <strong>{item.passed ? '通过' : '失败'}</strong>
                    </div>
                  ))}
                  {activeResult?.error ? (
                    <div className="test-center-error">{activeResult.error}</div>
                  ) : null}
                  {!activeResult ? <div className="test-center-empty">暂无执行结果</div> : null}
                </div>
              </section>
              <section className="test-center-card">
                <div className="test-center-card-title">请求日志</div>
                <pre>{JSON.stringify(activeResult?.requestLogs ?? [], null, 2)}</pre>
              </section>
              <section className="test-center-card">
                <div className="test-center-card-title">页面运行预览</div>
                <SchemaPreview schema={schema} previewRef={previewRef} />
              </section>
            </div>
          </>
        ) : (
          <div className="test-center-workbench-empty">
            当前文件暂无用例，可以新增或生成启发用例。
          </div>
        )}
      </div>
    </div>
  );
}
