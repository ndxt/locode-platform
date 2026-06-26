import { LocodeBackendError, type LocodeBackendClient } from './client.js';
import type { LocodeGatewayRunInput, LocodeGatewayRunResult } from './types.js';
import { isRecord, normalizeString } from './utils.js';

export class LocodeGatewayRuntimeService {
  constructor(private readonly client: LocodeBackendClient) {}

  async run(input: LocodeGatewayRunInput): Promise<LocodeGatewayRunResult> {
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    const method = normalizeMethod(input.method);
    const startedAt = Date.now();
    const requestOptions = {
      method,
      ...(isRecord(input.query) ? { query: input.query } : {}),
      ...(method !== 'GET' && method !== 'DELETE' && input.body !== undefined
        ? { body: input.body }
        : {}),
    };

    try {
      const data = await this.client.request<unknown>(`/dde/run/${fileId}`, requestOptions);
      return {
        fileId,
        method,
        status: 200,
        data,
        duration: Date.now() - startedAt,
      };
    } catch (error) {
      return {
        fileId,
        method,
        status: error instanceof LocodeBackendError && error.status ? error.status : 500,
        data: error instanceof LocodeBackendError ? error.payload : undefined,
        duration: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

function normalizeMethod(value: unknown): string {
  const method = normalizeString(value)?.toUpperCase();
  if (!method) return 'GET';
  if (['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return method;
  throw new Error(`Unsupported Gateway run method: ${method}`);
}
