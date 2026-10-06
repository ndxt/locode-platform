import { applicationsText } from '../../i18n';
import type { ApiCandidate, NavigationCandidate } from './capability-store';
import type { AgentFormObject, AgentParameterOptions, AgentAnalysisView } from '@shenbi/schema';
import { getAccessToken } from '../../../../locode-shell/src/locode/client';

export interface AgentRuntimeClientOptions {
  fetcher?: typeof fetch;
  basePath?: string;
}

export interface AgentRuntimeForm {
  parameterOptions?: AgentParameterOptions;
  formId: string;
  revision: string;
  optApiId: string;
  definitionDigest: string;
  title: string;
  inputSchema: unknown;
  values: AgentFormObject;
  expiresAt: string;
  executionEnabled: boolean;
  execution?: {
    status: 'submitting' | 'received' | 'unknown';
    result?: unknown;
    asyncRun?: boolean;
  };
}

export class AgentRuntimeRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const DEPLOYED_LOCODE_PREFIX = '/locode2';
const DEPLOYED_AGENT_PREFIX = '/locode2/agents';
const AGENT_API_PREFIX = '/api/agent';
const AGENT_RUNTIME_API_PATH = '/api/agent/runtime';

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    VITE_LOCODE_AGENT_PREFIX?: string | undefined;
  };
};

declare const process:
  | {
      env?: Record<string, string | undefined>;
    }
  | undefined;

export interface CreateAgentRuntimeSessionInput {
  profileId: string;
  applicationId?: string | undefined;
  modelProvider?: string | undefined;
  model?: string | undefined;
  knowledgeBaseId?: string | undefined;
  knowledgeFileIds?: string[] | undefined;
}

export interface AgentRuntimeSession {
  workStatus?: string;
  updatedAt?: string;
  formReference?: { formId: string; revision: string };
  capabilityMode?: 'dynamic';
  sessionId: string;
  profileId?: string;
  knowledgeBaseId?: string;
  knowledgeFileIds?: string[];
  title?: string;
}

export interface AgentSessionSummary {
  sessionId: string;
  title: string;
  revision: string;
  formRevision?: string;
  canDelete: boolean;
  reason?: 'busy' | 'unknown';
}

export interface AgentRuntimeAttachment {
  attachmentId: string;
  fileId?: string;
  name?: string;
  extracted?: boolean;
  error?: string;
}

export interface AttachLocodeFileInput {
  fileId: string;
}

export interface AgentNavigationTarget extends NavigationCandidate {
  navigationId?: string;
  parameterRevision?: string;
  parameterOptions?: AgentParameterOptions;
  applicationId: string;
  pageId: string;
  title: string;
  description?: string;
  params: Record<string, string>;
  inputSchema?: Record<string, unknown>;
  parameterValues?: AgentFormObject;
  parameterIssue?: string;
  definitionDigest: string;
}

export interface StreamAgentRuntimeMessageInput {
  formCandidates?: ApiCandidate[];
  navigationCandidates?: NavigationCandidate[];
  candidates?: ApiCandidate[];
  message: string;
  attachmentIds?: string[];
}

export interface AgentRuntimeSource {
  id: string;
  title?: string;
  snippet?: string;
  type?: string;
}

export interface AgentRuntimeToolSuccess {
  toolId: string;
  success: true;
  input?: unknown;
  result?: unknown;
  message?: string;
}

export type AgentRuntimeStreamEvent =
  | { type: 'analysis'; analysis: AgentAnalysisView }
  | { type: 'progress'; phase: 'working' | 'responding' }
  | { type: 'form_ready'; formId: string }
  | { type: 'navigation'; navigation: AgentNavigationTarget }
  | { type: 'source'; source: AgentRuntimeSource }
  | { type: 'message_delta'; text: string }
  | { type: 'message_done'; messageId?: string }
  | { type: 'tool_confirmation'; toolId: string; message: string; input?: unknown }
  | ({ type: 'tool_success' } & AgentRuntimeToolSuccess)
  | { type: 'error'; error: string; status?: number };

export interface AgentRuntimeConversation {
  interrupted?: boolean;
  session: AgentRuntimeSession;
  busy: boolean;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    createdAt: string;
    navigation?: AgentNavigationTarget[];
    analyses?: AgentAnalysisView[];
  }>;
}

export interface AgentRuntimeClient {
  submitForm(sessionId: string, revision: string): Promise<{ form: AgentRuntimeForm }>;
  getForm(sessionId: string): Promise<{ form: AgentRuntimeForm | null }>;
  saveForm(
    sessionId: string,
    revision: string,
    values: AgentFormObject,
  ): Promise<{ form: AgentRuntimeForm }>;
  cancelForm(sessionId: string, revision: string): Promise<{ form: null }>;
  getSessionSummary(sessionId: string): Promise<AgentSessionSummary>;
  deleteSession(
    sessionId: string,
    cleanup?: { revision: string; discardFormRevision?: string },
  ): Promise<void>;
  listSessions(
    applicationId: string,
    profileId: string,
    cursor?: string,
  ): Promise<{ sessions: AgentRuntimeSession[]; nextCursor?: string }>;
  getConversation(sessionId: string): Promise<AgentRuntimeConversation>;
  saveNavigation(sessionId: string, target: AgentNavigationTarget): Promise<AgentNavigationTarget>;
  resolveNavigation(
    sessionId: string,
    target: AgentNavigationTarget,
  ): Promise<AgentNavigationTarget>;
  createSession(input: CreateAgentRuntimeSessionInput): Promise<AgentRuntimeSession>;
  uploadAttachment(sessionId: string, file: File): Promise<AgentRuntimeAttachment>;
  attachLocodeFile(
    sessionId: string,
    input: AttachLocodeFileInput,
  ): Promise<AgentRuntimeAttachment>;
  streamMessage(
    sessionId: string,
    input: StreamAgentRuntimeMessageInput,
  ): AsyncIterable<AgentRuntimeStreamEvent>;
}

export function createAgentRuntimeClient(
  options: AgentRuntimeClientOptions = {},
): AgentRuntimeClient {
  const transport = options.fetcher ?? fetch;
  const fetcher: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    const token = getAccessToken();
    if (token) headers.set('x-auth-token', token);
    return transport(input, { ...init, credentials: 'include', headers });
  };
  const basePath = options.basePath ?? resolveAgentRuntimeBasePath();

  return {
    async submitForm(sessionId, revision) {
      return readJsonResponse(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}/form/submit`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ revision }),
        }),
      );
    },
    async getForm(sessionId) {
      return readJsonResponse(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}/form`, {
          cache: 'no-store',
        }),
      );
    },
    async saveForm(sessionId, revision, values) {
      return readJsonResponse(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}/form`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ revision, values }),
        }),
      );
    },
    async cancelForm(sessionId, revision) {
      return readJsonResponse(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}/form`, {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ revision }),
        }),
      );
    },
    async getSessionSummary(sessionId) {
      return readJsonResponse(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}/summary`, {
          cache: 'no-store',
        }),
      );
    },
    async deleteSession(sessionId, cleanup) {
      await readJsonResponse(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
          ...(cleanup
            ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(cleanup) }
            : {}),
        }),
      );
    },
    async listSessions(applicationId, profileId, cursor) {
      const query = new URLSearchParams({ applicationId, profileId });
      if (cursor) query.set('cursor', cursor);
      return readJsonResponse(
        await fetcher(`${basePath}/sessions?${query}`, { cache: 'no-store' }),
      );
    },
    async getConversation(sessionId) {
      return readJsonResponse(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}`, {
          cache: 'no-store',
        }),
      );
    },
    async saveNavigation(sessionId, target) {
      return readJsonResponse<AgentNavigationTarget>(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}/navigation`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            reference: { source: target.source, id: target.id },
            definitionDigest: target.definitionDigest,
            navigationId: target.navigationId,
            parameterRevision: target.parameterRevision,
            params: target.parameterValues,
          }),
        }),
      );
    },
    async resolveNavigation(sessionId, target) {
      const response = await fetcher(
        `${basePath}/sessions/${encodeURIComponent(sessionId)}/navigation`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            reference: { source: target.source, id: target.id },
            definitionDigest: target.definitionDigest,
            navigationId: target.navigationId,
            parameterRevision: target.parameterRevision,
            params: target.parameterValues,
          }),
        },
      );
      return readJsonResponse<AgentNavigationTarget>(response);
    },
    async createSession(input) {
      const response = await fetcher(`${basePath}/sessions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      return readJsonResponse<AgentRuntimeSession>(response);
    },

    async uploadAttachment(sessionId, file) {
      const params = new URLSearchParams({ name: file.name });
      if (file.type) {
        params.set('mimeType', file.type);
      }
      const response = await fetcher(
        `${basePath}/sessions/${encodeURIComponent(sessionId)}/attachments?${params.toString()}`,
        {
          method: 'POST',
          ...(file.type ? { headers: { 'content-type': file.type } } : {}),
          body: file,
        },
      );
      return readJsonResponse<AgentRuntimeAttachment>(response);
    },

    async attachLocodeFile(sessionId, input) {
      const response = await fetcher(
        `${basePath}/sessions/${encodeURIComponent(sessionId)}/attachments`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        },
      );
      return readJsonResponse<AgentRuntimeAttachment>(response);
    },

    async *streamMessage(sessionId, input) {
      const response = await fetcher(
        `${basePath}/sessions/${encodeURIComponent(sessionId)}/messages/stream`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        },
      );
      if (!response.ok) {
        throw new AgentRuntimeRequestError(response.status, await readResponseError(response));
      }
      if (!response.body) {
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const boundary = extractCompleteSseFrames(buffer);
          buffer = boundary.rest;
          for (const frame of boundary.frames) {
            const event = parseAgentRuntimeSseFrame(frame);
            if (event) yield event;
          }
        }
        buffer += decoder.decode();
        for (const event of parseAgentRuntimeSse(buffer)) {
          yield event;
        }
      } finally {
        reader.releaseLock();
      }
    },
  };
}

export function resolveAgentRuntimeBasePath(): string {
  return resolveAgentApiPath(AGENT_RUNTIME_API_PATH);
}

export function parseAgentRuntimeModelSelection(
  selection: string | undefined,
): Pick<CreateAgentRuntimeSessionInput, 'modelProvider' | 'model'> | undefined {
  const value = selection?.trim();
  if (!value) return undefined;
  const separatorIndex = value.indexOf('::');
  if (separatorIndex <= 0 || separatorIndex >= value.length - 2) {
    return undefined;
  }
  const modelProvider = decodeModelSelectionPart(value.slice(0, separatorIndex)).trim();
  const model = decodeModelSelectionPart(value.slice(separatorIndex + 2)).trim();
  return modelProvider && model ? { modelProvider, model } : undefined;
}

export function* parseAgentRuntimeSse(input: string): Generator<AgentRuntimeStreamEvent> {
  for (const frame of input.replace(/\r\n/g, '\n').split(/\n\n+/)) {
    const event = parseAgentRuntimeSseFrame(frame);
    if (event) {
      yield event;
    }
  }
}

function parseAgentRuntimeSseFrame(frame: string): AgentRuntimeStreamEvent | undefined {
  const lines = frame
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean);
  if (lines.length === 0) {
    return undefined;
  }

  const eventName = lines
    .find((line) => line.startsWith('event:'))
    ?.slice('event:'.length)
    .trim();
  const dataText = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trimStart())
    .join('\n');
  const data = dataText ? parseJsonRecord(dataText) : {};
  if (
    eventName === 'analysis' &&
    typeof data.id === 'string' &&
    data.source &&
    data.chart &&
    Array.isArray(data.rows) &&
    Array.isArray(data.columns) &&
    Array.isArray(data.context)
  )
    return { type: 'analysis', analysis: data as unknown as AgentAnalysisView };
  if (eventName === 'progress' && (data.phase === 'working' || data.phase === 'responding'))
    return { type: 'progress', phase: data.phase };
  if (
    eventName === 'form_ready' &&
    typeof data.formId === 'string' &&
    /^[a-f0-9]{32}$/.test(data.formId)
  )
    return { type: 'form_ready', formId: data.formId };

  if (eventName === 'tool_result' && data.success === true) {
    const result = data.result as { navigation?: AgentNavigationTarget } | undefined;
    const nav = result?.navigation;
    if (
      nav &&
      ['menu', 'task', 'page'].includes(nav.source) &&
      typeof nav.id === 'string' &&
      typeof nav.pageId === 'string' &&
      typeof nav.applicationId === 'string' &&
      typeof nav.title === 'string' &&
      !!nav.params &&
      typeof nav.params === 'object' &&
      !Array.isArray(nav.params) &&
      Object.values(nav.params).every((value) => typeof value === 'string') &&
      typeof nav.definitionDigest === 'string' &&
      /^[a-f0-9]{64}$/.test(nav.definitionDigest)
    ) {
      return { type: 'navigation', navigation: nav };
    }
  }
  if (eventName === 'source' && typeof data.id === 'string') {
    return {
      type: 'source',
      source: {
        id: data.id,
        ...(typeof data.title === 'string' ? { title: data.title } : {}),
        ...(typeof data.snippet === 'string' ? { snippet: data.snippet } : {}),
        ...(typeof data.type === 'string' ? { type: data.type } : {}),
      },
    };
  }
  if (eventName === 'message_delta') {
    return { type: 'message_delta', text: typeof data.text === 'string' ? data.text : '' };
  }
  if (eventName === 'message_done') {
    return {
      type: 'message_done',
      ...(typeof data.messageId === 'string' ? { messageId: data.messageId } : {}),
    };
  }
  if (eventName === 'tool_success' && typeof data.toolId === 'string') {
    return {
      type: 'tool_success',
      toolId: data.toolId,
      success: true,
      ...(data.input !== undefined ? { input: data.input } : {}),
      ...(data.result !== undefined ? { result: data.result } : {}),
      ...(typeof data.message === 'string' ? { message: data.message } : {}),
    };
  }
  if (
    eventName === 'tool_confirmation' &&
    typeof data.toolId === 'string' &&
    typeof data.message === 'string'
  ) {
    return {
      type: 'tool_confirmation',
      toolId: data.toolId,
      message: data.message,
      ...(data.input !== undefined ? { input: data.input } : {}),
    };
  }
  if (eventName === 'error') {
    return {
      type: 'error',
      error: typeof data.error === 'string' ? data.error : applicationsText('requestFailed'),
      ...(typeof data.status === 'number' ? { status: data.status } : {}),
    };
  }
  return undefined;
}

function extractCompleteSseFrames(input: string): { frames: string[]; rest: string } {
  const normalized = input.replace(/\r\n/g, '\n');
  const parts = normalized.split(/\n\n/);
  return {
    frames: parts.slice(0, -1),
    rest: parts.at(-1) ?? '',
  };
}

function parseJsonRecord(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new AgentRuntimeRequestError(response.status, await readResponseError(response));
  }
  return (await response.json()) as T;
}

async function readResponseError(response: Response): Promise<string> {
  try {
    const payload = await response.json();
    const message = extractErrorMessage(payload);
    if (message) return message;
  } catch {
    // fall through
  }
  return `${response.status} ${response.statusText}`.trim();
}

function extractErrorMessage(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  return extractErrorMessage(record.message) ?? extractErrorMessage(record.error);
}

function decodeModelSelectionPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function resolveAgentApiPath(path: string): string {
  if (isAbsoluteUrl(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (normalizedPath.startsWith(AGENT_API_PREFIX)) {
    const suffix = normalizedPath.slice(AGENT_API_PREFIX.length);
    const configuredPrefix = resolveConfiguredAgentPrefix();
    if (configuredPrefix) {
      return `${configuredPrefix}${suffix}`;
    }
    if (isDeployedLocodePath()) {
      return `${DEPLOYED_AGENT_PREFIX}${suffix}`;
    }
  }
  return normalizedPath;
}

function resolveConfiguredAgentPrefix(): string | undefined {
  const configuredPrefix =
    (import.meta as ImportMetaWithOptionalEnv).env?.VITE_LOCODE_AGENT_PREFIX ??
    (typeof process !== 'undefined' ? process.env?.VITE_LOCODE_AGENT_PREFIX : undefined);
  return normalizePathPrefix(configuredPrefix);
}

function normalizePathPrefix(prefix: string | undefined): string | undefined {
  const trimmed = prefix?.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return normalized.replace(/\/+$/g, '');
}

function isDeployedLocodePath(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location?.pathname ?? '';
  return pathname === DEPLOYED_LOCODE_PREFIX || pathname.startsWith(`${DEPLOYED_LOCODE_PREFIX}/`);
}

function isAbsoluteUrl(path: string): boolean {
  return /^[a-z][a-z\d+\-.]*:\/\//i.test(path) || path.startsWith('//');
}
