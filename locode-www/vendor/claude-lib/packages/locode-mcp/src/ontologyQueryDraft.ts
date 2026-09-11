import type { OntologyTransitionInput } from './ontologyTransitionDraft.js';

export interface OntologyQueryOptions {
  objectId: string;
  binding: { serviceId: string; tableId: string; tableName: string };
  properties: string[];
  ownerProperty: string;
  timeProperty: string;
  pageSize: number;
}

/** Bounded read fragment for a reviewed owner-only projection.
 * It is intentionally not an executable API: the enclosing graph must validate
 * the session and time bounds and enforce the reviewed API/field permissions.
 */
export function generateOntologyQueryDraft(input: OntologyTransitionInput, options: OntologyQueryOptions) {
  const objects = input.objects.filter(item => item.id === options.objectId);
  if (objects.length !== 1) throw new Error('Expected one reviewed object');
  const object = objects[0]!;
  if (object.key.properties.length !== 1) throw new Error('Composite key query requires a reviewed projection');
  if (!Number.isInteger(options.pageSize) || options.pageSize < 1 || options.pageSize > 200)
    throw new Error('Query page size must be between 1 and 200');
  if (!options.properties.length || options.properties.length > 100 ||
      new Set(options.properties).size !== options.properties.length)
    throw new Error('Select explicit, distinct output properties');
  const key = object.key.properties[0]!;
  if (new Set([key, options.ownerProperty, options.timeProperty]).size !== 3)
    throw new Error('Key, owner and time require distinct properties');
  const safe = (name: string | undefined) => !!name && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
  if (!safe(options.binding.tableName) || !options.binding.serviceId || !options.binding.tableId)
    throw new Error('Explicit reviewed storage binding is required');
  const sameBinding = (source: { serviceId?: string; tableId?: string } | undefined) =>
    source?.serviceId === options.binding.serviceId && source?.tableId === options.binding.tableId;
  if (!sameBinding(object.key.source)) throw new Error('Object key binding has drifted');
  const columns = new Map<string, string>();
  for (const id of new Set([...options.properties, key, options.ownerProperty, options.timeProperty])) {
    const properties = object.properties.filter(item => item.id === id);
    const property = properties[0];
    if (properties.length !== 1 || !safe(id) || !sameBinding(property?.source) || !safe(property?.source?.column))
      throw new Error('Every selected and filtering property needs one safe binding on the same table');
    const column = property!.source!.column!;
    if ([...columns.values()].includes(column)) throw new Error('Distinct query properties cannot alias the same storage column');
    columns.set(id, column);
  }
  const value = (expression: string) => ({ __type__: 'variable', value: expression });
  return {
    runnable: false as const,
    kind: 'sql-query' as const,
    config: {
      databaseId: options.binding.serviceId,
      querySql: `select ${options.properties.map(id => `${columns.get(id)} as ${id}`).join(', ')} from ${options.binding.tableName} where ${columns.get(options.ownerProperty)} = :queryOwner and ${columns.get(options.timeProperty)} >= :fromTime and ${columns.get(options.timeProperty)} < :toTime order by ${columns.get(options.timeProperty)} desc, ${columns.get(key)} desc`,
      queryParams: { queryOwner: value('__session_user.userCode'),
        fromTime: value('validatedQuery.fromTime'), toTime: value('validatedQuery.toTime') },
      isAppendRequestParams: false,
      isPaging: true,
      pageNo: 1,
      pageSize: options.pageSize,
      isReturnPageInfo: false,
      firstRowAsObject: false,
      offlineFile: false,
      limit: options.pageSize,
    },
    trace: { ontologyId: input.ontologyId, objectId: object.id, binding: { ...options.binding },
      properties: [...options.properties], ownerProperty: options.ownerProperty, timeProperty: options.timeProperty,
      dataScope: 'session-owner-only', timeRange: '[fromTime,toTime)', pageSize: options.pageSize },
    blockers: [
      'Authorize object and every projected field; reviewed definition visibility does not grant business data access',
      'Validate session and typed time bounds into validatedQuery before this fragment; review database timezone and column types',
      'Verify database alias casing and real query behavior before publication; this first-page fragment is not a runtime object facade',
    ],
  };
}
