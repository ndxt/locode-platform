import { shellText, shellError } from './i18n';
import type { LocodeApiClient, LocodeRequestOptions } from './client';

type GenerationMap = Readonly<Record<string, string>>;
type State = {
  services: Map<string, GenerationMap>;
  pending: Map<string, Promise<void>>;
  tables: Map<string, string>;
  relations: Map<string, string[]>;
  activeProject?: {
    applicationId: string;
    capture: () => string | Promise<string>;
    generation?: string;
  };
  generationCapture?: Promise<void> | undefined;
};
const states = new WeakMap<LocodeApiClient, State>();
const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
function state(client: LocodeApiClient): State {
  let value = states.get(client);
  if (!value) {
    value = { services: new Map(), pending: new Map(), tables: new Map(), relations: new Map() };
    states.set(client, value);
  }
  return value;
}
function counter(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^(0|[1-9]\d*)$/.test(value) &&
    value.length <= 19 &&
    BigInt(value) <= 9223372036854775807n
  );
}
function failure(): never {
  throw Object.assign(
    shellError(() =>
      shellText('messages.theSharedDatabaseHasNoOriginalProjectBaselineReopenTheResource'),
    ),
    {
      code: 'PROJECT_GENERATION_REQUIRED',
    },
  );
}

export async function freezeDatabaseProjectEpoch(client: LocodeApiClient): Promise<void> {
  const current = state(client);
  const activeProject = current.activeProject;
  if (!activeProject || activeProject.generation !== undefined) return;
  if (!current.generationCapture) {
    const capturedGeneration = activeProject.capture();
    const capture = Promise.resolve(capturedGeneration)
      .then((generation) => {
        if (states.get(client) !== current || current.activeProject !== activeProject)
          throw shellError(() =>
            shellText('messages.theResourceWorkspaceWasReplacedReopenTheResource'),
          );
        if (!counter(generation)) failure();
        activeProject.generation = generation;
      })
      .finally(() => {
        if (current.generationCapture === capture) current.generationCapture = undefined;
      });
    current.generationCapture = capture;
  }
  await current.generationCapture;
  if (states.get(client) !== current || current.activeProject !== activeProject)
    throw shellError(() => shellText('messages.theResourceWorkspaceWasReplacedReopenTheResource'));
}

/** Explicit editor read only. Re-reading a resource never upgrades this client's established epoch. */
export async function captureDatabaseProjectGenerations(
  client: LocodeApiClient,
  serviceId: string,
): Promise<void> {
  if (!serviceId) failure();
  const current = state(client);
  const activeProject = current.activeProject;
  await freezeDatabaseProjectEpoch(client);
  if (states.get(client) !== current || current.activeProject !== activeProject)
    throw shellError(() => shellText('messages.theResourceWorkspaceWasReplacedReopenTheResource'));
  if (current.services.has(serviceId)) return;
  const existing = current.pending.get(serviceId);
  if (existing) return existing;
  const load = (async () => {
    const value = record(
      await client.request(`/res/service/${encodeURIComponent(serviceId)}/write-state`),
    );
    const generations = record(value?.expectedGenerations);
    if (
      value?.serviceId !== serviceId ||
      !generations ||
      Object.entries(generations).some(([id, generation]) => !id || !counter(generation))
    )
      failure();
    if (states.get(client) !== current || current.activeProject !== activeProject)
      throw shellError(() =>
        shellText('messages.theResourceWorkspaceWasReplacedReopenTheResource'),
      );
    if (
      current.activeProject &&
      Object.hasOwn(generations, current.activeProject.applicationId) &&
      generations[current.activeProject.applicationId] !== current.activeProject.generation
    )
      throw Object.assign(
        shellError(() =>
          shellText(
            'messages.theSharedResourceGenerationDiffersFromTheEditorBaselineReloadTheWorkspace',
          ),
        ),
        {
          code: 'PROJECT_GENERATION_CHANGED',
        },
      );
    current.services.set(serviceId, Object.freeze({ ...generations } as Record<string, string>));
  })().finally(() => current.pending.delete(serviceId));
  current.pending.set(serviceId, load);
  return load;
}

export function clearDatabaseProjectGenerations(client: LocodeApiClient): void {
  const activeProject = state(client).activeProject;
  states.delete(client);
  if (activeProject) state(client).activeProject = activeProject;
}

export function bindDatabaseProjectGeneration(
  client: LocodeApiClient,
  applicationId: string,
  capture: () => string | Promise<string>,
): void {
  const current = state(client);
  current.activeProject = { applicationId, capture };
  current.generationCapture = undefined;
}

function list(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap((item) => (record(item) ? [record(item)!] : []));
  const object = record(value);
  if (!object) return [];
  return Array.isArray(object.objList) ? list(object.objList) : [object];
}

/** Register native identities from read responses; this never obtains a new generation. */
export function trackDatabaseResourceIdentities(
  client: LocodeApiClient,
  path: string,
  value: unknown,
): void {
  if (!/^\/res\/(?:table(?:\/|$)|meta(?:\/|$))/.test(path)) return;
  const current = state(client);
  const scoped = /^\/res\/(?:table\/list|meta\/(?:tables|database))\/([^/]+)(?:\/.*)?$/.exec(path);
  const serviceId = scoped ? decodeURIComponent(scoped[1]!) : undefined;
  for (const row of list(value)) {
    const id = typeof row.tableId === 'string' ? row.tableId : undefined;
    const service =
      typeof row.serviceId === 'string'
        ? row.serviceId
        : typeof row.databaseId === 'string'
          ? row.databaseId
          : serviceId;
    if (id && service && !current.tables.has(id)) current.tables.set(id, service);
    if (
      typeof row.relationId === 'string' &&
      typeof row.parentTableId === 'string' &&
      typeof row.childTableId === 'string'
    )
      if (!current.relations.has(row.relationId))
        current.relations.set(row.relationId, [row.parentTableId, row.childTableId]);
  }
}

/** All table/metadata mutations use frozen read-side evidence, including batch and shared resources. */
export function databaseProjectWriteHeaders(
  client: LocodeApiClient,
  path: string,
  options: LocodeRequestOptions,
): Record<string, string> {
  const method = (options.method ?? 'GET').toUpperCase();
  if (
    method === 'GET' ||
    !/^\/res\/(?:table(?:\/|$)|meta(?:\/|$))/.test(path) ||
    path === '/res/table/revert/preview' ||
    path === '/res/table/removal/preview'
  )
    return {};
  const current = state(client);
  const services = new Set<string>();
  const tables = new Set<string>();
  const add = (value: unknown, target: Set<string>) => {
    if (typeof value === 'string' && value) target.add(value);
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const object = record(value);
    if (!object) return;
    for (const field of ['serviceId', 'databaseId', 'resourceId']) add(object[field], services);
    for (const field of ['tableId', 'metadataTableId', 'parentTableId', 'childTableId'])
      add(object[field], tables);
    if (Array.isArray(object.tableIds)) object.tableIds.forEach((id) => add(id, tables));
    if (Array.isArray(object.targets)) object.targets.forEach(visit);
    if (typeof object.relationId === 'string') {
      const related = current.relations.get(object.relationId);
      if (!related) failure();
      related.forEach((id) => tables.add(id));
    }
  };
  visit(options.body);
  const serviceRoute = /^\/res\/(?:table\/publishDatabase|meta\/syncDatabase)\/([^/]+)$/.exec(path);
  if (serviceRoute) services.add(decodeURIComponent(serviceRoute[1]!));
  const tableRoute =
    /^\/res\/(?:table\/publish\/|meta\/(?:table|column)\/)([^/]+)(?:\/.*)?$/.exec(path) ??
    (method === 'DELETE' ? /^\/res\/table\/([^/]+)$/.exec(path) : null);
  if (tableRoute) tables.add(decodeURIComponent(tableRoute[1]!));
  const relationRoute = /^\/res\/meta\/relation\/([^/]+)$/.exec(path);
  if (relationRoute) {
    const related = current.relations.get(decodeURIComponent(relationRoute[1]!));
    if (!related) failure();
    related.forEach((id) => tables.add(id));
  }
  for (const tableId of tables) {
    const serviceId = current.tables.get(tableId);
    if (!serviceId) failure();
    services.add(serviceId);
  }
  if (!services.size) failure();
  const generations: Record<string, string> = Object.create(null);
  for (const serviceId of services) {
    const baseline = current.services.get(serviceId);
    if (!baseline) failure();
    for (const [id, generation] of Object.entries(baseline)) {
      if (generations[id] !== undefined && generations[id] !== generation)
        throw Object.assign(
          shellError(() =>
            shellText('messages.theSharedResourceBaselineHasChangedReopenTheWorkspace'),
          ),
          {
            code: 'PROJECT_GENERATION_CHANGED',
          },
        );
      generations[id] = generation;
    }
  }
  return { 'X-Project-Generations': JSON.stringify(generations) };
}
