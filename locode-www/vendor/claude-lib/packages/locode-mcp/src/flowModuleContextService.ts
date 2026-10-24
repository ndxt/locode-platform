import { LocodeBackendError, type LocodeBackendClient } from './client.js';
import { LocodePartialWriteError } from './partialWrite.js';
import { isRecord } from './utils.js';
import type {
  LocodeFlowAssignmentContextInput,
  LocodeFlowAssignmentContext,
  LocodeFlowModuleContext,
  LocodeFlowModuleContextUpdateInput,
  LocodeFlowOrganizationDictionaryUpdateInput,
} from './types.js';

/** Native module definitions, tenant catalogs and appointments; never edits .flow display data. */
export class LocodeFlowModuleContextService {
  constructor(
    private readonly options: {
      client: LocodeBackendClient;
      applicationId: string;
      expectedGeneration: () => string;
    },
  ) {}

  async readModuleContext(input: { moduleId: string }): Promise<LocodeFlowModuleContext> {
    const result = await this.options.client.request<unknown>(
      this.path('context', input.moduleId),
      {
        query: { applicationId: this.options.applicationId },
      },
    );
    this.assertScope(result, input.moduleId);
    if (
      !isRecord(result) ||
      typeof result.fingerprint !== 'string' ||
      !['variables', 'stages', 'roles', 'organizes'].every((key) => Array.isArray(result[key]))
    )
      throw new Error('Native module context is incomplete.');
    return result as unknown as LocodeFlowModuleContext;
  }

  async readAssignmentContext(
    input: LocodeFlowAssignmentContextInput,
  ): Promise<LocodeFlowAssignmentContext> {
    const { moduleId } = input;
    const result = await this.options.client.request<unknown>(
      this.path('assignment-context', moduleId),
      {
        query: {
          applicationId: this.options.applicationId,
          unitCode: input.unitCode,
          roleType: input.roleType,
          roleCode: input.roleCode,
        },
      },
    );
    this.assertScope(result, moduleId);
    if (
      !isRecord(result) ||
      typeof result.topUnit !== 'string' ||
      !result.topUnit ||
      !isRecord(result.ranks) ||
      !isRecord(result.stations) ||
      result.ranks.catalogCode !== `${result.topUnit}-RT` ||
      result.stations.catalogCode !== `${result.topUnit}-ST` ||
      ![result.ranks, result.stations].every(
        (catalog) =>
          catalog.topUnit === result.topUnit &&
          catalog.catalogStyle === 'F' &&
          Array.isArray(catalog.entries) &&
          typeof catalog.fingerprint === 'string' &&
          /^[a-f0-9]{64}$/.test(catalog.fingerprint),
      ) ||
      !Array.isArray(result.units) ||
      !Array.isArray(result.candidates) ||
      (!input.unitCode && result.candidates.length > 0) ||
      result.candidates.some(
        (candidate) =>
          !isRecord(candidate) ||
          candidate.unitCode !== input.unitCode ||
          (input.roleCode &&
            candidate[input.roleType === 'XZ' ? 'userRank' : 'userStation'] !== input.roleCode),
      )
    )
      throw new Error('Native assignment evidence is incomplete or outside the selected context.');
    return result as unknown as LocodeFlowAssignmentContext;
  }

  async updateModuleContext(input: LocodeFlowModuleContextUpdateInput) {
    await this.readModuleContext({ moduleId: input.moduleId });
    return this.mutate('context', input, () => this.readModuleContext(input));
  }

  async updateOrganizationDictionary(input: LocodeFlowOrganizationDictionaryUpdateInput) {
    await this.readAssignmentContext({ moduleId: input.moduleId });
    return this.mutate('organization-dictionary', input, async () => {
      const after = await this.readAssignmentContext({ moduleId: input.moduleId });
      return after[input.kind === 'rank' ? 'ranks' : 'stations'];
    });
  }

  private async mutate(
    route: 'context' | 'organization-dictionary',
    input: LocodeFlowModuleContextUpdateInput | LocodeFlowOrganizationDictionaryUpdateInput,
    readback: () => Promise<{ fingerprint?: unknown }>,
  ) {
    const { moduleId, ...body } = input;
    const expectedGeneration =
      input.confirmWrite === true ? this.options.expectedGeneration() : undefined;
    let receiptReceived = false;
    let receipt: unknown;
    try {
      const result = await this.options.client.request<unknown>(this.path(route, moduleId), {
        method: 'POST',
        query: { applicationId: this.options.applicationId },
        body,
        ...(expectedGeneration !== undefined ? { expectedGeneration } : {}),
      });
      receiptReceived = true;
      receipt = result;
      if (input.confirmWrite !== true) return result;
      // A POST response is not independent readback. Never replay after a failed check.
      if (
        !isRecord(result) ||
        result.confirmed !== true ||
        result.requiresConfirmation !== false ||
        result.expectedFingerprint !== input.expectedFingerprint ||
        typeof result.proposedFingerprint !== 'string' ||
        !/^[a-f0-9]{64}$/.test(result.proposedFingerprint)
      )
        throw new Error(
          'Native write receipt is incomplete; read the context before considering another write.',
        );
      const after = await readback();
      if (after.fingerprint !== result.proposedFingerprint)
        throw new Error(
          'Independent readback differs from the preview; reread and resolve without replaying the write.',
        );
      return {
        ...result,
        after,
        applicationId: this.options.applicationId,
        moduleId,
        readback: true,
      };
    } catch (error) {
      if (input.confirmWrite !== true || (!receiptReceived && nativePreWriteRejected(error)))
        throw error;
      const nativeReceipt = isRecord(receipt) ? receipt : {};
      throw new LocodePartialWriteError(
        new Error(
          'Workflow context write is unverified. Independently reread before resolving; do not replay the write.',
          { cause: error },
        ),
        {
          result: {
            ...nativeReceipt,
            applicationId: this.options.applicationId,
            moduleId,
            writeAttempted: true,
            readback: false,
          },
          completedCount:
            nativeReceipt.confirmed === true && nativeReceipt.updated === true ? 1 : 0,
          failureTarget: moduleId,
        },
      );
    }
  }

  private path(route: string, moduleId: string) {
    if (!moduleId.trim()) throw new Error('moduleId is required.');
    return `/flow/module/${route}/${encodeURIComponent(moduleId)}`;
  }

  private assertScope(value: unknown, moduleId: string) {
    if (
      !isRecord(value) ||
      value.applicationId !== this.options.applicationId ||
      value.moduleId !== moduleId
    )
      throw new Error('Native workflow module belongs to a different application or identity.');
  }
}

/** Only the structured native gate rejection proves the mutation callback was not entered. */
function nativePreWriteRejected(error: unknown): boolean {
  if (
    !(error instanceof LocodeBackendError) ||
    error.httpStatus < 200 ||
    error.httpStatus >= 300 ||
    error.failureKind !== 'business' ||
    !isRecord(error.payload) ||
    !isRecord(error.payload.data)
  )
    return false;
  const detail = error.payload.data.object;
  return (
    isRecord(detail) &&
    detail.status === 'rejected' &&
    detail.retryable === false &&
    [
      'PROJECT_WRITE_REQUEST_INVALID',
      'PROJECT_GENERATION_CHANGED',
      'PROJECT_WRITE_SCOPE_CONFLICT',
    ].includes(String(detail.code))
  );
}
