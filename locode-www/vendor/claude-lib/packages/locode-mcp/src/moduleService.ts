import { LocodeBackendError, type LocodeBackendClient } from './client.js';
import { isRecord, normalizeString } from './utils.js';
import { validateProjectGeneration } from './projectGeneration.js';

export interface LocodeModuleCreateInput {
  moduleId: string;
  moduleName: string;
  moduleDesc?: string;
  preModuleId?: string;
  confirmWrite?: boolean;
}

/** Create only ordinary business modules. No roles, menus or access grants are changed. */
export async function createBusinessModule(
  client: LocodeBackendClient,
  applicationId: string,
  input: LocodeModuleCreateInput,
  expectedGeneration: string,
) {
  validateProjectGeneration(expectedGeneration);
  const moduleId = normalizeString(input.moduleId);
  const preModuleId = normalizeString(input.preModuleId);
  if (!moduleId || !input.moduleName.trim())
    throw new Error('moduleId and moduleName are required.');
  if (moduleId.length > 32 || (preModuleId !== undefined && preModuleId.length > 32))
    throw new Error('Module identities must be at most 32 characters after trimming.');
  if (preModuleId === moduleId) throw new Error('A module cannot be its own parent.');
  const intent = {
    applicationId,
    moduleId,
    moduleName: input.moduleName.trim(),
    moduleType: 'O',
    preModuleId: preModuleId ?? '',
    moduleDesc: input.moduleDesc ?? '',
    isInToolbar: 'F',
  };
  const list = async () => {
    const rows = await client.request<unknown>(
      `/app/module/list/${encodeURIComponent(applicationId)}`,
    );
    if (
      !Array.isArray(rows) ||
      rows.some(
        (row) =>
          !isRecord(row) || row.applicationId !== applicationId || typeof row.moduleId !== 'string',
      )
    )
      throw new Error('Complete same-application module inventory is required.');
    if (new Set(rows.map((row) => row.moduleId)).size !== rows.length)
      throw new Error('Module inventory contains duplicate identities.');
    return rows as Record<string, unknown>[];
  };
  const verify = (row: Record<string, unknown>) => {
    for (const key of Object.keys(intent) as Array<keyof typeof intent>) {
      const value = row[key] ?? '';
      if (value !== intent[key])
        throw new Error(
          `MODULE_ID_CONFLICT: existing ${moduleId} differs at ${key}; read and resolve it without changing identity or overwriting the module.`,
        );
    }
    return intent;
  };
  const before = await list();
  const existing = before.find((row) => row.moduleId === moduleId);
  if (existing)
    return {
      ok: true,
      outcome: 'existing',
      writeAttempted: false,
      readback: true,
      module: verify(existing),
    };
  if (preModuleId && !before.some((row) => row.moduleId === preModuleId && row.moduleType === 'O'))
    throw new Error('Parent must be an existing ordinary business module in this application.');
  if (input.confirmWrite !== true)
    return {
      ok: true,
      outcome: 'preview',
      writeAttempted: false,
      readback: false,
      module: intent,
      next: 'Confirm creation using these same values and moduleId. A workspace directory is not a business module.',
    };
  let writeFailed = false;
  let writeError: unknown;
  let receiptModuleId: string | undefined;
  try {
    const response = await client.request<unknown>('/app/module', {
      method: 'POST',
      body: intent,
      expectedGeneration,
    });
    receiptModuleId =
      isRecord(response) && typeof response.moduleId === 'string' ? response.moduleId : undefined;
    if (
      !isRecord(response) ||
      response.moduleId !== moduleId ||
      response.applicationId !== applicationId
    )
      throw new Error('Module creation receipt has a different identity.');
  } catch (error) {
    // A lost receipt never triggers a second POST. Confirm by the caller's stable ID.
    writeFailed = true;
    writeError = error;
  }
  const after = await list().catch(() => undefined);
  const saved = after?.find((row) => row.moduleId === moduleId);
  if (!saved) {
    if (writeError instanceof LocodeBackendError) throw writeError;
    throw new Error(
      `MODULE_CREATE_UNCONFIRMED: read module ${moduleId}${receiptModuleId ? ` and receipt ID ${receiptModuleId}` : ''} before retrying with the same identity; do not allocate another ID.`,
    );
  }
  return {
    ok: true,
    outcome: writeFailed ? 'recovered' : 'created',
    writeAttempted: true,
    readback: true,
    module: verify(saved),
  };
}
