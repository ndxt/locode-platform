import { LocodeBackendError, type LocodeBackendClient } from './client.js';
import type { LocodeGatewayRunInput, LocodeGatewayRunResult } from './types.js';
import { isRecord, normalizeString } from './utils.js';
import { readApiExtProps } from './apiDocumentation.js';
import { validateGatewayRequestBody } from './gatewayRequestValidation.js';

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
    const policy = input.requestValidation ?? 'contract';
    if (policy !== 'contract' && policy !== 'negative-test')
      throw new Error('requestValidation must be contract or negative-test.');
    const startedAt = Date.now();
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
      method,
      ...(this.applicationId
        ? { resourceScope: { applicationId: this.applicationId, kind: 'resource' as const } }
        : {}),
      ...(isRecord(input.query) ? { query: input.query } : {}),
      ...(method !== 'GET' && method !== 'DELETE' && input.body !== undefined
        ? { body: input.body }
        : {}),
    };

    let requestValidation: LocodeGatewayRunResult['requestValidation'];
    let phase: 'contract-read' | 'execution' = 'contract-read';
    try {
      if (method !== 'GET' && method !== 'DELETE') {
        const contract = await this.client.request<unknown>(
          `/dde/${mode === 'draft' ? 'info/draft' : 'meta'}/${encodeURIComponent(fileId)}`,
          {
            ...(requestOptions.resourceScope
              ? { resourceScope: requestOptions.resourceScope }
              : {}),
          },
        );
        if (
          !isRecord(contract) ||
          contract.optApiId !== fileId ||
          (this.applicationId &&
            contract.applicationId !== undefined &&
            contract.applicationId !== this.applicationId)
        ) {
          throw new Error(
            'API contract identity does not match the execution target. No execution was attempted.',
          );
        }
        const requestBody =
          mode === 'draft' ? readApiExtProps(contract).requestBody : contract.requestBody;
        requestValidation = validateGatewayRequestBody(input.body, requestBody, mode, policy);
        if (requestValidation.outcome === 'failed' && policy === 'contract') {
          return {
            ...base,
            status: null,
            data: undefined,
            duration: Date.now() - startedAt,
            executionAttempted: false,
            failurePhase: 'input-validation',
            requestValidation,
            error: requestValidation.issues.join(' '),
          };
        }
      }
      phase = 'execution';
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
        duration: Date.now() - startedAt,
        executionAttempted: true,
        ...(requestValidation ? { requestValidation } : {}),
      };
    } catch (error) {
      return {
        fileId,
        mode,
        method,
        status:
          phase === 'execution' && error instanceof LocodeBackendError ? error.httpStatus : null,
        ...(error instanceof LocodeBackendError
          ? {
              ...(phase === 'contract-read' ? { contractReadStatus: error.httpStatus } : {}),
              ...(phase === 'execution' && error.businessCode !== undefined
                ? { businessCode: error.businessCode }
                : {}),
              failureKind: error.failureKind,
            }
          : phase === 'execution'
            ? { failureKind: 'transport' as const }
            : {}),
        data:
          phase === 'execution' && error instanceof LocodeBackendError ? error.payload : undefined,
        duration: Date.now() - startedAt,
        executionAttempted: phase === 'execution',
        failurePhase: phase,
        ...(requestValidation ? { requestValidation } : {}),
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
