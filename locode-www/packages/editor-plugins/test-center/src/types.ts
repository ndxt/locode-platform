import type {
  GatewayApiStaticCheckCategory,
  PageSchema,
  PageStaticCheckCategory,
} from '@shenbi/schema';

export type TestTargetFileType = 'page' | 'mobile' | 'api';
export type TestCaseSource = 'manual' | 'preset' | 'ai';
export type TestRunStatus = 'passed' | 'failed' | 'skipped';
export type ApiExecutionMode = 'sandbox' | 'remoteDebug';
export type ApiHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type AssertionValueType = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'null';

export interface TestTargetFile {
  id: string;
  name: string;
  fileType: TestTargetFileType;
  path?: string | undefined;
  parentId?: string | null | undefined;
  updatedAt?: string | number | Date | undefined;
}

export interface TestCaseStats {
  targetFileType?: TestTargetFileType | undefined;
  total: number;
  enabled: number;
  passed: number;
  failed: number;
  skipped: number;
  notRun: number;
  lastStatus?: TestRunStatus | undefined;
}

export type AssertionOperator =
  | 'equals'
  | 'notEquals'
  | 'contains'
  | 'exists'
  | 'notExists'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'matches'
  | 'typeOf';

export interface TestAssertion {
  id?: string | undefined;
  name?: string | undefined;
  target: string;
  operator: AssertionOperator;
  expected?: unknown | undefined;
}

export interface ApiRequestSchema {
  required?: string[] | undefined;
  fieldTypes?: Record<string, 'string' | 'number' | 'boolean' | 'object' | 'array'> | undefined;
}

export interface ApiExpectedResponse {
  status?: number | undefined;
  response?: unknown | undefined;
  template?: 'standardList' | 'standardMutation' | 'empty' | undefined;
}

export interface ApiSandboxDataset {
  seedData?: Record<string, unknown>[] | undefined;
  idField?: string | undefined;
  mockStatus?: number | undefined;
  mockResponse?: unknown | undefined;
}

export interface ApiTestStep {
  id?: string | undefined;
  name?: string | undefined;
  fileId?: string | undefined;
  method?: ApiHttpMethod | undefined;
  path?: string | undefined;
  query?: Record<string, unknown> | undefined;
  params?: Record<string, unknown> | undefined;
  headers?: Record<string, unknown> | undefined;
  body?: unknown | undefined;
  requestSchema?: ApiRequestSchema | undefined;
  assertions?: TestAssertion[] | undefined;
  capture?: Record<string, string> | undefined;
}

export interface ApiTestCaseContent {
  kind: 'api';
  executionMode?: ApiExecutionMode | undefined;
  method?: ApiHttpMethod | undefined;
  path?: string | undefined;
  query?: Record<string, unknown> | undefined;
  params?: Record<string, unknown> | undefined;
  headers?: Record<string, unknown> | undefined;
  body?: unknown | undefined;
  requestSchema?: ApiRequestSchema | undefined;
  expected?: ApiExpectedResponse | undefined;
  assertions?: TestAssertion[] | undefined;
  sandbox?: ApiSandboxDataset | undefined;
  steps?: ApiTestStep[] | undefined;
  cleanupSteps?: ApiTestStep[] | undefined;
}

export interface ApiStaticTestCaseContent {
  kind: 'api-static';
  validatorVersion?: 1 | undefined;
  checks?: GatewayApiStaticCheckCategory[] | undefined;
}

export interface PageStaticTestCaseContent {
  kind: 'page-static';
  validatorVersion?: 1 | undefined;
  checks?: PageStaticCheckCategory[] | undefined;
}

export type PageStepType =
  | 'click'
  | 'fill'
  | 'select'
  | 'check'
  | 'submitForm'
  | 'confirmPopconfirm'
  | 'waitFor'
  | 'assertVisible'
  | 'assertText'
  | 'assertRequest'
  | 'assertGatewayPayload'
  | 'assertState'
  | 'assertModalOpen'
  | 'assertDrawerOpen'
  | 'assertDialogClosed'
  | 'assertFormError'
  | 'assertTablePage'
  | 'assertTableSort';

export interface PageStepLocator {
  nodeId?: string | undefined;
  component?: string | undefined;
  role?: string | undefined;
  text?: string | undefined;
  css?: string | undefined;
}

export interface PageTestStep {
  id?: string | undefined;
  name?: string | undefined;
  type: PageStepType;
  locator?: PageStepLocator | undefined;
  value?: unknown | undefined;
  expected?: unknown | undefined;
  timeoutMs?: number | undefined;
}

export interface PageMockApiRoute {
  id?: string | undefined;
  method?: ApiHttpMethod | undefined;
  path: string;
  response: unknown;
  delayMs?: number | undefined;
}

export interface PageTestCaseContent {
  kind: 'page';
  mockParams?: Record<string, unknown> | undefined;
  mockApiRoutes?: PageMockApiRoute[] | undefined;
  steps?: PageTestStep[] | undefined;
  assertions?: TestAssertion[] | undefined;
  schemaSnapshot?: PageSchema | undefined;
}

export type TestCaseContent =
  | ApiTestCaseContent
  | ApiStaticTestCaseContent
  | PageTestCaseContent
  | PageStaticTestCaseContent;

export interface TestRunLogEntry {
  level: 'info' | 'warning' | 'error';
  message: string;
  timestamp: string;
}

export interface TestRequestLogEntry {
  method?: string | undefined;
  path?: string | undefined;
  status?: number | undefined;
  request?: unknown | undefined;
  response?: unknown | undefined;
  duration?: number | undefined;
}

export interface TestAssertionResult {
  id?: string | undefined;
  name: string;
  target?: string | undefined;
  operator?: AssertionOperator | undefined;
  passed: boolean;
  message?: string | undefined;
  actual?: unknown | undefined;
  expected?: unknown | undefined;
}

export interface TestRunResult {
  status: TestRunStatus;
  duration: number;
  logs: TestRunLogEntry[];
  requestLogs: TestRequestLogEntry[];
  assertionResults: TestAssertionResult[];
  snapshot?: unknown | undefined;
  error?: string | undefined;
  /** This invocation's actual engine observation; not a business acceptance declaration. */
  pageRuntime?:
    | {
        origin: 'platform-host';
        applicationId: string;
        nodeId: string;
        nativeFileId?: string | undefined;
        fileType: 'page' | 'mobile';
        sourceFingerprint: string;
        mounted: boolean;
        sourceBindingVerified: false;
        startedAt: number;
        completedAt: number;
        executedTargetFileIds: string[];
        limitationCodes: string[];
      }
    | undefined;
}

export interface TestCaseDraft {
  caseId: string;
  applicationId?: string | undefined;
  targetFileId: string;
  targetFileType: TestTargetFileType;
  targetPath?: string | undefined;
  name: string;
  enabled: boolean;
  source: TestCaseSource;
  tags: string[];
  content: TestCaseContent;
  lastRun?: TestRunResult | undefined;
  createdBy?: string | undefined;
  updatedBy?: string | undefined;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
}

export interface TestCaseDraftInput {
  applicationId?: string | undefined;
  targetFileId: string;
  targetFileType: TestTargetFileType;
  targetPath?: string | undefined;
  name: string;
  enabled: boolean;
  source: TestCaseSource;
  tags?: string[] | undefined;
  content: TestCaseContent;
  lastRun?: TestRunResult | undefined;
}

export interface TestCaseDraftClient {
  list(input: {
    applicationId?: string | undefined;
    targetFileId?: string | undefined;
  }): Promise<TestCaseDraft[]>;
  create(input: TestCaseDraftInput): Promise<TestCaseDraft>;
  update(caseId: string, patch: Partial<TestCaseDraftInput>): Promise<TestCaseDraft>;
  remove(caseId: string): Promise<void>;
  batch(input: TestCaseDraftInput[]): Promise<TestCaseDraft[]>;
}

export interface TestCenterOptions {
  id?: string;
  name?: string;
  viewOrder?: number;
}

export function isApiTestCaseContent(content: TestCaseContent): content is ApiTestCaseContent {
  return content.kind === 'api';
}

export function isApiStaticTestCaseContent(
  content: TestCaseContent,
): content is ApiStaticTestCaseContent {
  return content.kind === 'api-static';
}

export function isPageTestCaseContent(content: TestCaseContent): content is PageTestCaseContent {
  return content.kind === 'page';
}

export function isPageStaticTestCaseContent(
  content: TestCaseContent,
): content is PageStaticTestCaseContent {
  return content.kind === 'page-static';
}
