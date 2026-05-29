import type { GatewayLogEntry } from '../gateway/types';

export type RuntimeDebugSource = 'fetch' | 'datasource' | 'callGateway';

export type RuntimeDebugPhase = 'start' | 'success' | 'error';

export interface RuntimeDebugRequestInfo {
  method?: string;
  url?: string;
  path?: string;
  headers?: HeadersInit;
  query?: Record<string, unknown>;
  params?: Record<string, unknown>;
  cookies?: Record<string, unknown>;
  bodyMode?: 'json' | 'formData';
  data?: unknown;
  formData?: Record<string, unknown>;
  gatewayFileId?: string;
  dataSource?: string;
}

export interface RuntimeDebugEvent {
  source: RuntimeDebugSource;
  phase: RuntimeDebugPhase;
  requestId: string;
  timestamp: number;
  request: RuntimeDebugRequestInfo;
  duration?: number;
  status?: number;
  response?: unknown;
  error?: unknown;
  traceLogs?: GatewayLogEntry[];
}

export type RuntimeDebugEventHandler = (event: RuntimeDebugEvent) => void;

export function createRuntimeDebugRequestId(prefix: RuntimeDebugSource): string {
  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}
