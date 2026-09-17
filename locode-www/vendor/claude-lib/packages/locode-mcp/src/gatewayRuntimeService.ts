import { LocodeBackendError, type LocodeBackendClient } from './client.js';
import type { LocodeGatewayRunInput, LocodeGatewayRunResult } from './types.js';
import { isRecord, normalizeString } from './utils.js';

export class LocodeGatewayRuntimeService {
  constructor(
    private readonly client: LocodeBackendClient,
    private readonly applicationId?: string,
  ) {}

  async run(input: LocodeGatewayRunInput): Promise<LocodeGatewayRunResult> {
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    const mode = input.mode ?? 'published';
    if (mode !== 'published' && mode !== 'draft')
      throw new Error('mode must be published or draft.');
    const method = normalizeMethod(input.method);
    if (mode === 'draft' && method === 'PATCH')
      throw new Error('Draft execution does not support PATCH.');
    const startedAt = Date.now();
    const requestOptions = {
      method,
      ...(this.applicationId
        ? { resourceScope: { applicationId: this.applicationId, kind: 'resource' as const } }
        : {}),
      ...(isRecord(input.query) ? { query: input.query } : {}),
      ...(method !== 'GET' && method !== 'DELETE' && input.body !== undefined
        ? { body: input.body }
        : {}),
    };

    try {
      const data = await this.client.request<unknown>(
        `/dde/${mode === 'draft' ? 'runDraft' : 'run'}/${fileId}`,
        requestOptions,
      );
      return {
        fileId,
        mode,
        method,
        status: 200,
        data,
        duration: Date.now() - startedAt,
      };
    } catch (error) {
      return {
        fileId,
        mode,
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
