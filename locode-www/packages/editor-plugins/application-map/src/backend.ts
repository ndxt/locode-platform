import {
  APPLICATION_MAP_SCHEMA_VERSION,
  createEmptyApplicationMapState,
  normalizeApplicationMapState,
  validateApplicationMapState,
  type ApplicationMapState,
  type ApplicationMapGraph,
} from '@shenbi/application-map';
import { getPluginBackendAccess, type PluginContext } from '@shenbi/editor-plugin-api';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unwrapPayload(value: unknown): unknown {
  if (!isRecord(value)) return value;
  if ('data' in value && ('code' in value || 'success' in value)) return value.data;
  return value;
}

function asState(value: unknown, applicationId: string): ApplicationMapState {
  const payload = unwrapPayload(value);
  if (!isRecord(payload)) return createEmptyApplicationMapState(applicationId);
  const state = payload as unknown as ApplicationMapState;
  const validation = validateApplicationMapState(state);
  if (!validation.ok) {
    throw new Error(validation.issues.map((item) => item.message).join('；'));
  }
  return state.schemaVersion === APPLICATION_MAP_SCHEMA_VERSION
    ? normalizeApplicationMapState(state)
    : state;
}

export async function loadApplicationMap(
  context: PluginContext,
  applicationId: string,
): Promise<ApplicationMapState> {
  const backend = getPluginBackendAccess(context);
  const response = await backend.request<unknown>(
    `/app/module/applicationMap/${encodeURIComponent(applicationId)}`,
  );
  return asState(response, applicationId);
}

export async function saveApplicationMapDraft(
  context: PluginContext,
  applicationId: string,
  expectedRevision: number,
  draft: ApplicationMapGraph,
): Promise<ApplicationMapState> {
  const backend = getPluginBackendAccess(context);
  const response = await backend.request<unknown>(
    `/app/module/applicationMap/${encodeURIComponent(applicationId)}`,
    {
      method: 'PUT',
      body: {
        expectedRevision,
        schemaVersion: APPLICATION_MAP_SCHEMA_VERSION,
        draft,
      },
    },
  );
  return asState(response, applicationId) as ApplicationMapState;
}

export async function confirmApplicationMapBaseline(
  context: PluginContext,
  applicationId: string,
  expectedRevision: number,
): Promise<ApplicationMapState> {
  const backend = getPluginBackendAccess(context);
  const response = await backend.request<unknown>(
    `/app/module/applicationMap/${encodeURIComponent(applicationId)}/baseline`,
    { method: 'POST', body: { expectedRevision } },
  );
  return asState(response, applicationId) as ApplicationMapState;
}

export function isApplicationMapRevisionConflict(error: unknown): boolean {
  if (!error) return false;
  const record = isRecord(error) ? error : undefined;
  const status = record && typeof record.status === 'number' ? record.status : undefined;
  const message = error instanceof Error ? error.message : String(error);
  return (
    status === 409 ||
    message.includes('APPLICATION_MAP_REVISION_CONFLICT') ||
    message.includes('409')
  );
}
