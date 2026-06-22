import React from 'react';
import {
  getPluginBackendAccess,
  getPluginStorageAccess,
  type PluginContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import { CheckCircle2, FilePlus2, Play, PlaySquare, Save, Sparkles, Trash2 } from 'lucide-react';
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

function buildDefaultCase(target: TestTargetFile, applicationId?: string): TestCaseDraftInput {
  const base = {
    applicationId,
    targetFileId: target.id,
    targetFileType: target.fileType,
    targetPath: target.path,
    enabled: true,
    source: 'manual' as const,
    tags: ['manual'],
  };
  if (target.fileType === 'api') {
    return {
      ...base,
      name: '新建接口用例',
      content: {
        kind: 'api',
        executionMode: 'sandbox',
        method: 'GET',
        path: target.path,
        query: { page: 1, pageSize: 10 },
        expected: { status: 200 },
        assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
        sandbox: { seedData: [] },
      },
    };
  }
  return {
    ...base,
    name: '新建页面用例',
    content: {
      kind: 'page',
      mockParams: {},
      mockApiRoutes: [],
      steps: [
        { type: 'assertVisible', locator: { css: '[data-shenbi-node-id]' }, name: '页面节点可见' },
      ],
    },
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
      store.setLoading({ loadingCases: false });
      return;
    }
    if (loadedCaseTargetsRef.current.has(targetId) || failedCaseTargetsRef.current.has(targetId)) {
      return;
    }
    loadedCaseTargetsRef.current.add(targetId);
    let disposed = false;
    setWorkbenchError(undefined);
    setPersistenceWarning(undefined);
    setDraftBackendUnavailable(false);
    store.setLoading({ loadingCases: true });
    void client
      .list({ applicationId: backend.applicationId, targetFileId: targetId })
      .then((items) => {
        if (!disposed) store.setCases(targetId, items);
      })
      .catch((error) => {
        if (!disposed) {
          failedCaseTargetsRef.current.add(targetId);
          setDraftBackendUnavailable(true);
          setPersistenceWarning(formatError(error));
        }
      })
      .finally(() => {
        if (!disposed) store.setLoading({ loadingCases: false });
      });
    return () => {
      disposed = true;
    };
  }, [backend.applicationId, client, store, target]);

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
      const input = buildDefaultCase(target, backend.applicationId);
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
      setWorkbenchError(undefined);
    } catch (error) {
      setWorkbenchError(formatError(error));
    } finally {
      setBusy(false);
    }
  }, [backend.applicationId, client, store, target]);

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

  const stats = React.useMemo(() => makeCaseStats(cases), [cases]);
  const showPersistenceWarning = !client || draftBackendUnavailable;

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
            <button type="button" disabled={busy} onClick={() => void createCase()}>
              <FilePlus2 size={14} />
              新增
            </button>
            <button type="button" disabled={busy} onClick={() => void createPresets()}>
              <Sparkles size={14} />
              启发用例
            </button>
            <button type="button" disabled={busy} onClick={() => void runEnabled()}>
              <PlaySquare size={14} />
              批量执行
            </button>
          </div>
        </div>

        {showPersistenceWarning ? (
          <div className="test-center-warning">
            后端草稿未接入，当前用例仅保存在本次会话，可继续生成和执行。
            {persistenceWarning ? <span> {persistenceWarning}</span> : null}
          </div>
        ) : null}
        {workbenchError ? <div className="test-center-error">{workbenchError}</div> : null}
        {state.loadingCases ? <div className="test-center-empty">正在加载用例...</div> : null}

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
              <button type="button" disabled={busy} onClick={() => void saveActiveCase()}>
                <Save size={14} />
                保存
              </button>
              <button type="button" disabled={busy} onClick={() => void runOne(activeCase)}>
                <Play size={14} />
                执行
              </button>
              <button type="button" disabled={busy} onClick={() => void removeCase()}>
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
