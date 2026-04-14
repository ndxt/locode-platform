import type {
  ClearAgentTraceSessionsResponse,
  DeleteAgentTraceSessionResponse,
  AgentTraceSessionDetail,
  AgentTraceSessionSummary,
  AppendAgentTraceClientEventRequest,
  CreateAgentTraceSessionRequest,
  CreateAgentTraceSessionResponse,
} from '@shenbi/ai-contracts';

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    PROD?: boolean;
  };
};

function isProductionEnvironment(): boolean {
  return (import.meta as ImportMetaWithOptionalEnv).env?.PROD === true;
}

const AI_API_BASE = isProductionEnvironment() ? '/locode/shenbi/api/ai' : '/api/ai';
const TRACE_BASE = `${AI_API_BASE}/debug/agent-traces`;

async function readJsonResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null) as
    | { success?: boolean; data?: T; error?: string }
    | null;
  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.error || `${response.status} ${response.statusText}`.trim());
  }
  if (!payload || payload.data === undefined) {
    throw new Error('Trace API returned an empty payload');
  }
  return payload.data;
}

export async function createAgentTraceSession(
  request: CreateAgentTraceSessionRequest,
): Promise<CreateAgentTraceSessionResponse> {
  const response = await fetch(`${TRACE_BASE}/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  });
  return readJsonResponse<CreateAgentTraceSessionResponse>(response);
}

export async function appendAgentTraceClientEvent(
  sessionId: string,
  request: AppendAgentTraceClientEventRequest,
): Promise<AgentTraceSessionDetail> {
  const response = await fetch(`${TRACE_BASE}/sessions/${encodeURIComponent(sessionId)}/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  });
  return readJsonResponse<AgentTraceSessionDetail>(response);
}

export async function listAgentTraceSessions(): Promise<AgentTraceSessionSummary[]> {
  const response = await fetch(`${TRACE_BASE}/sessions`);
  return readJsonResponse<AgentTraceSessionSummary[]>(response);
}

export async function getAgentTraceSession(sessionId: string): Promise<AgentTraceSessionDetail> {
  const response = await fetch(`${TRACE_BASE}/sessions/${encodeURIComponent(sessionId)}`);
  return readJsonResponse<AgentTraceSessionDetail>(response);
}

export async function deleteAgentTraceSession(
  sessionId: string,
): Promise<DeleteAgentTraceSessionResponse> {
  const response = await fetch(`${TRACE_BASE}/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  return readJsonResponse<DeleteAgentTraceSessionResponse>(response);
}

export async function clearAgentTraceSessions(): Promise<ClearAgentTraceSessionsResponse> {
  const response = await fetch(`${TRACE_BASE}/sessions`, {
    method: 'DELETE',
  });
  return readJsonResponse<ClearAgentTraceSessionsResponse>(response);
}
