import { LocodeBackendError, type LocodeBackendClient } from './client.js';
import type { LocodeGatewayRunInput, LocodeGatewayRunResult } from './types.js';
import { isRecord, normalizeString } from './utils.js';
import { gatewayMethodFromTaskType, readNativeApiDefinition } from './apiDocumentation.js';

export class LocodeGatewayRuntimeService {
  constructor(
    private readonly client: LocodeBackendClient,
    private readonly applicationId?: string,
  ) {}

  async run(input: LocodeGatewayRunInput): Promise<LocodeGatewayRunResult> {
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    const mode = input.mode ?? 'draft';
    if (mode !== 'published' && mode !== 'draft')
      throw new Error('mode must be published or draft.');
    const startedAt = Date.now();
    let method = normalizeMethod(input.method);
    if (method === null) {
      try {
        const definition = await readNativeApiDefinition(
          this.client,
          fileId,
          mode,
          this.applicationId,
        );
        method = gatewayMethodFromTaskType(definition.taskType);
        if (method === null)
          throw Object.assign(
            new Error(
              'The selected native taskType does not declare an HTTP method; no execution was attempted.',
            ),
            { failureKind: 'protocol' },
          );
      } catch (error) {
        return {
          fileId,
          mode,
          method: null,
          status: null,
          data: undefined,
          duration: Date.now() - startedAt,
          executionAttempted: false,
          failurePhase: 'contract-read',
          failureKind:
            error instanceof LocodeBackendError
              ? error.failureKind
              : isRecord(error) && error.failureKind === 'protocol'
                ? 'protocol'
                : 'transport',
          error:
            error instanceof LocodeBackendError
              ? {
                  message: error.message,
                  status: error.httpStatus,
                  ...(error.businessCode !== undefined ? { businessCode: error.businessCode } : {}),
                }
              : error instanceof Error
                ? error.message
                : String(error),
        };
      }
    }
    const base = { fileId, mode, method };
    if ((method === 'GET' || method === 'DELETE') && input.body !== undefined) {
      return {
        ...base,
        status: null,
        data: undefined,
        duration: Date.now() - startedAt,
        executionAttempted: false,
        failurePhase: 'input-validation',
        error: `${method} does not send body; use query. The supplied body was not discarded or sent.`,
      };
    }
    const requestOptions = {
      responseFormat: 'gateway' as const,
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
      const response = await this.client.requestWithResponse<unknown>(
        `/dde/${mode === 'draft' ? 'runDraft' : 'run'}/${encodeURIComponent(fileId)}`,
        requestOptions,
      );
      return {
        fileId,
        mode,
        method,
        status: response.status,
        ...(response.businessCode !== undefined ? { businessCode: response.businessCode } : {}),
        data: response.payload,
        ...(response.file ? { file: response.file } : {}),
        duration: Date.now() - startedAt,
        executionAttempted: true,
      };
    } catch (error) {
      return {
        fileId,
        mode,
        method,
        status: error instanceof LocodeBackendError ? error.httpStatus : null,
        ...(error instanceof LocodeBackendError
          ? {
              ...(error.businessCode !== undefined ? { businessCode: error.businessCode } : {}),
              failureKind: error.failureKind,
            }
          : { failureKind: 'transport' as const }),
        data: error instanceof LocodeBackendError ? error.payload : undefined,
        duration: Date.now() - startedAt,
        executionAttempted: true,
        failurePhase: 'execution',
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

function normalizeMethod(value: unknown): string | null {
  const method = normalizeString(value)?.toUpperCase();
  if (!method) return null;
  if (['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return method;
  throw new Error(`Unsupported Gateway run method: ${method}`);
}
