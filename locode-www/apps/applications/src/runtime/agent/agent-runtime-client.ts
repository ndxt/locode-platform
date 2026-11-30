import type { ActiveAssistantPage } from './assistant-page-workspace';
import { applicationsText } from '../../i18n';
import type { ApiCandidate, NavigationCandidate } from './capability-store';
import type { AgentFormObject, AgentParameterOptions, AgentAnalysisView } from '@shenbi/schema';
import {
  getAccessToken,
  resolveLocodeAgentPrefix,
} from '../../../../locode-shell/src/locode/client';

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

interface AgentRuntimeModelInput {
  modelProvider?: string | undefined;
  model?: string | undefined;
}

export interface AgentRuntimeModelOptions {
  defaultProvider: string;
  defaultModel: string;
  providers: { provider: string; models: string[] }[];
}

export interface CreateAgentRuntimeSessionInput extends AgentRuntimeModelInput {
  profileId: string;
  applicationId?: string | undefined;
  knowledgeBaseId?: string | undefined;
  knowledgeFileIds?: string[] | undefined;
}

export interface AgentRuntimeSession extends AgentRuntimeModelInput {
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

export interface AttachLocodeFileInput extends AgentRuntimeModelInput {
  fileId: string;
}

export type PageActionStatus = 'success' | 'partial' | 'failed' | 'stale';
export type PageActionFilters = Record<string, string | number | boolean | null>;
export interface AgentNavigationTarget extends NavigationCandidate {
  pageAction?: {
    actionId: string;
    mode: 'open' | 'current';
    bindingId?: string;
    values: PageActionFilters;
    autoOpen?: true;
    receipt?: { status: PageActionStatus; completedAt: string; sourceApiId?: string };
    gateways?: {
      gatewayFileId: string;
      bindings: Record<string, string>;
      definitionDigest: string;
    }[];
  };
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

export interface StreamAgentRuntimeMessageInput extends AgentRuntimeModelInput {
  localHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  supportsPageActions?: true;
  activePage?: ActiveAssistantPage;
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
  | { type: 'message_start'; userMessageId: string; assistantMessageId: string }
  | { type: 'analysis'; analysis: AgentAnalysisView }
  | { type: 'progress'; phase: 'working' | 'responding' }
  | { type: 'form_ready'; formId: string }
  | { type: 'navigation'; navigation: AgentNavigationTarget }
  | { type: 'source'; source: AgentRuntimeSource }
  | { type: 'message_delta'; text: string }
  | { type: 'message_done'; messageId?: string; localHistoryEligible?: true }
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
  listModelOptions(applicationId: string): Promise<AgentRuntimeModelOptions>;
  getProfileModel(
    profileId: string,
    applicationId: string,
  ): Promise<{ modelProvider?: string; model: string }>;
  submitForm(sessionId: string, revision: string): Promise<{ form: AgentRuntimeForm }>;
  getForm(sessionId: string): Promise<{ form: AgentRuntimeForm | null }>;
  saveForm(
    sessionId: string,
    revision: string,
    values: AgentFormObject,
  ): Promise<{ form: AgentRuntimeForm }>;
  cancelForm(sessionId: string, revision: string): Promise<{ form: null }>;
  getSessionSummary(sessionId: string): Promise<AgentSessionSummary>;
  deleteSession(summary: AgentSessionSummary): Promise<void>;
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
  resolvePageAction(
    sessionId: string,
    navigationId: string,
    bindingId: string,
  ): Promise<AgentNavigationTarget>;
  queryPageAction(
    sessionId: string,
    navigationId: string,
    bindingId: string,
    gatewayFileId: string,
    values: PageActionFilters,
  ): Promise<{ data: unknown; answer?: string }>;
  completePageAction(
    sessionId: string,
    navigationId: string,
    bindingId: string,
    status: PageActionStatus,
  ): Promise<{ status: PageActionStatus; message: string; displayAnswer: boolean }>;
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
  const fetcher: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    const token = getAccessToken();
    if (token) headers.set('x-auth-token', token);
    try {
      return await transport(input, { ...init, credentials: 'include', headers });
    } catch (error) {
      if (error instanceof TypeError) throw new AgentRuntimeRequestError(0, error.message);
      throw error;
    }
  };
  const basePath = (options.basePath ?? resolveAgentRuntimeBasePath()).replace(/\/+$/, '');

  async function pageAction<T>(
    session: string,
    id: string,
    operation: string,
    body: object,
  ): Promise<T> {
    const path =
      basePath +
      '/sessions/' +
      encodeURIComponent(session) +
      '/page-actions/' +
      encodeURIComponent(id) +
      '/' +
      operation;
    return readJsonResponse<T>(
      await fetcher(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  }
  return {
    resolvePageAction: (session, id, bindingId) =>
      pageAction(session, id, 'resolve', { bindingId }),
    queryPageAction: (session, id, bindingId, gatewayFileId, values) =>
      pageAction(session, id, 'query', { bindingId, gatewayFileId, values }),
    completePageAction: (session, id, bindingId, status) =>
      pageAction(session, id, 'complete', { bindingId, status }),
    async listModelOptions(applicationId) {
      const query = new URLSearchParams({ applicationId });
      const catalogPath = `${basePath}/model/options?${query}`;
      const catalog = await readJsonResponse<AgentRuntimeModelOptions>(
        await fetcher(catalogPath, { cache: 'no-store' }),
      );
      if (
        !Array.isArray(catalog?.providers) ||
        !catalog.providers.every(
          (group) =>
            typeof group?.provider === 'string' &&
            group.provider.trim() &&
            Array.isArray(group.models) &&
            group.models.length > 0 &&
            group.models.every((name) => typeof name === 'string' && name.trim()),
        ) ||
        !catalog.providers.some(
          (group) =>
            group.provider === catalog.defaultProvider &&
            group.models.includes(catalog.defaultModel),
        )
      ) {
        throw new Error(applicationsText('agentModelResponseIncomplete'));
      }
      return catalog;
    },
    async getProfileModel(profileId, applicationId) {
      const query = new URLSearchParams({ applicationId });
      const profile = await readJsonResponse<{ modelProvider?: string; model: string }>(
        await fetcher(`${basePath}/profiles/${encodeURIComponent(profileId)}/public?${query}`, {
          cache: 'no-store',
        }),
      );
      if (
        typeof profile?.model !== 'string' ||
        !profile.model.trim() ||
        (profile.modelProvider !== undefined && typeof profile.modelProvider !== 'string')
      ) {
        throw new Error(applicationsText('agentModelResponseIncomplete'));
      }
      return profile;
    },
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
    async deleteSession({ sessionId, revision, formRevision }) {
      await readJsonResponse(
        await fetcher(`${basePath}/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            revision,
            ...(formRevision ? { discardFormRevision: formRevision } : {}),
          }),
        }),
      );
    },
    async listSessions(applicationId, profileId, cursor) {
      const query = new URLSearchParams({ applicationId, profileId });
      if (cursor) query.set('cursor', cursor);
      const list = await readJsonResponse<Awaited<ReturnType<AgentRuntimeClient['listSessions']>>>(
        await fetcher(`${basePath}/sessions?${query}`, { cache: 'no-store' }),
      );
      if (!Array.isArray(list?.sessions))
        throw new Error(
          applicationsText('catalogIncomplete', {
            value0: applicationsText('businessConversation'),
          }),
        );
      return list;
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
  return `${resolveLocodeAgentPrefix()}/runtime`;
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
  if (
    eventName === 'message_start' &&
    typeof data.userMessageId === 'string' &&
    typeof data.assistantMessageId === 'string' &&
    data.userMessageId &&
    data.assistantMessageId &&
    data.userMessageId !== data.assistantMessageId
  ) {
    return {
      type: 'message_start',
      userMessageId: data.userMessageId,
      assistantMessageId: data.assistantMessageId,
    };
  }
  if (eventName === 'message_done') {
    return {
      type: 'message_done',
      ...(typeof data.messageId === 'string' ? { messageId: data.messageId } : {}),
      ...(data.localHistoryEligible === true ? { localHistoryEligible: true } : {}),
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
  const payload = await response.json();
  // A reverse proxy can respond with an authentication envelope over HTTP 200.
  const status = Number(payload?.code);
  if ([302, 401, 403, 404].includes(status))
    throw new AgentRuntimeRequestError(
      status === 302 ? 401 : status,
      extractErrorMessage(payload) || applicationsText('requestFailed'),
    );
  return payload as T;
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
