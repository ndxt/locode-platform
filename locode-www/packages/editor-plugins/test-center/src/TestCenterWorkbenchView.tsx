import React from 'react';
import { Popconfirm } from 'antd';
import {
  getPluginStorageAccess,
  type PluginContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { MonacoContent } from '@shenbi/monaco-tools';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import {
  gatewayApiStaticCheckCategories,
  type GatewayApiStaticCheckCategory,
} from '../../../schema/contracts/gateway/static-validation';
import {
  CheckCircle2,
  Copy,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Play,
  PlaySquare,
  Save,
  Trash2,
  Wand2,
  XCircle,
} from 'lucide-react';
import { buildCaseStats } from './file-tree';
import {
  loadEmbeddedTestCases,
  saveTestCaseStatsForTarget,
  saveEmbeddedTestCases,
} from './storage';
import { executeTestCase } from './test-case-executor';
import type { TestCenterStore } from './test-center-store';
import { useTestCenterState } from './test-center-store';
import type {
  TestCaseDraft,
  TestCaseDraftInput,
  TestCaseStats,
  TestAssertionResult,
  TestCaseContent,
  TestRunResult,
  TestTargetFile,
  ApiTestCaseContent,
  ApiStaticTestCaseContent,
  TestAssertion,
} from './types';
import {
  isApiStaticTestCaseContent,
  isApiTestCaseContent,
} from './types';

interface TestCenterWorkbenchViewProps {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
  store: TestCenterStore;
}

type JsonPanelId = 'input' | 'actual';
type LayoutResizeKind = 'case-width' | 'top-height' | 'io-left';
type AssertionDisplayStatus = 'passed' | 'failed' | 'pending';

interface AssertionDisplayRow {
  id?: string | undefined;
  name: string;
  target?: string | undefined;
  operator?: TestAssertion['operator'] | undefined;
  expected?: unknown | undefined;
  actual?: unknown | undefined;
  message?: string | undefined;
  status: AssertionDisplayStatus;
}

interface TestCaseTypeMeta {
  label: '动态检查' | '静态检查';
  className: 'is-dynamic' | 'is-static';
}

interface LayoutResizeState {
  kind: LayoutResizeKind;
  pointerId: number;
  startX: number;
  startY: number;
  startCaseColumnWidth: number;
  startTopHeight: number;
  startIoLeftRatio: number;
  workbenchWidth: number;
  containerWidth: number;
  containerHeight: number;
  ioWidth: number;
}

const CASE_COLUMN_WIDTH_DEFAULT = 340;
const CASE_COLUMN_WIDTH_MIN = 260;
const CASE_COLUMN_WIDTH_MAX = 520;
const DETAIL_COLUMN_MIN_WIDTH = 720;
const TOP_HEIGHT_DEFAULT = 220;
const TOP_HEIGHT_MIN = 150;
const IO_LEFT_RATIO_DEFAULT = 0.5;
const IO_PANE_MIN_WIDTH = 280;
const ASSERTION_HEIGHT_MIN = 160;
const LAYOUT_FALLBACK_WIDTH = 1200;
const LAYOUT_FALLBACK_HEIGHT = 760;
const STATIC_CHECK_LABELS: Record<GatewayApiStaticCheckCategory, string> = {
  graph: '图结构',
  ports: '端口连线',
  'control-flow': '控制流',
  'node-config': '节点配置',
  expressions: '表达式引用',
};

function clampNumber(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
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

function createEmptyCaseStats(): TestCaseStats {
  return {
    total: 0,
    enabled: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    notRun: 0,
  };
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function executionModeText(testCase: TestCaseDraft | undefined): string {
  if (!testCase) return '';
  if (testCase.content.kind === 'api') {
    return testCase.content.executionMode === 'remoteDebug'
      ? '执行模式：真实 Debug'
      : '执行模式：Sandbox 本地模拟';
  }
  if (testCase.content.kind === 'api-static') {
    return '执行模式：静态结构检查';
  }
  return '执行模式：页面 DOM 预览';
}

function assertionOperatorText(operator: TestAssertionResult['operator']): string {
  switch (operator) {
    case 'equals':
      return '值相等';
    case 'notEquals':
      return '值不相等';
    case 'contains':
      return '包含';
    case 'exists':
      return '字段存在';
    case 'notExists':
      return '字段不存在';
    case 'gt':
      return '大于';
    case 'gte':
      return '大于等于';
    case 'lt':
      return '小于';
    case 'lte':
      return '小于等于';
    case 'matches':
      return '正则匹配';
    case 'typeOf':
      return '类型正确';
    default:
      return '校验';
  }
}

function formatDisplayValue(value: unknown): string {
  if (value === undefined) return '-';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function isStructuredDisplayValue(value: unknown): boolean {
  return Boolean(value) && typeof value === 'object';
}

function formatJson(value: unknown): string {
  if (value === undefined) return '';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function formatLogTime(timestamp: string | undefined): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function getLatestRequestLog(result: TestRunResult | undefined) {
  if (!result?.requestLogs.length) return undefined;
  return result.requestLogs[result.requestLogs.length - 1];
}

function getActualResponse(result: TestRunResult | undefined): unknown {
  if (!result) return undefined;
  if (result.snapshot !== undefined) return result.snapshot;
  return getLatestRequestLog(result)?.response;
}

function getPassRateText(result: TestRunResult | undefined): string {
  if (!result) return '-';
  const total = result.assertionResults.length;
  if (!total) return result.status === 'passed' ? '无断言' : '0%';
  const passed = result.assertionResults.filter((item) => item.passed).length;
  return `${Math.round((passed / total) * 100)}%`;
}

function getExecutionTime(result: TestRunResult | undefined): string {
  const latestLog = result?.logs[result.logs.length - 1];
  if (!latestLog?.timestamp) return '-';
  const date = new Date(latestLog.timestamp);
  if (Number.isNaN(date.getTime())) return latestLog.timestamp;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function buildAssertionDisplayRows(
  result: TestRunResult | undefined,
  assertions: TestAssertion[] | undefined,
): AssertionDisplayRow[] {
  if (result) {
    return result.assertionResults.map((item) => ({
      ...item,
      status: item.passed ? 'passed' : 'failed',
    }));
  }
  return (assertions ?? []).map((item, index) => ({
    id: item.id,
    name: item.name ?? item.target ?? `assertion-${index + 1}`,
    target: item.target,
    operator: item.operator,
    expected: item.expected,
    actual: undefined,
    status: 'pending',
  }));
}

function assertionStatusText(status: AssertionDisplayStatus): string {
  if (status === 'passed') return '通过';
  if (status === 'failed') return '失败';
  return '未执行';
}

function getCaseTypeMeta(content: TestCaseContent): TestCaseTypeMeta {
  if (content.kind === 'api-static' || content.kind === 'page-static') {
    return { label: '静态检查', className: 'is-static' };
  }
  return { label: '动态检查', className: 'is-dynamic' };
}

function renderAssertionValue(value: unknown): React.ReactNode {
  if (value === undefined) return '-';
  if (isStructuredDisplayValue(value)) {
    return <pre className="test-center-inline-json">{formatJson(value)}</pre>;
  }
  return formatDisplayValue(value);
}

function isBodyInputMethod(method: ApiTestCaseContent['method'] | undefined): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function buildApiInputJson(content: ApiTestCaseContent): unknown {
  if (content.steps?.length || content.cleanupSteps?.length) {
    return {
      steps: content.steps ?? [],
      cleanupSteps: content.cleanupSteps ?? [],
    };
  }
  return isBodyInputMethod(content.method) ? (content.body ?? {}) : (content.query ?? {});
}

function buildStaticInputJson(content: ApiStaticTestCaseContent): unknown {
  return {
    validatorVersion: content.validatorVersion ?? 1,
    checks: content.checks?.length ? content.checks : gatewayApiStaticCheckCategories,
  };
}

function buildStaticAssertions(content: ApiStaticTestCaseContent): TestAssertion[] {
  const checks = content.checks?.length ? content.checks : gatewayApiStaticCheckCategories;
  return checks.map((check) => ({
    target: check,
    name: STATIC_CHECK_LABELS[check],
    operator: 'equals',
    expected: '无错误',
  }));
}

function applyApiInputJson(content: ApiTestCaseContent, input: unknown): ApiTestCaseContent {
  if (content.steps?.length || content.cleanupSteps?.length) {
    if (!isRecord(input)) {
      throw new Error('生命周期输入 JSON 必须是对象');
    }
    return {
      ...content,
      steps: Array.isArray(input.steps) ? input.steps : [],
      cleanupSteps: Array.isArray(input.cleanupSteps) ? input.cleanupSteps : [],
    };
  }
  if (isBodyInputMethod(content.method)) {
    return {
      ...content,
      body: input,
    };
  }
  if (!isRecord(input)) {
    throw new Error('GET 输入参数 JSON 必须是对象');
  }
  return {
    ...content,
    query: input,
  };
}

function applyStaticInputJson(
  content: ApiStaticTestCaseContent,
  input: unknown,
): ApiStaticTestCaseContent {
  if (!isRecord(input)) {
    throw new Error('静态检查输入 JSON 必须是对象');
  }
  const checks = Array.isArray(input.checks)
    ? input.checks.filter((item): item is GatewayApiStaticCheckCategory =>
        gatewayApiStaticCheckCategories.includes(item),
      )
    : content.checks;
  return {
    ...content,
    validatorVersion: 1,
    ...(checks?.length ? { checks } : {}),
  };
}

function isApiLikeTestCaseContent(
  content: TestCaseContent,
): content is ApiTestCaseContent | ApiStaticTestCaseContent {
  return isApiTestCaseContent(content) || isApiStaticTestCaseContent(content);
}

function parseJsonText(text: string, label: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${label} JSON 格式错误：${formatError(error)}`);
  }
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
  const targetSnapshot = React.useMemo<TestTargetFile | undefined>(() => {
    if (!target) return undefined;
    return {
      id: target.id,
      name: target.name,
      fileType: target.fileType,
      ...(target.path ? { path: target.path } : {}),
    };
  }, [target?.fileType, target?.id, target?.name, target?.path]);
  const cases = target ? (state.casesByTarget[target.id] ?? []) : [];
  const activeCaseId = target ? state.activeCaseIdByTarget[target.id] : undefined;
  const activeCase = cases.find((item) => item.caseId === activeCaseId) ?? cases[0];
  const activeResult = activeCase
    ? (state.resultsByCaseId[activeCase.caseId] ?? activeCase.lastRun)
    : undefined;
  const activeIsApiCase = activeCase ? isApiLikeTestCaseContent(activeCase.content) : false;
  const [name, setName] = React.useState('');
  const [enabled, setEnabled] = React.useState(true);
  const [tags, setTags] = React.useState('');
  const [jsonText, setJsonText] = React.useState('');
  const [apiInputJsonText, setApiInputJsonText] = React.useState('');
  const [expandedJsonPanel, setExpandedJsonPanel] = React.useState<JsonPanelId | undefined>();
  const [caseColumnWidth, setCaseColumnWidth] = React.useState(CASE_COLUMN_WIDTH_DEFAULT);
  const [topHeight, setTopHeight] = React.useState(TOP_HEIGHT_DEFAULT);
  const [ioLeftRatio, setIoLeftRatio] = React.useState(IO_LEFT_RATIO_DEFAULT);
  const [layoutResize, setLayoutResize] = React.useState<LayoutResizeState | undefined>();
  const [schema, setSchema] = React.useState<PageSchema | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [fileBatchRunning, setFileBatchRunning] = React.useState(false);
  const [fileBatchCaseId, setFileBatchCaseId] = React.useState<string | undefined>();
  const [globalRunPrepareVersion, setGlobalRunPrepareVersion] = React.useState(0);
  const [workbenchError, setWorkbenchError] = React.useState<string | undefined>();

  const previewRef = React.useRef<HTMLDivElement | null>(null);
  const workbenchRef = React.useRef<HTMLDivElement | null>(null);
  const detailLayoutRef = React.useRef<HTMLDivElement | null>(null);
  const ioRowRef = React.useRef<HTMLDivElement | null>(null);
  const loadCasesRequestSeqRef = React.useRef(0);
  const globalRunCaseRef = React.useRef<string | undefined>(undefined);
  const globalRunClearedTargetRef = React.useRef<string | undefined>(undefined);
  const globalRunPreparingTargetRef = React.useRef<string | undefined>(undefined);
  const latestCasesRef = React.useRef<TestCaseDraft[]>([]);
  const runOneRef = React.useRef<
    ((testCase: TestCaseDraft) => Promise<TestRunResult | undefined>) | undefined
  >(undefined);

  React.useEffect(() => {
    latestCasesRef.current = cases;
  }, [cases]);
  const apiAssertions =
    activeCase && isApiTestCaseContent(activeCase.content)
      ? activeCase.content.assertions
      : activeCase && isApiStaticTestCaseContent(activeCase.content)
        ? buildStaticAssertions(activeCase.content)
        : undefined;
  const actualResponse = getActualResponse(activeResult);
  const latestRequestLog = getLatestRequestLog(activeResult);
  const assertionRows = React.useMemo(
    () => buildAssertionDisplayRows(activeResult, apiAssertions),
    [activeResult, apiAssertions],
  );
  const assertionCount = assertionRows.length;
  const responseTime = latestRequestLog?.duration ?? activeResult?.duration;
  const actualResponseJsonText = React.useMemo(() => formatJson(actualResponse), [actualResponse]);
  const expandedJsonValue =
    expandedJsonPanel === 'input'
      ? apiInputJsonText
      : expandedJsonPanel === 'actual'
        ? actualResponseJsonText
        : '';
  const expandedJsonTitle =
    expandedJsonPanel === 'input'
      ? '输入参数（JSON）'
      : expandedJsonPanel === 'actual'
        ? '实际输出 Actual'
        : '';
  const expandedJsonReadOnly = expandedJsonPanel === 'actual';

  const setJsonPanelValue = React.useCallback((panel: JsonPanelId, value: string) => {
    if (panel === 'input') {
      setApiInputJsonText(value);
    }
  }, []);

  const formatJsonPanel = React.useCallback(
    (panel: JsonPanelId, value: string) => {
      try {
        setJsonPanelValue(panel, formatJson(JSON.parse(value || '{}')));
        setWorkbenchError(undefined);
      } catch (error) {
        setWorkbenchError(`格式化失败：${formatError(error)}`);
      }
    },
    [setJsonPanelValue],
  );

  const copyJsonPanel = React.useCallback((value: string) => {
    void navigator.clipboard?.writeText(value).catch((error) => {
      setWorkbenchError(`复制失败：${formatError(error)}`);
    });
  }, []);

  const workbenchStyle = React.useMemo(
    () =>
      ({
        '--test-center-case-width': `${caseColumnWidth}px`,
      }) as React.CSSProperties,
    [caseColumnWidth],
  );

  const detailLayoutStyle = React.useMemo(
    () =>
      ({
        '--test-center-top-height': `${topHeight}px`,
        '--test-center-io-left': `${Math.round(ioLeftRatio * 1000) / 10}%`,
      }) as React.CSSProperties,
    [ioLeftRatio, topHeight],
  );

  const startLayoutResize = React.useCallback(
    (kind: LayoutResizeKind) => (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      const workbenchRect = workbenchRef.current?.getBoundingClientRect();
      const containerRect = detailLayoutRef.current?.getBoundingClientRect();
      const ioRowRect = ioRowRef.current?.getBoundingClientRect();
      setLayoutResize({
        kind,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startCaseColumnWidth: caseColumnWidth,
        startTopHeight: topHeight,
        startIoLeftRatio: ioLeftRatio,
        workbenchWidth:
          workbenchRect && workbenchRect.width > 0 ? workbenchRect.width : LAYOUT_FALLBACK_WIDTH,
        containerWidth:
          containerRect && containerRect.width > 0 ? containerRect.width : LAYOUT_FALLBACK_WIDTH,
        containerHeight:
          containerRect && containerRect.height > 0 ? containerRect.height : LAYOUT_FALLBACK_HEIGHT,
        ioWidth:
          ioRowRect && ioRowRect.width > 0
            ? ioRowRect.width
            : containerRect && containerRect.width > 0
              ? containerRect.width
              : LAYOUT_FALLBACK_WIDTH,
      });
    },
    [caseColumnWidth, ioLeftRatio, topHeight],
  );

  const moveLayoutResize = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!layoutResize || event.pointerId !== layoutResize.pointerId) return;
      event.preventDefault();
      if (layoutResize.kind === 'case-width') {
        const maxCaseWidth = Math.max(
          CASE_COLUMN_WIDTH_MIN,
          Math.min(CASE_COLUMN_WIDTH_MAX, layoutResize.workbenchWidth - DETAIL_COLUMN_MIN_WIDTH),
        );
        setCaseColumnWidth(
          clampNumber(
            layoutResize.startCaseColumnWidth + event.clientX - layoutResize.startX,
            CASE_COLUMN_WIDTH_MIN,
            maxCaseWidth,
          ),
        );
        return;
      }
      if (layoutResize.kind === 'top-height') {
        const lowerMinHeight = ASSERTION_HEIGHT_MIN + 12;
        const maxTopHeight = Math.max(
          TOP_HEIGHT_MIN,
          layoutResize.containerHeight - lowerMinHeight,
        );
        setTopHeight(
          clampNumber(
            layoutResize.startTopHeight + event.clientY - layoutResize.startY,
            TOP_HEIGHT_MIN,
            maxTopHeight,
          ),
        );
        return;
      }
      if (layoutResize.kind === 'io-left') {
        const ioWidth = Math.max(layoutResize.ioWidth, IO_PANE_MIN_WIDTH * 2);
        const leftWidth = clampNumber(
          layoutResize.startIoLeftRatio * ioWidth + event.clientX - layoutResize.startX,
          IO_PANE_MIN_WIDTH,
          ioWidth - IO_PANE_MIN_WIDTH,
        );
        setIoLeftRatio(leftWidth / ioWidth);
        return;
      }
    },
    [layoutResize],
  );

  const finishLayoutResize = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    setLayoutResize(undefined);
  }, []);

  React.useEffect(() => {
    if (!layoutResize) return undefined;

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    const isHorizontal = layoutResize.kind === 'top-height';
    document.body.style.cursor = isHorizontal ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';

    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
    };
  }, [layoutResize]);

  React.useEffect(() => {
    if (tabTargetFileId && state.selectedTargetId !== tabTargetFileId) {
      store.selectTarget(tabTargetFileId);
    }
  }, [state.selectedTargetId, store, tabTargetFileId]);

  React.useEffect(() => {
    if (!targetSnapshot) return;
    const targetId = targetSnapshot.id;
    const requestSeq = (loadCasesRequestSeqRef.current += 1);
    let disposed = false;
    setWorkbenchError(undefined);
    store.setCaseLoadState(targetId, 'loading');
    void loadEmbeddedTestCases(context, targetSnapshot)
      .then((items) => {
        if (disposed || requestSeq !== loadCasesRequestSeqRef.current) return;
        store.setCases(targetId, items);
        const nextStats =
          buildCaseStats(items, store.getState().resultsByCaseId)[targetId] ??
          createEmptyCaseStats();
        store.setCaseStats(targetId, nextStats);
        void saveTestCaseStatsForTarget(context, targetSnapshot, nextStats).catch(() => undefined);
      })
      .catch((error) => {
        if (disposed || requestSeq !== loadCasesRequestSeqRef.current) return;
        store.setCaseLoadState(targetId, 'failed');
        setWorkbenchError(`加载用例失败：${formatError(error)}`);
      });
    return () => {
      disposed = true;
    };
  }, [context, store, targetSnapshot]);

  React.useEffect(() => {
    if (!targetSnapshot) {
      setSchema(undefined);
      return;
    }
    let disposed = false;
    void loadSchema(context, targetSnapshot).then((value) => {
      if (!disposed) setSchema(value);
    });
    return () => {
      disposed = true;
    };
  }, [context, targetSnapshot]);

  React.useEffect(() => {
    if (!activeCase) {
      setName('');
      setEnabled(true);
      setTags('');
      setJsonText('');
      setApiInputJsonText('');
      return;
    }
    setName(activeCase.name);
    setEnabled(activeCase.enabled);
    setTags(activeCase.tags.join(', '));
    setJsonText(JSON.stringify(activeCase.content, null, 2));
    setExpandedJsonPanel(undefined);
    if (isApiTestCaseContent(activeCase.content)) {
      setApiInputJsonText(formatJson(buildApiInputJson(activeCase.content)));
    } else if (isApiStaticTestCaseContent(activeCase.content)) {
      setApiInputJsonText(formatJson(buildStaticInputJson(activeCase.content)));
    } else {
      setApiInputJsonText('');
    }
  }, [activeCase]);

  const persistCases = React.useCallback(
    async (nextCases: TestCaseDraft[]): Promise<TestCaseDraft[]> => {
      if (!target) return [];
      const saved = await saveEmbeddedTestCases(context, target, nextCases);
      store.setCases(target.id, saved);
      const nextStats =
        buildCaseStats(saved, store.getState().resultsByCaseId)[target.id] ??
        createEmptyCaseStats();
      store.setCaseStats(target.id, nextStats);
      void saveTestCaseStatsForTarget(context, target, nextStats).catch(() => undefined);
      return saved;
    },
    [context, store, target],
  );

  const clearCurrentTargetRunResults = React.useCallback(async () => {
    if (!target) return [];
    const clearedCases = store.clearTargetRunResults(target.id);
    if (clearedCases.length === 0) return [];
    return persistCases(clearedCases);
  }, [persistCases, store, target]);

  const saveActiveCase = React.useCallback(async () => {
    if (!target || !activeCase) return;
    let content: TestCaseContent;
    try {
      if (isApiTestCaseContent(activeCase.content)) {
        const input = parseJsonText(apiInputJsonText, '输入') as unknown;
        content = applyApiInputJson(activeCase.content, input);
      } else if (isApiStaticTestCaseContent(activeCase.content)) {
        const input = parseJsonText(apiInputJsonText, '输入') as unknown;
        content = applyStaticInputJson(activeCase.content, input);
      } else {
        content = JSON.parse(jsonText) as TestCaseDraft['content'];
      }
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
      const savedCase = updateCaseLocally(activeCase, patch);
      await persistCases(
        cases.map((item) => (item.caseId === activeCase.caseId ? savedCase : item)),
      );
      store.setActiveCase(target.id, savedCase.caseId);
      setWorkbenchError(undefined);
    } catch (error) {
      setWorkbenchError(`保存失败，未写入后台：${formatError(error)}`);
    } finally {
      setBusy(false);
    }
  }, [
    activeCase,
    apiInputJsonText,
    cases,
    enabled,
    jsonText,
    name,
    persistCases,
    store,
    tags,
    target,
  ]);

  const removeCase = React.useCallback(
    async (caseId: string | undefined) => {
      if (!target || !caseId) return;
      setBusy(true);
      try {
        await persistCases(cases.filter((item) => item.caseId !== caseId));
        setWorkbenchError(undefined);
      } catch (error) {
        setWorkbenchError(`保存失败，未写入后台：${formatError(error)}`);
      } finally {
        setBusy(false);
      }
    },
    [cases, persistCases, target],
  );

  const runOne = React.useCallback(
    async (testCase: TestCaseDraft) => {
      if (!target) return undefined;
      setBusy(true);
      try {
        const result = await executeTestCase({
          context,
          testCase,
          previewRoot: previewRef.current ?? undefined,
        });
        store.setResult(testCase.caseId, result);
        const localUpdated = updateCaseLocally(testCase, { lastRun: result });
        const currentCases = store.getState().casesByTarget[target.id] ?? cases;
        await persistCases(
          currentCases.map((item) => (item.caseId === testCase.caseId ? localUpdated : item)),
        );
        setWorkbenchError(undefined);
        return result;
      } catch (error) {
        setWorkbenchError(`执行或保存结果失败：${formatError(error)}`);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [cases, context, persistCases, store, target],
  );

  const runEnabled = React.useCallback(async () => {
    if (fileBatchRunning) return;
    setFileBatchRunning(true);
    setWorkbenchError(undefined);
    try {
      const clearedCases = await clearCurrentTargetRunResults();
      const enabledCases = clearedCases.filter((item) => item.enabled);
      for (const testCase of enabledCases) {
        store.setActiveCase(testCase.targetFileId, testCase.caseId);
        setFileBatchCaseId(testCase.caseId);
        await runOne(testCase);
      }
    } catch (error) {
      setWorkbenchError(`执行或清理结果失败：${formatError(error)}`);
    } finally {
      setFileBatchCaseId(undefined);
      setFileBatchRunning(false);
    }
  }, [clearCurrentTargetRunResults, fileBatchRunning, runOne, store]);

  React.useEffect(() => {
    runOneRef.current = runOne;
  }, [runOne]);

  const stats = React.useMemo(
    () =>
      target
        ? (buildCaseStats(cases, state.resultsByCaseId)[target.id] ?? createEmptyCaseStats())
        : createEmptyCaseStats(),
    [cases, state.resultsByCaseId, target],
  );
  const caseLoadState = target ? (state.caseLoadStateByTarget[target.id] ?? 'idle') : 'idle';
  const isLoadingCases = caseLoadState === 'loading';
  const globalRunStatus = state.globalRun.status;
  const globalRunId = state.globalRun.runId;
  const globalRunCurrentTargetId = state.globalRun.currentTargetId;
  const globalRunCompletedCount = state.globalRun.completedCaseIds.length;

  React.useEffect(() => {
    if (!target || caseLoadState !== 'loaded') return;
    if (
      globalRunStatus !== 'running' &&
      globalRunStatus !== 'paused' &&
      globalRunStatus !== 'stopping'
    ) {
      return;
    }
    if (!store.getState().globalRun.targetIds.includes(target.id)) return;
    store.syncGlobalRunTargetTotal(
      target.id,
      latestCasesRef.current.filter((item) => item.enabled).length,
    );
  }, [caseLoadState, cases, globalRunId, globalRunStatus, store, target]);

  React.useEffect(() => {
    if (!target || caseLoadState !== 'loaded') return undefined;
    if (globalRunStatus !== 'running' || globalRunCurrentTargetId !== target.id) {
      return undefined;
    }
    const targetId = target.id;
    const targetRunKey = `${globalRunId}:${targetId}`;
    if (globalRunClearedTargetRef.current !== targetRunKey) {
      if (globalRunPreparingTargetRef.current === targetRunKey) return undefined;
      globalRunPreparingTargetRef.current = targetRunKey;
      void (async () => {
        try {
          await clearCurrentTargetRunResults();
          const latest = store.getState().globalRun;
          if (
            latest.runId === globalRunId &&
            latest.currentTargetId === targetId &&
            latest.status === 'running'
          ) {
            globalRunClearedTargetRef.current = targetRunKey;
            setGlobalRunPrepareVersion((version) => version + 1);
          }
        } catch (error) {
          setWorkbenchError(`清理旧结果失败：${formatError(error)}`);
          const latest = store.getState().globalRun;
          if (latest.runId === globalRunId && latest.currentTargetId === targetId) {
            store.finishGlobalRun('stopped');
          }
        } finally {
          if (globalRunPreparingTargetRef.current === targetRunKey) {
            globalRunPreparingTargetRef.current = undefined;
          }
        }
      })();
      return undefined;
    }
    const enabledCases = latestCasesRef.current.filter((item) => item.enabled);
    const latest = store.getState().globalRun;
    const completed = new Set(latest.completedCaseIds);
    const nextCase = enabledCases.find((item) => {
      const key = `${targetId}:${item.caseId}`;
      return !completed.has(key) && !completed.has(item.caseId);
    });

    if (!nextCase) {
      store.completeGlobalRunTarget(targetId);
      return undefined;
    }

    const runKey = `${globalRunId}:${targetId}:${nextCase.caseId}`;
    if (globalRunCaseRef.current === runKey) return undefined;

    globalRunCaseRef.current = runKey;
    void (async () => {
      try {
        store.setActiveCase(targetId, nextCase.caseId);
        store.setGlobalRunCurrentCase(targetId, nextCase.caseId);
        const result = await runOneRef.current?.(nextCase);
        const afterCase = store.getState().globalRun;
        if (
          afterCase.runId === globalRunId &&
          afterCase.currentTargetId === targetId &&
          (afterCase.status === 'running' ||
            afterCase.status === 'paused' ||
            afterCase.status === 'stopping')
        ) {
          globalRunCaseRef.current = undefined;
          store.completeGlobalRunCase(`${targetId}:${nextCase.caseId}`, result?.status ?? 'failed');
          if (afterCase.status === 'stopping') {
            store.finishGlobalRun('stopped');
          }
        }
      } finally {
        if (globalRunCaseRef.current === runKey) {
          globalRunCaseRef.current = undefined;
        }
      }
    })();
    return undefined;
  }, [
    caseLoadState,
    clearCurrentTargetRunResults,
    globalRunCompletedCount,
    globalRunCurrentTargetId,
    globalRunId,
    globalRunPrepareVersion,
    globalRunStatus,
    store,
    target,
  ]);

  if (!target) {
    return <div className="test-center-workbench-empty">请先在左侧选择页面或接口文件</div>;
  }

  return (
    <div
      ref={workbenchRef}
      className={`test-center-workbench${layoutResize ? ' test-center-workbench--resizing' : ''}`}
      style={workbenchStyle}
    >
      <div className="test-center-case-column">
        <div className="test-center-section-header">
          <div>
            <div className="test-center-section-title">{target.name}</div>
            <div className="test-center-muted">
              {target.path ? `${target.path} · ` : ''}
              {stats.total} 个用例 · {stats.enabled} 启用 · {stats.passed} 通过 · {stats.failed}{' '}
              失败 · {stats.notRun} 未执行
            </div>
          </div>
          <div className="test-center-actions">
            <button
              type="button"
              className="test-center-icon-action"
              title={fileBatchRunning ? '正在批量执行...' : '批量执行启用用例'}
              aria-label="批量执行启用用例"
              disabled={busy || fileBatchRunning}
              onClick={() => void runEnabled()}
            >
              {fileBatchRunning ? (
                <LoaderCircle size={14} className="test-center-spin-icon" />
              ) : (
                <PlaySquare size={14} />
              )}
            </button>
          </div>
        </div>

        {workbenchError ? <div className="test-center-error">{workbenchError}</div> : null}
        {isLoadingCases ? <div className="test-center-empty">正在加载用例...</div> : null}

        <div className="test-center-case-list">
          {cases.map((testCase) => {
            const result = state.resultsByCaseId[testCase.caseId] ?? testCase.lastRun;
            const caseTypeMeta = getCaseTypeMeta(testCase.content);
            const isFileBatchCaseRunning = fileBatchCaseId === testCase.caseId;
            return (
              <div
                key={testCase.caseId}
                className={`test-center-case-item${testCase.caseId === activeCase?.caseId ? ' is-active' : ''}${isFileBatchCaseRunning ? ' is-running' : ''}`}
              >
                <button
                  type="button"
                  className="test-center-case-main"
                  onClick={() => store.setActiveCase(testCase.targetFileId, testCase.caseId)}
                >
                  <span className="test-center-case-heading">
                    <span className="test-center-case-name">{testCase.name}</span>
                    <span className={`test-center-case-type-badge ${caseTypeMeta.className}`}>
                      {caseTypeMeta.label}
                    </span>
                  </span>
                  <span className="test-center-case-meta">
                    {testCase.source}
                    {isFileBatchCaseRunning ? (
                      <span className="test-center-case-running">
                        <LoaderCircle size={12} className="test-center-spin-icon" />
                        执行中
                      </span>
                    ) : null}
                    <span className={resultClass(result)}>{statusText(result)}</span>
                  </span>
                </button>
                <Popconfirm
                  title={`删除测试用例「${testCase.name}」？`}
                  okText="删除"
                  cancelText="取消"
                  placement="topRight"
                  disabled={busy}
                  onConfirm={() => void removeCase(testCase.caseId)}
                >
                  <button
                    type="button"
                    className="test-center-case-delete"
                    title="删除用例"
                    aria-label={`删除用例 ${testCase.name}`}
                    disabled={busy || fileBatchRunning}
                  >
                    <Trash2 size={13} />
                  </button>
                </Popconfirm>
              </div>
            );
          })}
        </div>
      </div>

      <div
        className="test-center-layout-resizer test-center-layout-resizer--vertical test-center-workbench-resizer"
        role="separator"
        aria-label="调整用例目录宽度"
        aria-orientation="vertical"
        tabIndex={0}
        onPointerDown={startLayoutResize('case-width')}
        onPointerMove={moveLayoutResize}
        onPointerUp={finishLayoutResize}
        onPointerCancel={finishLayoutResize}
      />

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
              <Popconfirm
                title={`删除测试用例「${activeCase.name}」？`}
                okText="删除"
                cancelText="取消"
                placement="bottomRight"
                disabled={busy}
                onConfirm={() => void removeCase(activeCase.caseId)}
              >
                <button
                  type="button"
                  className="test-center-icon-action"
                  title="删除当前用例"
                  aria-label="删除当前用例"
                  disabled={busy}
                >
                  <Trash2 size={14} />
                </button>
              </Popconfirm>
              <div className={`test-center-run-summary ${resultClass(activeResult)}`}>
                <span className="test-center-run-summary-status">
                  {activeResult?.status === 'passed' ? (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  ) : activeResult?.status === 'failed' ? (
                    <XCircle size={16} aria-hidden="true" />
                  ) : (
                    <PlaySquare size={16} aria-hidden="true" />
                  )}
                  <strong>{statusText(activeResult)}</strong>
                </span>
                <span>{getPassRateText(activeResult)}</span>
                <span>{assertionCount} 断言</span>
                <span>{responseTime === undefined ? '-' : `${responseTime} ms`}</span>
                <span>
                  {activeResult?.duration === undefined ? '-' : `${activeResult.duration} ms`}
                </span>
                <span>{getExecutionTime(activeResult)}</span>
                {activeCase ? <span>{executionModeText(activeCase)}</span> : null}
              </div>
            </div>

            <div
              ref={detailLayoutRef}
              className={`test-center-detail-grid${
                layoutResize ? ' test-center-detail-grid--resizing' : ''
              }${activeIsApiCase ? ' test-center-detail-grid--details-open' : ''}`}
              style={detailLayoutStyle}
            >
              {activeIsApiCase ? (
                <>
                  <div ref={ioRowRef} className="test-center-io-row">
                    <section className="test-center-card test-center-input-card">
                      <div className="test-center-card-title">
                        <span>输入参数（JSON）</span>
                        <span className="test-center-json-actions">
                          <button
                            type="button"
                            title="格式化"
                            aria-label="格式化输入参数"
                            onClick={() => formatJsonPanel('input', apiInputJsonText)}
                          >
                            <Wand2 size={14} />
                          </button>
                          <button
                            type="button"
                            title="复制"
                            aria-label="复制输入参数"
                            onClick={() => copyJsonPanel(apiInputJsonText)}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            title="全屏"
                            aria-label="全屏查看输入参数"
                            onClick={() => setExpandedJsonPanel('input')}
                          >
                            <Maximize2 size={14} />
                          </button>
                        </span>
                      </div>
                      <MonacoContent
                        value={apiInputJsonText}
                        language="json"
                        height="100%"
                        wordWrap="on"
                        className="test-center-json-editor"
                        onChange={setApiInputJsonText}
                      />
                    </section>
                    <div
                      className="test-center-layout-resizer test-center-layout-resizer--vertical"
                      role="separator"
                      aria-label="调整输入和输出宽度"
                      aria-orientation="vertical"
                      tabIndex={0}
                      onPointerDown={startLayoutResize('io-left')}
                      onPointerMove={moveLayoutResize}
                      onPointerUp={finishLayoutResize}
                      onPointerCancel={finishLayoutResize}
                    />
                    <section className="test-center-card test-center-actual-card">
                      <div className="test-center-card-title">
                        <span>实际输出 Actual</span>
                        <span className="test-center-json-actions">
                          <button
                            type="button"
                            title="复制"
                            aria-label="复制实际输出"
                            disabled={actualResponse === undefined}
                            onClick={() => copyJsonPanel(actualResponseJsonText)}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            title="全屏"
                            aria-label="全屏查看实际输出"
                            disabled={actualResponse === undefined}
                            onClick={() => setExpandedJsonPanel('actual')}
                          >
                            <Maximize2 size={14} />
                          </button>
                        </span>
                      </div>
                      {actualResponse === undefined ? (
                        <div className="test-center-empty test-center-json-empty">
                          暂无实际结果，请先执行用例
                        </div>
                      ) : (
                        <MonacoContent
                          value={actualResponseJsonText}
                          language="json"
                          height="100%"
                          wordWrap="on"
                          readOnly
                          className="test-center-json-editor"
                        />
                      )}
                    </section>
                  </div>
                  <div
                    className="test-center-layout-resizer test-center-layout-resizer--horizontal"
                    role="separator"
                    aria-label="调整输入输出区域高度"
                    aria-orientation="horizontal"
                    tabIndex={0}
                    onPointerDown={startLayoutResize('top-height')}
                    onPointerMove={moveLayoutResize}
                    onPointerUp={finishLayoutResize}
                    onPointerCancel={finishLayoutResize}
                  />
                  <section className="test-center-card test-center-card-wide test-center-assertion-card is-open">
                    <div className="test-center-card-title">
                      <span>断言明细</span>
                    </div>
                    <div className="test-center-assertion-content">
                      <div className="test-center-assertion-table" aria-label="断言结果列表">
                        <div className="test-center-assertion-table-head">
                          <span>字段路径</span>
                          <span>规则</span>
                          <span>预期</span>
                          <span>实际</span>
                          <span>断言结果</span>
                        </div>
                        {assertionRows.map((item, index) => (
                          <div
                            key={`${item.name}-${index}`}
                            className={`test-center-assertion-table-row${
                              item.status === 'failed'
                                ? ' is-failed'
                                : item.status === 'pending'
                                  ? ' is-pending'
                                  : ''
                            }`}
                          >
                            <span title={item.target ?? item.name}>{item.target ?? item.name}</span>
                            <span>{assertionOperatorText(item.operator)}</span>
                            <span title={formatDisplayValue(item.expected)}>
                              {renderAssertionValue(item.expected)}
                            </span>
                            <span title={formatDisplayValue(item.actual)}>
                              {item.status === 'pending' ? '-' : renderAssertionValue(item.actual)}
                            </span>
                            <strong title={item.message}>
                              {item.status === 'passed' ? (
                                <CheckCircle2 size={14} aria-hidden="true" />
                              ) : item.status === 'failed' ? (
                                <XCircle size={14} aria-hidden="true" />
                              ) : (
                                <PlaySquare size={14} aria-hidden="true" />
                              )}
                              {assertionStatusText(item.status)}
                            </strong>
                            {item.status === 'failed' && item.message ? (
                              <div className="test-center-assertion-message">{item.message}</div>
                            ) : null}
                          </div>
                        ))}
                        {!assertionRows.length ? (
                          <div className="test-center-empty">暂无断言明细</div>
                        ) : null}
                      </div>
                      <div className="test-center-run-log-card">
                        <div className="test-center-run-log-title">运行日志</div>
                        <div className="test-center-run-log-table" aria-label="运行日志列表">
                          <div className="test-center-run-log-head">
                            <span>时间</span>
                            <span>级别</span>
                            <span>日志内容</span>
                          </div>
                          {activeResult?.logs.length ? (
                            activeResult.logs.map((item, index) => (
                              <div
                                key={`${item.timestamp}-${index}`}
                                className="test-center-run-log-row"
                              >
                                <span>{formatLogTime(item.timestamp)}</span>
                                <span className={`test-center-log-level is-${item.level}`}>
                                  {item.level}
                                </span>
                                <span>{item.message}</span>
                              </div>
                            ))
                          ) : (
                            <div className="test-center-empty">暂无运行日志</div>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>
                </>
              ) : (
                <>
                  <section className="test-center-card">
                    <div className="test-center-card-title">
                      请求日志
                      {activeCase ? (
                        <span className="test-center-muted">{executionModeText(activeCase)}</span>
                      ) : null}
                    </div>
                    <pre>{JSON.stringify(activeResult?.requestLogs ?? [], null, 2)}</pre>
                  </section>
                  <section className="test-center-card">
                    <div className="test-center-card-title">页面运行预览</div>
                    <SchemaPreview schema={schema} previewRef={previewRef} />
                  </section>
                </>
              )}
            </div>
          </>
        ) : (
          <div className="test-center-workbench-empty">
            当前文件暂无用例，可以新增或生成启发用例。
          </div>
        )}
      </div>
      {expandedJsonPanel ? (
        <div className="test-center-json-dialog-backdrop">
          <div
            className="test-center-json-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={expandedJsonTitle}
          >
            <div className="test-center-json-dialog-header">
              <strong>{expandedJsonTitle}</strong>
              <button
                type="button"
                className="test-center-icon-action"
                title="退出全屏"
                aria-label="退出全屏"
                onClick={() => setExpandedJsonPanel(undefined)}
              >
                <Minimize2 size={14} />
              </button>
            </div>
            <MonacoContent
              value={expandedJsonValue}
              language="json"
              height="calc(100vh - 156px)"
              wordWrap="on"
              readOnly={expandedJsonReadOnly}
              className="test-center-json-editor"
              {...(!expandedJsonReadOnly && expandedJsonPanel
                ? { onChange: (value: string) => setJsonPanelValue(expandedJsonPanel, value) }
                : {})}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
