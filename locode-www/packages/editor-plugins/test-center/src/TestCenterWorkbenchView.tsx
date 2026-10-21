import { useDisplayMessageState } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { normalizeSavedTestArtifact } from '@local/claude-code-agent-core/browser';
import {
  getPluginBackendAccess,
  getPluginStorageAccess,
  type PluginContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { MonacoContent } from '@shenbi/monaco-tools';
import {
  gatewayApiStaticCheckCategories,
  pageStaticCheckCategories,
  type PageSchema,
  type SchemaNode,
} from '@shenbi/schema';
import {
  CheckCircle2,
  Copy,
  FilePlus2,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Play,
  PlaySquare,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { executeTestCase } from './test-case-executor';
import { buildCaseStats } from './file-tree';
import { buildPresetTestCasesForTarget } from './presets';
import {
  createEmbeddedTestCaseDraft,
  loadEmbeddedTestTarget,
  refreshSavedTestCaseStats,
  saveTestCaseStatsForTarget,
  saveEmbeddedTestCases,
} from './storage';
import type { TestCenterStore } from './test-center-store';
import { useTestCenterState } from './test-center-store';
import type {
  TestCaseDraft,
  TestCaseDraftInput,
  TestCaseStats,
  TestAssertionResult,
  TestAssertion,
  TestCaseContent,
  TestRunResult,
  TestTargetFile,
  ApiTestCaseContent,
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
  defaultCaseName: string;
  description: string;
}

type JsonPanelId = 'input' | 'expected' | 'actual';
type LayoutResizeKind = 'case-width' | 'top-height' | 'compare-left' | 'assertion-height';

interface LayoutResizeState {
  kind: LayoutResizeKind;
  pointerId: number;
  startX: number;
  startY: number;
  startCaseColumnWidth: number;
  startTopHeight: number;
  startCompareLeftRatio: number;
  startAssertionHeight: number;
  workbenchWidth: number;
  containerWidth: number;
  containerHeight: number;
  compareWidth: number;
}

const CASE_COLUMN_WIDTH_DEFAULT = 340;
const CASE_COLUMN_WIDTH_MIN = 260;
const CASE_COLUMN_WIDTH_MAX = 520;
const DETAIL_COLUMN_MIN_WIDTH = 720;
const TOP_HEIGHT_DEFAULT = 220;
const TOP_HEIGHT_MIN = 150;
const COMPARE_LEFT_RATIO_DEFAULT = 0.5;
const COMPARE_PANE_MIN_WIDTH = 280;
const ASSERTION_HEIGHT_DEFAULT = 220;
const ASSERTION_HEIGHT_MIN = 120;
const LAYOUT_FALLBACK_WIDTH = 1200;
const LAYOUT_FALLBACK_HEIGHT = 760;
const LAYOUT_RESIZER_SIZE = 12;
const ASSERTION_HEADER_HEIGHT = 40;
const COMPARE_CARD_MIN_HEIGHT = 180;

function clampNumber(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

const API_CASE_TEMPLATES: TestCaseTemplate[] = [
  {
    id: 'api-normal-query',
    defaultCaseName: '正常查询',
    get label() {
      return i18n.t('templates.apiQuery', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.apiQueryDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'api-pagination',
    defaultCaseName: '分页查询',
    get label() {
      return i18n.t('templates.apiPagination', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.apiPaginationDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'api-sort',
    defaultCaseName: '排序查询',
    get label() {
      return i18n.t('templates.apiSort', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.apiSortDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'api-missing-required',
    defaultCaseName: '参数缺失',
    get label() {
      return i18n.t('templates.apiMissingRequired', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.apiMissingRequiredDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'api-create',
    defaultCaseName: '创建事务',
    get label() {
      return i18n.t('templates.apiCreate', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.apiCreateDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'api-update',
    defaultCaseName: '更新事务',
    get label() {
      return i18n.t('templates.apiUpdate', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.apiUpdateDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'api-delete',
    defaultCaseName: '删除事务',
    get label() {
      return i18n.t('templates.apiDelete', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.apiDeleteDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'api-empty',
    defaultCaseName: '自定义空白',
    get label() {
      return i18n.t('templates.empty', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.apiEmptyDescription', { ns: 'pluginTestCenter' });
    },
  },
];

const PAGE_CASE_TEMPLATES: TestCaseTemplate[] = [
  {
    id: 'page-button-click',
    defaultCaseName: '按钮点击',
    get label() {
      return i18n.t('templates.pageClick', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.pageClickDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'page-form-validation',
    defaultCaseName: '表单校验',
    get label() {
      return i18n.t('templates.pageValidation', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.pageValidationDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'page-table-page-sort',
    defaultCaseName: '表格分页/排序',
    get label() {
      return i18n.t('templates.pageTable', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.pageTableDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'page-modal-drawer',
    defaultCaseName: '弹框/抽屉',
    get label() {
      return i18n.t('templates.pageOverlay', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.pageOverlayDescription', { ns: 'pluginTestCenter' });
    },
  },
  {
    id: 'page-empty',
    defaultCaseName: '自定义空白',
    get label() {
      return i18n.t('templates.empty', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('templates.pageEmptyDescription', { ns: 'pluginTestCenter' });
    },
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isPageSchema(value: unknown): value is PageSchema {
  return isRecord(value) && 'body' in value;
}

function statusText(result: TestRunResult | undefined) {
  if (!result) return i18n.t('status.notRun', { ns: 'pluginTestCenter' });
  if (result.status === 'passed') return i18n.t('status.passed', { ns: 'pluginTestCenter' });
  if (result.status === 'failed') return i18n.t('status.failed', { ns: 'pluginTestCenter' });
  return i18n.t('status.skipped', { ns: 'pluginTestCenter' });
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
      assertions: [
        { target: 'status', operator: 'equals' as const, expected: 200 },
        { target: '$.code', operator: 'equals' as const, expected: 0 },
      ],
      sandbox: { seedData: [] },
    };
    const contentByTemplate: Record<string, TestCaseDraftInput['content']> = {
      'api-normal-query': {
        ...queryBase,
        query: { page: 1, pageSize: 10 },
        expected: {
          status: 200,
          response: { code: 0, data: { list: [], total: 0, page: 1, pageSize: 10 } },
        },
        assertions: [
          ...queryBase.assertions,
          { target: '$.data.list', operator: 'typeOf' as const, expected: 'array' },
          { target: '$.data.total', operator: 'typeOf' as const, expected: 'number' },
        ],
      },
      'api-pagination': {
        ...queryBase,
        query: { page: 1, pageSize: 10 },
        expected: {
          status: 200,
          template: 'standardList',
          response: { code: 0, data: { list: [], total: 0, page: 1, pageSize: 10 } },
        },
        assertions: [
          ...queryBase.assertions,
          { target: '$.data.list', operator: 'typeOf' as const, expected: 'array' },
          { target: '$.data.page', operator: 'typeOf' as const, expected: 'number' },
        ],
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
        body: { id: '1' },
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
        <div>{i18n.t('preview.table', { ns: 'pluginTestCenter' })}</div>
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
  useCurrentLocale();
  return (
    <div className="test-center-preview-surface" ref={previewRef}>
      {schema ? (
        renderNode(schema.body)
      ) : (
        <div className="test-center-empty">
          {i18n.t('empty.pagePreview', { ns: 'pluginTestCenter' })}
        </div>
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
  if (testCase.content.kind === 'api-static') {
    return i18n.t('execution.apiStatic', { ns: 'pluginTestCenter' });
  }
  if (testCase.content.kind === 'page-static') {
    return i18n.t('execution.pageStatic', { ns: 'pluginTestCenter' });
  }
  if (testCase.content.kind === 'api') {
    return testCase.content.executionMode === 'remoteDebug'
      ? i18n.t('execution.debug', { ns: 'pluginTestCenter' })
      : i18n.t('execution.sandbox', { ns: 'pluginTestCenter' });
  }
  return i18n.t('execution.page', { ns: 'pluginTestCenter' });
}

function assertionOperatorText(operator: TestAssertionResult['operator']): string {
  switch (operator) {
    case 'equals':
      return i18n.t('assertions.equals', { ns: 'pluginTestCenter' });
    case 'notEquals':
      return i18n.t('assertions.notEquals', { ns: 'pluginTestCenter' });
    case 'contains':
      return i18n.t('assertions.contains', { ns: 'pluginTestCenter' });
    case 'exists':
      return i18n.t('assertions.exists', { ns: 'pluginTestCenter' });
    case 'notExists':
      return i18n.t('assertions.notExists', { ns: 'pluginTestCenter' });
    case 'gt':
      return i18n.t('assertions.greaterThan', { ns: 'pluginTestCenter' });
    case 'gte':
      return i18n.t('assertions.greaterOrEqual', { ns: 'pluginTestCenter' });
    case 'lt':
      return i18n.t('assertions.lessThan', { ns: 'pluginTestCenter' });
    case 'lte':
      return i18n.t('assertions.lessOrEqual', { ns: 'pluginTestCenter' });
    case 'matches':
      return i18n.t('assertions.regex', { ns: 'pluginTestCenter' });
    case 'typeOf':
      return i18n.t('assertions.type', { ns: 'pluginTestCenter' });
    default:
      return i18n.t('assertions.validate', { ns: 'pluginTestCenter' });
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

function formatJson(value: unknown): string {
  if (value === undefined) return '';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function getLatestRequestLog(result: TestRunResult | undefined) {
  if (!result?.requestLogs.length) return undefined;
  return result.requestLogs[result.requestLogs.length - 1];
}

function getActualResponse(
  result: TestRunResult | undefined,
  content: TestCaseContent | undefined,
): unknown {
  if (!result) return undefined;
  if (content?.kind === 'api' && content.steps?.length) return result.snapshot;
  if (result.snapshot !== undefined) return result.snapshot;
  return getLatestRequestLog(result)?.response;
}

function executionErrorText(error: string): string {
  switch (error) {
    case 'lifecycle step failed':
      return i18n.t('errors.mainRequestFailed', { ns: 'pluginTestCenter' });
    case 'cleanup failed':
      return i18n.t('errors.cleanupFailed', { ns: 'pluginTestCenter' });
    case 'lifecycle step failed; cleanup failed':
      return i18n.t('errors.mainAndCleanupFailed', { ns: 'pluginTestCenter' });
    default:
      return error;
  }
}

function collectComparableJsonPaths(
  value: unknown,
  prefix = '$',
  output = new Map<string, string>(),
) {
  if (Array.isArray(value)) {
    if (!value.length) output.set(prefix, '[]');
    value.forEach((item, index) => collectComparableJsonPaths(item, `${prefix}[${index}]`, output));
    return output;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (!entries.length) output.set(prefix, '{}');
    for (const [key, item] of entries) {
      collectComparableJsonPaths(item, `${prefix}.${key}`, output);
    }
    return output;
  }
  output.set(prefix, formatDisplayValue(value));
  return output;
}

function buildJsonCompareSummary(expected: unknown, actual: unknown) {
  if (expected === undefined) {
    return { matched: 0, different: 0, missing: 0, extra: 0 };
  }
  const expectedPaths = collectComparableJsonPaths(expected);
  const actualPaths =
    actual === undefined ? new Map<string, string>() : collectComparableJsonPaths(actual);
  let matched = 0;
  let different = 0;
  let missing = 0;
  for (const [path, expectedValue] of expectedPaths) {
    if (!actualPaths.has(path)) {
      missing += 1;
    } else if (actualPaths.get(path) === expectedValue) {
      matched += 1;
    } else {
      different += 1;
    }
  }
  let extra = 0;
  for (const path of actualPaths.keys()) {
    if (!expectedPaths.has(path)) extra += 1;
  }
  return { matched, different, missing, extra };
}

type AssertionDisplayRow = Omit<TestAssertionResult, 'passed'> & {
  status: 'pending' | 'passed' | 'failed';
};

function getCaseTypeMeta(content: TestCaseContent) {
  return {
    label: i18n.t(`caseType.${content.kind}`, { ns: 'pluginTestCenter' }),
    className:
      content.kind === 'api-static' || content.kind === 'page-static' ? 'is-static' : 'is-dynamic',
  };
}

function sourceText(source: TestCaseDraft['source']): string {
  return i18n.t(`source.${source}`, { ns: 'pluginTestCenter' });
}

/** A read-only view of configured checks; never creates a TestRunResult or writes to the store. */
function buildAssertionDisplayRows(
  content: TestCaseContent | undefined,
  result: TestRunResult | undefined,
): AssertionDisplayRow[] {
  if (result)
    return result.assertionResults.map((item) => ({
      ...item,
      status: item.passed ? 'passed' : 'failed',
    }));
  if (!content) return [];
  if (content.kind === 'api-static' || content.kind === 'page-static') {
    const categories =
      content.kind === 'api-static' ? gatewayApiStaticCheckCategories : pageStaticCheckCategories;
    const checks = content.checks?.length ? content.checks : categories;
    return checks
      .filter((check) => (categories as readonly string[]).includes(check))
      .map((check) => ({
        name: i18n.t(`checks.${content.kind}.${check}`, { ns: 'pluginTestCenter' }),
        target: check,
        operator: 'equals',
        expected: i18n.t('checks.noErrors', { ns: 'pluginTestCenter' }),
        status: 'pending',
      }));
  }
  if (content.kind === 'page') {
    return (content.steps ?? []).map((step) => ({
      id: step.id,
      name: step.name ?? step.type,
      target: step.locator?.nodeId ?? step.locator?.css ?? step.locator?.text ?? step.type,
      expected: step.expected ?? step.value,
      status: 'pending',
    }));
  }
  const assertions: TestAssertion[] = content.steps?.length
    ? [...content.steps, ...(content.cleanupSteps ?? [])].flatMap((step) => step.assertions ?? [])
    : (content.assertions ?? []);
  return assertions.map((item) => ({
    id: item.id,
    name: item.name ?? item.target,
    target: item.target,
    operator: item.operator,
    expected: item.expected,
    status: 'pending',
  }));
}

function renderAssertionValue(value: unknown): React.ReactNode {
  return value !== null && typeof value === 'object' ? (
    <pre className="test-center-inline-json">{formatJson(value)}</pre>
  ) : (
    formatDisplayValue(value)
  );
}

function formatLogTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function getPassRateText(result: TestRunResult | undefined): string {
  if (!result) return '-';
  const total = result.assertionResults.length;
  if (!total)
    return result.status === 'passed'
      ? i18n.t('assertions.none', { ns: 'pluginTestCenter' })
      : '0%';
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

function isBodyInputMethod(method: ApiTestCaseContent['method'] | undefined): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function buildApiInputJson(content: ApiTestCaseContent): unknown {
  if (content.steps?.length || content.cleanupSteps?.length) {
    return { steps: content.steps ?? [], cleanupSteps: content.cleanupSteps ?? [] };
  }
  return isBodyInputMethod(content.method) ? (content.body ?? {}) : (content.query ?? {});
}

function applyApiInputJson(content: ApiTestCaseContent, input: unknown): ApiTestCaseContent {
  if (content.steps?.length || content.cleanupSteps?.length) {
    if (!isRecord(input))
      throw createDisplayError(() => i18n.t('errors.lifecycleObject', { ns: 'pluginTestCenter' }));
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
    throw createDisplayError(() => i18n.t('errors.getObject', { ns: 'pluginTestCenter' }));
  }
  return {
    ...content,
    query: input,
  };
}

function parseJsonText(text: string, label: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw createDisplayError(() =>
      i18n.t('errors.json', { ns: 'pluginTestCenter', label: label, message: formatError(error) }),
    );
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
  useCurrentLocale();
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
  const activeIsApiCase = activeCase ? isApiTestCaseContent(activeCase.content) : false;
  const activeIsApiLifecycle =
    activeCase?.content.kind === 'api' && Boolean(activeCase.content.steps?.length);
  const activeIsPageCase = activeCase?.content.kind === 'page';
  const activeIsStaticCase =
    activeCase?.content.kind === 'api-static' || activeCase?.content.kind === 'page-static';
  const backend = React.useMemo(() => getPluginBackendAccess(context), [context]);
  const [name, setName] = React.useState('');
  const [enabled, setEnabled] = React.useState(true);
  const [tags, setTags] = React.useState('');
  const [jsonText, setJsonText] = React.useState('');
  const [apiInputJsonText, setApiInputJsonText] = React.useState('');
  const [apiExpectedJsonText, setApiExpectedJsonText] = React.useState('');
  const [resultDetailsOpen, setResultDetailsOpen] = React.useState(false);
  const [expandedJsonPanel, setExpandedJsonPanel] = React.useState<JsonPanelId | undefined>();
  const [caseColumnWidth, setCaseColumnWidth] = React.useState(CASE_COLUMN_WIDTH_DEFAULT);
  const [topHeight, setTopHeight] = React.useState(TOP_HEIGHT_DEFAULT);
  const [compareLeftRatio, setCompareLeftRatio] = React.useState(COMPARE_LEFT_RATIO_DEFAULT);
  const [assertionHeight, setAssertionHeight] = React.useState(ASSERTION_HEIGHT_DEFAULT);
  const [layoutResize, setLayoutResize] = React.useState<LayoutResizeState | undefined>();
  const [schema, setSchema] = React.useState<PageSchema | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [fileBatchRunning, setFileBatchRunning] = React.useState(false);
  const [fileBatchCaseId, setFileBatchCaseId] = React.useState<string | undefined>();
  const [globalRunPrepareVersion, setGlobalRunPrepareVersion] = React.useState(0);
  const [workbenchError, setWorkbenchError] = useDisplayMessageState();
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false);
  const [createName, setCreateName] = React.useState('');
  const [createTemplateId, setCreateTemplateId] = React.useState<TestCaseTemplateId | undefined>();
  const [createEnabled, setCreateEnabled] = React.useState(true);
  const [createTags, setCreateTags] = React.useState('manual');
  const [reloadCasesEpoch, setReloadCasesEpoch] = React.useState(0);
  const previewRef = React.useRef<HTMLDivElement | null>(null);
  const pageRunAbortRef = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => pageRunAbortRef.current?.abort(), []);
  const workbenchRef = React.useRef<HTMLDivElement | null>(null);
  const detailLayoutRef = React.useRef<HTMLDivElement | null>(null);
  const compareCardRef = React.useRef<HTMLElement | null>(null);
  const loadCasesRequestSeqRef = React.useRef(0);
  const schemaTargetIdRef = React.useRef<string | undefined>(undefined);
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
  const savedExpectedResponse =
    activeCase && isApiTestCaseContent(activeCase.content)
      ? activeCase.content.expected?.response
      : undefined;
  const expectedResponse = React.useMemo(() => {
    if (!activeIsApiCase) return undefined;
    if (!apiExpectedJsonText.trim()) return undefined;
    try {
      return JSON.parse(apiExpectedJsonText);
    } catch {
      return savedExpectedResponse;
    }
  }, [activeIsApiCase, apiExpectedJsonText, savedExpectedResponse]);
  const actualResponse = getActualResponse(activeResult, activeCase?.content);
  const latestRequestLog = getLatestRequestLog(activeResult);
  const assertionRows = buildAssertionDisplayRows(activeCase?.content, activeResult);
  const assertionCount = assertionRows.length;
  const responseTime = activeIsApiLifecycle
    ? undefined
    : (latestRequestLog?.duration ?? activeResult?.duration);
  const responseCompareSummary = React.useMemo(
    () => buildJsonCompareSummary(expectedResponse, actualResponse),
    [actualResponse, expectedResponse],
  );
  const actualResponseJsonText = React.useMemo(() => formatJson(actualResponse), [actualResponse]);
  const expandedJsonValue =
    expandedJsonPanel === 'input'
      ? apiInputJsonText
      : expandedJsonPanel === 'expected'
        ? apiExpectedJsonText
        : expandedJsonPanel === 'actual'
          ? actualResponseJsonText
          : '';
  const expandedJsonTitle =
    expandedJsonPanel === 'input'
      ? i18n.t('panels.inputJson', { ns: 'pluginTestCenter' })
      : expandedJsonPanel === 'expected'
        ? i18n.t('panels.expected', { ns: 'pluginTestCenter' })
        : expandedJsonPanel === 'actual'
          ? i18n.t('panels.actual', { ns: 'pluginTestCenter' })
          : '';
  const expandedJsonReadOnly = expandedJsonPanel === 'actual';

  const setJsonPanelValue = React.useCallback((panel: JsonPanelId, value: string) => {
    if (panel === 'input') {
      setApiInputJsonText(value);
    } else if (panel === 'expected') {
      setApiExpectedJsonText(value);
    }
  }, []);

  const formatJsonPanel = React.useCallback(
    (panel: JsonPanelId, value: string) => {
      try {
        setJsonPanelValue(panel, formatJson(JSON.parse(value || '{}')));
        setWorkbenchError('');
      } catch (error) {
        setWorkbenchError(() =>
          i18n.t('errors.format', { ns: 'pluginTestCenter', message: formatError(error) }),
        );
      }
    },
    [setJsonPanelValue],
  );

  const copyJsonPanel = React.useCallback((value: string) => {
    void navigator.clipboard?.writeText(value).catch((error) => {
      setWorkbenchError(() =>
        i18n.t('errors.copy', { ns: 'pluginTestCenter', message: formatError(error) }),
      );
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
        '--test-center-compare-left': compareLeftRatio,
        '--test-center-assertion-height': `${assertionHeight}px`,
      }) as React.CSSProperties,
    [assertionHeight, compareLeftRatio, topHeight],
  );

  const startLayoutResize = React.useCallback(
    (kind: LayoutResizeKind) => (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      const workbenchRect = workbenchRef.current?.getBoundingClientRect();
      const containerRect = detailLayoutRef.current?.getBoundingClientRect();
      const compareRect = compareCardRef.current
        ?.querySelector<HTMLElement>('.test-center-io-compare')
        ?.getBoundingClientRect();
      setLayoutResize({
        kind,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startCaseColumnWidth: caseColumnWidth,
        startTopHeight: topHeight,
        startCompareLeftRatio: compareLeftRatio,
        startAssertionHeight: assertionHeight,
        workbenchWidth:
          workbenchRect && workbenchRect.width > 0 ? workbenchRect.width : LAYOUT_FALLBACK_WIDTH,
        containerWidth:
          containerRect && containerRect.width > 0 ? containerRect.width : LAYOUT_FALLBACK_WIDTH,
        containerHeight:
          containerRect && containerRect.height > 0 ? containerRect.height : LAYOUT_FALLBACK_HEIGHT,
        compareWidth:
          compareRect && compareRect.width > 0
            ? compareRect.width
            : containerRect && containerRect.width > 0
              ? containerRect.width
              : LAYOUT_FALLBACK_WIDTH,
      });
    },
    [assertionHeight, caseColumnWidth, compareLeftRatio, topHeight],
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
        const maxTopHeight = Math.max(
          TOP_HEIGHT_MIN,
          layoutResize.containerHeight -
            COMPARE_CARD_MIN_HEIGHT -
            LAYOUT_RESIZER_SIZE -
            (resultDetailsOpen ? assertionHeight + LAYOUT_RESIZER_SIZE : ASSERTION_HEADER_HEIGHT),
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
      if (layoutResize.kind === 'compare-left') {
        const compareWidth = Math.max(
          layoutResize.compareWidth - LAYOUT_RESIZER_SIZE,
          COMPARE_PANE_MIN_WIDTH * 2,
        );
        const leftWidth = clampNumber(
          layoutResize.startCompareLeftRatio * compareWidth + event.clientX - layoutResize.startX,
          COMPARE_PANE_MIN_WIDTH,
          compareWidth - COMPARE_PANE_MIN_WIDTH,
        );
        setCompareLeftRatio(leftWidth / compareWidth);
        return;
      }
      const maxAssertionHeight = Math.max(
        ASSERTION_HEIGHT_MIN,
        Math.min(
          Math.floor(layoutResize.containerHeight * 0.45),
          layoutResize.containerHeight -
            topHeight -
            COMPARE_CARD_MIN_HEIGHT -
            LAYOUT_RESIZER_SIZE * 2,
        ),
      );
      setAssertionHeight(
        clampNumber(
          layoutResize.startAssertionHeight - (event.clientY - layoutResize.startY),
          ASSERTION_HEIGHT_MIN,
          maxAssertionHeight,
        ),
      );
    },
    [assertionHeight, layoutResize, resultDetailsOpen, topHeight],
  );

  const finishLayoutResize = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    setLayoutResize(undefined);
  }, []);

  React.useEffect(() => {
    if (!layoutResize) return undefined;

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    const isHorizontal =
      layoutResize.kind === 'top-height' || layoutResize.kind === 'assertion-height';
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
    if (!targetSnapshot) {
      setSchema(undefined);
      schemaTargetIdRef.current = undefined;
      return;
    }
    const targetId = targetSnapshot.id;
    if (schemaTargetIdRef.current !== targetId) setSchema(undefined);
    const requestSeq = (loadCasesRequestSeqRef.current += 1);
    let disposed = false;
    setWorkbenchError('');
    store.setCaseLoadState(targetId, 'loading');
    void loadEmbeddedTestTarget(context, targetSnapshot)
      .then(({ cases: items, content }) => {
        if (disposed || requestSeq !== loadCasesRequestSeqRef.current) return;
        schemaTargetIdRef.current = targetId;
        setSchema(targetSnapshot.fileType !== 'api' && isPageSchema(content) ? content : undefined);
        store.setCases(targetId, items, {
          useSavedResults: Boolean(getPluginStorageAccess(context).filesystem?.reloadFile),
        });
        const nextStats = buildCaseStats(items)[targetId] ?? createEmptyCaseStats();
        store.setCaseStats(targetId, nextStats);
      })
      .catch((error) => {
        if (disposed || requestSeq !== loadCasesRequestSeqRef.current) return;
        store.setCaseLoadState(targetId, 'failed');
        setWorkbenchError(() =>
          i18n.t('errors.load', { ns: 'pluginTestCenter', message: formatError(error) }),
        );
      });
    return () => {
      disposed = true;
    };
  }, [context, reloadCasesEpoch, store, targetSnapshot]);

  React.useEffect(() => {
    if (!activeCase) {
      setName('');
      setEnabled(true);
      setTags('');
      setJsonText('');
      setApiInputJsonText('');
      setApiExpectedJsonText('');
      return;
    }
    setName(activeCase.name);
    setEnabled(activeCase.enabled);
    setTags(activeCase.tags.join(', '));
    setJsonText(JSON.stringify(activeCase.content, null, 2));
    setResultDetailsOpen(false);
    setExpandedJsonPanel(undefined);
    if (isApiTestCaseContent(activeCase.content)) {
      setApiInputJsonText(formatJson(buildApiInputJson(activeCase.content)));
      setApiExpectedJsonText(
        activeCase.content.expected?.response === undefined
          ? ''
          : formatJson(activeCase.content.expected.response),
      );
    } else {
      setApiInputJsonText('');
      setApiExpectedJsonText('');
    }
  }, [activeCase]);

  React.useEffect(() => {
    if (!target) return;
    setCreateName(target.fileType === 'api' ? '新建接口用例' : '新建页面用例');
    setCreateTemplateId(getDefaultTemplateId(target));
    setCreateEnabled(true);
    setCreateTags('manual');
  }, [target]);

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
    if (!target || store.getState().caseLoadStateByTarget[target.id] !== 'loaded') return [];
    const clearedCases = store.clearTargetRunResults(target.id);
    if (clearedCases.length === 0) return [];
    return persistCases(clearedCases);
  }, [persistCases, store, target]);

  const saveActiveCase = React.useCallback(async () => {
    if (!target || !activeCase) return;
    let content: TestCaseContent;
    try {
      if (isApiTestCaseContent(activeCase.content)) {
        const input = parseJsonText(
          apiInputJsonText,
          i18n.t('panels.input', { ns: 'pluginTestCenter' }),
        ) as unknown;
        const expectedResponse =
          apiExpectedJsonText.trim() === ''
            ? undefined
            : parseJsonText(
                apiExpectedJsonText,
                i18n.t('panels.expectedLabel', { ns: 'pluginTestCenter' }),
              );
        const nextApiContent = applyApiInputJson(activeCase.content, input);
        content = {
          ...nextApiContent,
          expected: {
            ...nextApiContent.expected,
            ...(expectedResponse === undefined ? {} : { response: expectedResponse }),
          },
        };
        if (expectedResponse === undefined && content.expected) {
          const { response: _response, ...expectedRest } = content.expected;
          content = {
            ...content,
            expected: Object.keys(expectedRest).length ? expectedRest : undefined,
          };
        }
      } else {
        content = JSON.parse(jsonText) as TestCaseDraft['content'];
      }
    } catch (error) {
      setWorkbenchError(() => formatError(error));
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
      setWorkbenchError('');
    } catch (error) {
      setWorkbenchError(() =>
        i18n.t('errors.save', { ns: 'pluginTestCenter', message: formatError(error) }),
      );
    } finally {
      setBusy(false);
    }
  }, [
    activeCase,
    apiExpectedJsonText,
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
      const created = createEmbeddedTestCaseDraft(input);
      await persistCases([...cases, created]);
      store.setActiveCase(target.id, created.caseId);
      setCreateDialogOpen(false);
      setWorkbenchError('');
    } catch (error) {
      setWorkbenchError(() =>
        i18n.t('errors.save', { ns: 'pluginTestCenter', message: formatError(error) }),
      );
    } finally {
      setBusy(false);
    }
  }, [
    backend.applicationId,
    cases,
    createEnabled,
    createName,
    createTags,
    createTemplateId,
    persistCases,
    store,
    target,
  ]);

  const createPresets = React.useCallback(async () => {
    if (!target) return;
    setBusy(true);
    try {
      const drafts = buildPresetTestCasesForTarget(target, schema)
        .map((draft) => ({
          ...draft,
          applicationId: backend.applicationId,
        }))
        .map((draft) => createEmbeddedTestCaseDraft(draft));
      const preservedCases = cases.filter((item) => item.source !== 'preset');
      const saved = await persistCases([...preservedCases, ...drafts]);
      const firstPreset = saved.find((item) =>
        drafts.some((draft) => draft.caseId === item.caseId),
      );
      if (firstPreset) {
        store.setActiveCase(target.id, firstPreset.caseId);
      }
      setWorkbenchError('');
    } catch (error) {
      setWorkbenchError(() =>
        i18n.t('errors.save', { ns: 'pluginTestCenter', message: formatError(error) }),
      );
    } finally {
      setBusy(false);
    }
  }, [backend.applicationId, cases, persistCases, schema, store, target]);

  const removeCase = React.useCallback(async () => {
    if (!target || !activeCase) return;
    setBusy(true);
    try {
      await persistCases(cases.filter((item) => item.caseId !== activeCase.caseId));
      setWorkbenchError('');
    } catch (error) {
      setWorkbenchError(() =>
        i18n.t('errors.save', { ns: 'pluginTestCenter', message: formatError(error) }),
      );
    } finally {
      setBusy(false);
    }
  }, [activeCase, cases, persistCases, target]);

  const runOne = React.useCallback(
    async (testCase: TestCaseDraft) => {
      if (!target || store.getState().caseLoadStateByTarget[target.id] !== 'loaded')
        return undefined;
      setBusy(true);
      let nativeResult: TestRunResult | undefined;
      const pageRunAbort = new AbortController();
      pageRunAbortRef.current = pageRunAbort;
      try {
        const filesystem = getPluginStorageAccess(context).filesystem;
        const before = await filesystem?.readFile(target.id);
        const globalRun = store.getState().globalRun;
        const result = await executeTestCase({
          context,
          testCase,
          previewRoot: previewRef.current ?? undefined,
          ...(target.fileType !== 'api'
            ? {
                pageRuntime: {
                  applicationId: backend.applicationId ?? '',
                  targetFileId: target.id,
                  targetFileType: target.fileType,
                  signal: pageRunAbort.signal,
                },
              }
            : {}),
          ...(globalRun.currentTargetId === target.id &&
          globalRun.currentCaseId === testCase.caseId &&
          backend.applicationId
            ? {
                capture: {
                  applicationId: backend.applicationId,
                  targetFileId: target.id,
                  targetFileType: target.fileType,
                  runId: globalRun.runId,
                  record: (receipt) => {
                    store.recordRuntimeReceipt(target.id, receipt);
                  },
                },
              }
            : {}),
        });
        nativeResult = result;
        const receipts = store.getState().globalRun.runtimeReceipts[target.id] ?? [];
        const receipt = receipts.find(
          (item) => item.caseId === testCase.caseId && item.runId === globalRun.runId,
        );
        if (receipt && context.persistence?.setJSON)
          await context.persistence.setJSON(
            'test-center',
            `run-receipt:${backend.applicationId}:${globalRun.runId}:${target.id}:${testCase.caseId}`,
            receipt,
          );
        store.setResult(testCase.caseId, result);
        const after = await filesystem?.readFile(target.id);
        if (
          JSON.stringify(normalizeSavedTestArtifact(before)) !==
          JSON.stringify(normalizeSavedTestArtifact(after))
        )
          throw new Error(
            i18n.t('errors.savedDefinitionChangedDuringRun', { ns: 'pluginTestCenter' }),
          );
        const localUpdated = { ...testCase, lastRun: result };
        const currentCases = store.getState().casesByTarget[target.id] ?? cases;
        const currentCase = currentCases.find((item) => item.caseId === testCase.caseId);
        if (
          JSON.stringify(normalizeSavedTestArtifact({ tests: [currentCase] })) !==
          JSON.stringify(normalizeSavedTestArtifact({ tests: [testCase] }))
        )
          throw new Error(
            i18n.t('errors.caseDefinitionChangedDuringRun', { ns: 'pluginTestCenter' }),
          );
        await persistCases(
          currentCases.map((item) => (item.caseId === testCase.caseId ? localUpdated : item)),
        );
        setWorkbenchError('');
        return result;
      } catch (error) {
        setWorkbenchError(() =>
          i18n.t('errors.runOrSave', { ns: 'pluginTestCenter', message: formatError(error) }),
        );
        return nativeResult;
      } finally {
        pageRunAbort.abort();
        if (pageRunAbortRef.current === pageRunAbort) pageRunAbortRef.current = null;
        setBusy(false);
      }
    },
    [backend.applicationId, cases, context, persistCases, store, target],
  );

  const runEnabled = React.useCallback(async () => {
    if (fileBatchRunning) return;
    setFileBatchRunning(true);
    setWorkbenchError('');
    try {
      const clearedCases = await clearCurrentTargetRunResults();
      const enabledCases = clearedCases.filter((item) => item.enabled);
      for (const testCase of enabledCases) {
        store.setActiveCase(testCase.targetFileId, testCase.caseId);
        setFileBatchCaseId(testCase.caseId);
        await runOne(testCase);
      }
    } catch (error) {
      setWorkbenchError(() =>
        i18n.t('errors.runOrClear', { ns: 'pluginTestCenter', message: formatError(error) }),
      );
    } finally {
      setFileBatchCaseId(undefined);
      setFileBatchRunning(false);
    }
  }, [clearCurrentTargetRunResults, fileBatchRunning, runOne, store]);

  React.useEffect(() => {
    runOneRef.current = runOne;
  }, [runOne]);

  const reloadCases = React.useCallback(() => {
    if (!target) return;
    store.setCaseLoadState(target.id, 'idle');
    setWorkbenchError('');
    setReloadCasesEpoch((value) => value + 1);
  }, [store, target]);

  const updateSavedStats = React.useCallback(async () => {
    if (!target) return;
    setBusy(true);
    setWorkbenchError('');
    try {
      const loaded = await refreshSavedTestCaseStats(context, target);
      store.setCases(target.id, loaded.cases, { useSavedResults: true });
      store.setCaseStats(target.id, loaded.stats);
      store.setCaseLoadState(target.id, 'loaded');
      setSchema(
        target.fileType !== 'api' && isPageSchema(loaded.content) ? loaded.content : undefined,
      );
    } catch (error) {
      setWorkbenchError(formatError(error));
    } finally {
      setBusy(false);
    }
  }, [context, store, target]);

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
          setWorkbenchError(() =>
            i18n.t('errors.clear', { ns: 'pluginTestCenter', message: formatError(error) }),
          );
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
    return (
      <div className="test-center-workbench-empty">
        {i18n.t('empty.selectTarget', { ns: 'pluginTestCenter' })}
      </div>
    );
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
              {i18n.t('counts.summary', {
                ns: 'pluginTestCenter',
                total: stats.total,
                enabled: stats.enabled,
                passed: stats.passed,
                failed: stats.failed,
                notRun: stats.notRun,
              })}
            </div>
          </div>
          <div className="test-center-actions">
            <button
              type="button"
              className="test-center-icon-action"
              title={i18n.t('actions.addCase', { ns: 'pluginTestCenter' })}
              aria-label={i18n.t('actions.addCase', { ns: 'pluginTestCenter' })}
              disabled={busy}
              onClick={() => setCreateDialogOpen(true)}
            >
              <FilePlus2 size={14} />
            </button>
            <button
              type="button"
              className="test-center-icon-action"
              title={i18n.t('actions.regenerate', { ns: 'pluginTestCenter' })}
              aria-label={i18n.t('actions.regenerate', { ns: 'pluginTestCenter' })}
              disabled={busy}
              onClick={() => void createPresets()}
            >
              <Sparkles size={14} />
            </button>
            <button
              type="button"
              className="test-center-icon-action"
              title={i18n.t('actions.runEnabled', { ns: 'pluginTestCenter' })}
              aria-label={i18n.t('actions.runEnabled', { ns: 'pluginTestCenter' })}
              disabled={busy || fileBatchRunning || caseLoadState !== 'loaded'}
              onClick={() => void runEnabled()}
            >
              {fileBatchRunning ? (
                <LoaderCircle size={14} className="test-center-spin-icon" />
              ) : (
                <PlaySquare size={14} />
              )}
            </button>
            <button
              type="button"
              className="test-center-icon-action"
              title={i18n.t('actions.refreshCases', { ns: 'pluginTestCenter' })}
              aria-label={i18n.t('actions.refreshCases', { ns: 'pluginTestCenter' })}
              disabled={busy || isLoadingCases}
              onClick={() => reloadCases()}
            >
              <RefreshCw size={14} />
            </button>
            {getPluginStorageAccess(context).filesystem?.reloadFile ? (
              <button
                type="button"
                className="test-center-icon-action"
                title={i18n.t('actions.updateSavedStats', { ns: 'pluginTestCenter' })}
                aria-label={i18n.t('actions.updateSavedStats', { ns: 'pluginTestCenter' })}
                disabled={busy || fileBatchRunning || isLoadingCases}
                onClick={() => void updateSavedStats()}
              >
                <CheckCircle2 size={14} />
              </button>
            ) : null}
          </div>
        </div>

        {createDialogOpen ? (
          <div className="test-center-dialog-backdrop" role="presentation">
            <div
              className="test-center-dialog"
              role="dialog"
              aria-modal="true"
              aria-label={i18n.t('actions.addCase', { ns: 'pluginTestCenter' })}
            >
              <div className="test-center-dialog-header">
                <strong>{i18n.t('actions.addCase', { ns: 'pluginTestCenter' })}</strong>
                <button
                  type="button"
                  className="test-center-icon-action"
                  title={i18n.t('close', { ns: 'common' })}
                  aria-label={i18n.t('actions.closeAdd', { ns: 'pluginTestCenter' })}
                  onClick={() => setCreateDialogOpen(false)}
                >
                  <X size={14} />
                </button>
              </div>
              <label className="test-center-form-field">
                <span>{i18n.t('fields.name', { ns: 'pluginTestCenter' })}</span>
                <input value={createName} onChange={(event) => setCreateName(event.target.value)} />
              </label>
              <div className="test-center-form-field">
                <span>{i18n.t('fields.template', { ns: 'pluginTestCenter' })}</span>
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
                        if (!createName.trim()) setCreateName(template.defaultCaseName);
                      }}
                    >
                      <strong>{template.label}</strong>
                      <span>{template.description}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="test-center-form-field">
                <span>{i18n.t('fields.tags', { ns: 'pluginTestCenter' })}</span>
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
                {i18n.t('fields.enabled', { ns: 'pluginTestCenter' })}
              </label>
              <div className="test-center-dialog-actions">
                <button type="button" onClick={() => setCreateDialogOpen(false)}>
                  {i18n.t('cancel', { ns: 'common' })}
                </button>
                <button
                  type="button"
                  disabled={busy || !createName.trim()}
                  onClick={() => void createCase()}
                >
                  {i18n.t('actions.create', { ns: 'pluginTestCenter' })}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {workbenchError ? <div className="test-center-error">{workbenchError}</div> : null}
        {isLoadingCases ? (
          <div className="test-center-empty">
            {i18n.t('loading.cases', { ns: 'pluginTestCenter' })}
          </div>
        ) : null}

        <div className="test-center-case-list">
          {cases.map((testCase) => {
            const result = state.resultsByCaseId[testCase.caseId] ?? testCase.lastRun;
            const caseType = getCaseTypeMeta(testCase.content);
            return (
              <button
                key={testCase.caseId}
                type="button"
                className={`test-center-case-item${testCase.caseId === activeCase?.caseId ? ' is-active' : ''}${fileBatchCaseId === testCase.caseId ? ' is-running' : ''}`}
                onClick={() => store.setActiveCase(testCase.targetFileId, testCase.caseId)}
              >
                <span className="test-center-case-heading">
                  <span className="test-center-case-name">{testCase.name}</span>
                  <span className={`test-center-case-type-badge ${caseType.className}`}>
                    {caseType.label}
                  </span>
                </span>
                <span className="test-center-case-meta">
                  {sourceText(testCase.source)}
                  {fileBatchCaseId === testCase.caseId ? (
                    <span className="test-center-case-running">
                      <LoaderCircle size={12} className="test-center-spin-icon" />
                      {i18n.t('status.running', { ns: 'pluginTestCenter' })}
                    </span>
                  ) : null}
                  <span className={resultClass(result)}>{statusText(result)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="test-center-layout-resizer test-center-layout-resizer--vertical test-center-workbench-resizer"
        role="separator"
        aria-label={i18n.t('resize.caseWidth', { ns: 'pluginTestCenter' })}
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
                {i18n.t('fields.name', { ns: 'pluginTestCenter' })}
                <input value={name} onChange={(event) => setName(event.target.value)} />
              </label>
              <label className="test-center-checkbox">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(event) => setEnabled(event.target.checked)}
                />
                {i18n.t('fields.enabled', { ns: 'pluginTestCenter' })}
              </label>
              <label className="test-center-inline-field">
                {i18n.t('fields.tags', { ns: 'pluginTestCenter' })}
                <input value={tags} onChange={(event) => setTags(event.target.value)} />
              </label>
              <button
                type="button"
                className="test-center-icon-action"
                title={i18n.t('actions.saveCase', { ns: 'pluginTestCenter' })}
                aria-label={i18n.t('actions.saveCase', { ns: 'pluginTestCenter' })}
                disabled={busy}
                onClick={() => void saveActiveCase()}
              >
                <Save size={14} />
              </button>
              <button
                type="button"
                className="test-center-icon-action"
                title={i18n.t('actions.runCase', { ns: 'pluginTestCenter' })}
                aria-label={i18n.t('actions.runCase', { ns: 'pluginTestCenter' })}
                disabled={busy || caseLoadState !== 'loaded'}
                onClick={() => void runOne(activeCase)}
              >
                <Play size={14} />
              </button>
              <button
                type="button"
                className="test-center-icon-action"
                title={i18n.t('actions.deleteCase', { ns: 'pluginTestCenter' })}
                aria-label={i18n.t('actions.deleteCase', { ns: 'pluginTestCenter' })}
                disabled={busy}
                onClick={() => {
                  if (window.confirm(i18n.t('actions.confirmDelete', { ns: 'pluginTestCenter' }))) {
                    void removeCase();
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>

            <div
              ref={detailLayoutRef}
              className={`test-center-detail-grid${activeIsApiCase ? ' test-center-detail-grid--api' : ''}${
                layoutResize ? ' test-center-detail-grid--resizing' : ''
              }${resultDetailsOpen ? ' test-center-detail-grid--details-open' : ''}`}
              style={detailLayoutStyle}
            >
              <div className="test-center-top-row">
                <section className="test-center-card test-center-input-card">
                  <div className="test-center-card-title">
                    <span>
                      {activeIsApiCase
                        ? i18n.t('panels.inputJson', { ns: 'pluginTestCenter' })
                        : i18n.t('panels.caseJson', { ns: 'pluginTestCenter' })}
                    </span>
                    {activeIsApiCase ? (
                      <span className="test-center-json-actions">
                        <button
                          type="button"
                          title={i18n.t('actions.format', { ns: 'pluginTestCenter' })}
                          aria-label={i18n.t('actions.formatInput', { ns: 'pluginTestCenter' })}
                          onClick={() => formatJsonPanel('input', apiInputJsonText)}
                        >
                          <Wand2 size={14} />
                        </button>
                        <button
                          type="button"
                          title={i18n.t('actions.copy', { ns: 'pluginTestCenter' })}
                          aria-label={i18n.t('actions.copyInput', { ns: 'pluginTestCenter' })}
                          onClick={() => copyJsonPanel(apiInputJsonText)}
                        >
                          <Copy size={14} />
                        </button>
                        <button
                          type="button"
                          title={i18n.t('actions.fullscreen', { ns: 'pluginTestCenter' })}
                          aria-label={i18n.t('actions.fullscreenInput', { ns: 'pluginTestCenter' })}
                          onClick={() => setExpandedJsonPanel('input')}
                        >
                          <Maximize2 size={14} />
                        </button>
                      </span>
                    ) : null}
                  </div>
                  {activeIsApiCase ? (
                    <MonacoContent
                      value={apiInputJsonText}
                      language="json"
                      height="100%"
                      wordWrap="on"
                      className="test-center-json-editor"
                      onChange={setApiInputJsonText}
                    />
                  ) : (
                    <textarea
                      value={jsonText}
                      onChange={(event) => setJsonText(event.target.value)}
                    />
                  )}
                </section>
                <section className="test-center-card test-center-result-card">
                  <div className="test-center-card-title">
                    <span>{i18n.t('panels.execution', { ns: 'pluginTestCenter' })}</span>
                    {activeCase ? (
                      <span className="test-center-muted">{executionModeText(activeCase)}</span>
                    ) : null}
                  </div>
                  <div className="test-center-result-panel">
                    {activeResult ? (
                      <div className={`test-center-result-compact is-${activeResult.status}`}>
                        {activeResult.status === 'passed' ? (
                          <CheckCircle2 size={30} aria-hidden="true" />
                        ) : (
                          <XCircle size={30} aria-hidden="true" />
                        )}
                        <strong>{statusText(activeResult)}</strong>
                        <span>{getPassRateText(activeResult)}</span>
                        <span>
                          {assertionCount} {i18n.t('panels.assertions', { ns: 'pluginTestCenter' })}
                        </span>
                        <span>{responseTime === undefined ? '-' : `${responseTime} ms`}</span>
                        <span>{getExecutionTime(activeResult)}</span>
                        <span>{activeResult.duration} ms</span>
                      </div>
                    ) : (
                      <div className="test-center-result-compact is-pending">
                        <PlaySquare size={30} aria-hidden="true" />
                        <strong>{i18n.t('status.notRun', { ns: 'pluginTestCenter' })}</strong>
                        <span>
                          {assertionCount} {i18n.t('panels.assertions', { ns: 'pluginTestCenter' })}
                        </span>
                      </div>
                    )}
                    {activeResult?.error ? (
                      <div className="test-center-error">
                        {executionErrorText(activeResult.error)}
                      </div>
                    ) : null}
                  </div>
                </section>
              </div>
              {activeIsApiCase ? (
                <>
                  <div
                    className="test-center-layout-resizer test-center-layout-resizer--horizontal"
                    role="separator"
                    aria-label={i18n.t('resize.topHeight', { ns: 'pluginTestCenter' })}
                    aria-orientation="horizontal"
                    tabIndex={0}
                    onPointerDown={startLayoutResize('top-height')}
                    onPointerMove={moveLayoutResize}
                    onPointerUp={finishLayoutResize}
                    onPointerCancel={finishLayoutResize}
                  />
                  <section
                    ref={compareCardRef}
                    className="test-center-card test-center-card-wide test-center-compare-card"
                  >
                    <div className="test-center-card-title">
                      {i18n.t('compare.title', { ns: 'pluginTestCenter' })}
                      <span className="test-center-compare-stats">
                        <span>
                          {i18n.t('compare.same', { ns: 'pluginTestCenter' })}{' '}
                          {responseCompareSummary.matched}
                        </span>
                        <span>
                          {i18n.t('compare.different', { ns: 'pluginTestCenter' })}{' '}
                          {responseCompareSummary.different}
                        </span>
                        <span>
                          {i18n.t('compare.missing', { ns: 'pluginTestCenter' })}{' '}
                          {responseCompareSummary.missing}
                        </span>
                        <span>
                          {i18n.t('compare.extra', { ns: 'pluginTestCenter' })}{' '}
                          {responseCompareSummary.extra}
                        </span>
                      </span>
                    </div>
                    <div className="test-center-io-compare">
                      <div className="test-center-json-pane">
                        <div className="test-center-json-pane-title">
                          <span>{i18n.t('panels.expected', { ns: 'pluginTestCenter' })}</span>
                          <span className="test-center-json-actions">
                            <button
                              type="button"
                              title={i18n.t('actions.format', { ns: 'pluginTestCenter' })}
                              aria-label={i18n.t('actions.formatExpected', {
                                ns: 'pluginTestCenter',
                              })}
                              onClick={() => formatJsonPanel('expected', apiExpectedJsonText)}
                            >
                              <Wand2 size={14} />
                            </button>
                            <button
                              type="button"
                              title={i18n.t('actions.copy', { ns: 'pluginTestCenter' })}
                              aria-label={i18n.t('actions.copyExpected', {
                                ns: 'pluginTestCenter',
                              })}
                              onClick={() => copyJsonPanel(apiExpectedJsonText)}
                            >
                              <Copy size={14} />
                            </button>
                            <button
                              type="button"
                              title={i18n.t('actions.fullscreen', { ns: 'pluginTestCenter' })}
                              aria-label={i18n.t('actions.fullscreenExpected', {
                                ns: 'pluginTestCenter',
                              })}
                              onClick={() => setExpandedJsonPanel('expected')}
                            >
                              <Maximize2 size={14} />
                            </button>
                          </span>
                        </div>
                        <MonacoContent
                          value={apiExpectedJsonText}
                          language="json"
                          height="100%"
                          wordWrap="on"
                          className="test-center-json-editor"
                          onChange={setApiExpectedJsonText}
                        />
                      </div>
                      <div
                        className="test-center-layout-resizer test-center-layout-resizer--vertical"
                        role="separator"
                        aria-label={i18n.t('resize.compareWidth', { ns: 'pluginTestCenter' })}
                        aria-orientation="vertical"
                        tabIndex={0}
                        onPointerDown={startLayoutResize('compare-left')}
                        onPointerMove={moveLayoutResize}
                        onPointerUp={finishLayoutResize}
                        onPointerCancel={finishLayoutResize}
                      />
                      <div className="test-center-json-pane">
                        <div className="test-center-json-pane-title">
                          <span>
                            {i18n.t(activeIsApiLifecycle ? 'panels.mainActual' : 'panels.actual', {
                              ns: 'pluginTestCenter',
                            })}
                          </span>
                          <span className="test-center-json-actions">
                            <button
                              type="button"
                              title={i18n.t('actions.copy', { ns: 'pluginTestCenter' })}
                              aria-label={i18n.t('actions.copyActual', { ns: 'pluginTestCenter' })}
                              disabled={actualResponse === undefined}
                              onClick={() => copyJsonPanel(actualResponseJsonText)}
                            >
                              <Copy size={14} />
                            </button>
                            <button
                              type="button"
                              title={i18n.t('actions.fullscreen', { ns: 'pluginTestCenter' })}
                              aria-label={i18n.t('actions.fullscreenActual', {
                                ns: 'pluginTestCenter',
                              })}
                              disabled={actualResponse === undefined}
                              onClick={() => setExpandedJsonPanel('actual')}
                            >
                              <Maximize2 size={14} />
                            </button>
                          </span>
                        </div>
                        {actualResponse === undefined ? (
                          <div className="test-center-empty test-center-json-empty">
                            {i18n.t('empty.actual', { ns: 'pluginTestCenter' })}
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
                      </div>
                    </div>
                  </section>
                </>
              ) : activeIsPageCase ? (
                <>
                  <section className="test-center-card">
                    <div className="test-center-card-title">
                      {i18n.t('panels.requestLogs', { ns: 'pluginTestCenter' })}
                      {activeCase ? (
                        <span className="test-center-muted">{executionModeText(activeCase)}</span>
                      ) : null}
                    </div>
                    <pre>{JSON.stringify(activeResult?.requestLogs ?? [], null, 2)}</pre>
                  </section>
                  <section className="test-center-card">
                    <div className="test-center-card-title">
                      {i18n.t('panels.pagePreview', { ns: 'pluginTestCenter' })}
                    </div>
                    <SchemaPreview schema={schema} previewRef={previewRef} />
                  </section>
                </>
              ) : null}
              {resultDetailsOpen ? (
                <div
                  className="test-center-layout-resizer test-center-layout-resizer--horizontal"
                  role="separator"
                  aria-label={i18n.t('resize.assertionsHeight', { ns: 'pluginTestCenter' })}
                  aria-orientation="horizontal"
                  tabIndex={0}
                  onPointerDown={startLayoutResize('assertion-height')}
                  onPointerMove={moveLayoutResize}
                  onPointerUp={finishLayoutResize}
                  onPointerCancel={finishLayoutResize}
                />
              ) : null}
              <section
                className={`test-center-card test-center-card-wide test-center-assertion-card${
                  resultDetailsOpen ? ' is-open' : ''
                }`}
              >
                <div className="test-center-card-title">
                  <span>{i18n.t('panels.assertionLogs', { ns: 'pluginTestCenter' })}</span>
                  <button
                    type="button"
                    className="test-center-detail-toggle"
                    aria-expanded={resultDetailsOpen}
                    onClick={() => setResultDetailsOpen((value) => !value)}
                  >
                    {resultDetailsOpen
                      ? i18n.t('actions.collapse', { ns: 'pluginTestCenter' })
                      : i18n.t('actions.expand', { ns: 'pluginTestCenter' })}
                  </button>
                </div>
                {resultDetailsOpen ? (
                  <div className="test-center-assertion-content">
                    {assertionRows.length || activeResult ? (
                      <>
                        <div
                          className="test-center-assertion-table"
                          aria-label={i18n.t('aria.assertions', { ns: 'pluginTestCenter' })}
                        >
                          <div className="test-center-assertion-table-head">
                            <span>{i18n.t('assertions.path', { ns: 'pluginTestCenter' })}</span>
                            <span>{i18n.t('assertions.rule', { ns: 'pluginTestCenter' })}</span>
                            <span>{i18n.t('assertions.expected', { ns: 'pluginTestCenter' })}</span>
                            <span>{i18n.t('assertions.actual', { ns: 'pluginTestCenter' })}</span>
                            <span>{i18n.t('assertions.status', { ns: 'pluginTestCenter' })}</span>
                          </div>
                          {assertionRows.map((item, index) => (
                            <div
                              key={`${item.name}-${index}`}
                              className={`test-center-assertion-table-row${
                                item.status === 'pending'
                                  ? ' is-pending'
                                  : item.status === 'failed'
                                    ? ' is-failed'
                                    : ''
                              }`}
                            >
                              <span title={item.target ?? item.name}>
                                {activeIsApiLifecycle ||
                                (item.status === 'pending' && activeIsStaticCase)
                                  ? item.name
                                  : (item.target ?? item.name)}
                              </span>
                              <span>{assertionOperatorText(item.operator)}</span>
                              <span title={formatDisplayValue(item.expected)}>
                                {renderAssertionValue(item.expected)}
                              </span>
                              <span title={formatDisplayValue(item.actual)}>
                                {item.status === 'pending'
                                  ? '-'
                                  : renderAssertionValue(item.actual)}
                              </span>
                              <strong title={item.message}>
                                {item.status === 'passed' ? (
                                  <CheckCircle2 size={14} aria-hidden="true" />
                                ) : item.status === 'pending' ? (
                                  <PlaySquare size={14} aria-hidden="true" />
                                ) : (
                                  <XCircle size={14} aria-hidden="true" />
                                )}
                                {i18n.t(
                                  item.status === 'pending'
                                    ? 'status.notRun'
                                    : `status.${item.status}`,
                                  { ns: 'pluginTestCenter' },
                                )}
                              </strong>
                              {item.status === 'failed' && item.message ? (
                                <div className="test-center-assertion-message">{item.message}</div>
                              ) : null}
                            </div>
                          ))}
                          {!assertionRows.length ? (
                            <div className="test-center-empty">
                              {i18n.t('empty.assertions', { ns: 'pluginTestCenter' })}
                            </div>
                          ) : null}
                        </div>
                        {activeResult?.logs.length ? (
                          <div className="test-center-run-logs">
                            <div className="test-center-muted">
                              {i18n.t('panels.logs', { ns: 'pluginTestCenter' })}
                            </div>
                            <div className="test-center-run-log-table">
                              <div className="test-center-run-log-head">
                                <span>{i18n.t('logs.time', { ns: 'pluginTestCenter' })}</span>
                                <span>{i18n.t('logs.level', { ns: 'pluginTestCenter' })}</span>
                                <span>{i18n.t('logs.message', { ns: 'pluginTestCenter' })}</span>
                              </div>
                              {activeResult.logs.map((item, index) => (
                                <div
                                  className="test-center-run-log-row"
                                  key={`${item.timestamp}-${index}`}
                                >
                                  <time dateTime={item.timestamp} title={item.timestamp}>
                                    {formatLogTime(item.timestamp)}
                                  </time>
                                  <span className={`test-center-log-level is-${item.level}`}>
                                    {i18n.t(`logs.${item.level}`, { ns: 'pluginTestCenter' })}
                                  </span>
                                  <span>{item.message}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <div className="test-center-empty">
                        {i18n.t('empty.result', { ns: 'pluginTestCenter' })}
                      </div>
                    )}
                  </div>
                ) : null}
              </section>
            </div>
          </>
        ) : (
          <div className="test-center-workbench-empty">
            {i18n.t('empty.cases', { ns: 'pluginTestCenter' })}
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
                title={i18n.t('actions.exitFullscreen', { ns: 'pluginTestCenter' })}
                aria-label={i18n.t('actions.exitFullscreen', { ns: 'pluginTestCenter' })}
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
