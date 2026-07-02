export interface AgentRuntimeClientOptions {
  fetcher?: typeof fetch;
  basePath?: string;
}

export interface CreateAgentRuntimeSessionInput {
  profileId: string;
  applicationId?: string | undefined;
}

export interface AgentRuntimeSession {
  sessionId: string;
  profileId?: string;
  title?: string;
}

export interface AgentRuntimeAttachment {
  attachmentId: string;
  name?: string;
  extracted?: boolean;
  error?: string;
}

export interface StreamAgentRuntimeMessageInput {
  message: string;
  attachmentIds?: string[];
}

export interface AgentRuntimeSource {
  id: string;
  title?: string;
  snippet?: string;
  type?: string;
}

export type AgentRuntimeStreamEvent =
  | { type: 'source'; source: AgentRuntimeSource }
  | { type: 'message_delta'; text: string }
  | { type: 'message_done'; messageId?: string }
  | { type: 'error'; error: string };

export interface AgentRuntimeClient {
  createSession(input: CreateAgentRuntimeSessionInput): Promise<AgentRuntimeSession>;
  uploadAttachment(sessionId: string, file: File): Promise<AgentRuntimeAttachment>;
  streamMessage(
    sessionId: string,
    input: StreamAgentRuntimeMessageInput,
  ): AsyncIterable<AgentRuntimeStreamEvent>;
}

export function createAgentRuntimeClient(
  options: AgentRuntimeClientOptions = {},
): AgentRuntimeClient {
  const fetcher = options.fetcher ?? fetch;
  const basePath = options.basePath ?? '/api/agent/runtime';

  return {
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
        throw new Error(await readResponseError(response));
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
  if (eventName === 'error') {
    return { type: 'error', error: typeof data.error === 'string' ? data.error : '请求失败' };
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

function parseJsonRecord(value: string): Record<string, string> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(await readResponseError(response));
  }
  return (await response.json()) as T;
}

async function readResponseError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string };
    if (payload.error) return payload.error;
  } catch {
    // fall through
  }
  return `${response.status} ${response.statusText}`.trim();
}
