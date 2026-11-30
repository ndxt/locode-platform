import type { NavigationTarget } from './runtimeNavigation.js';
import { RuntimePolicyError } from './runtimePolicy.js';
import { assertLocodeToolScope, type RuntimeScope } from './runtimeScope.js';

export interface PageActionGateway {
  gatewayFileId: string;
  bindings: Record<string, string>;
}

export interface PageResultSource {
  apiId: string;
  path: string[];
  label: string;
  unit: string;
}
export interface PublishedPageAction {
  result?: PageResultSource;
  label: string;
  effect: 'query';
  inputs: string[];
  gateways: PageActionGateway[];
}

export type BoundPageGateway = PageActionGateway & { definitionDigest: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const name = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(value) &&
  !['constructor', 'prototype', '__proto__'].includes(value);
const identifier = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[A-Za-z0-9_-]{1,64}$/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value);

export function publishedPageActions(value: unknown): Record<string, PublishedPageAction> {
  if (!isRecord(value) || Object.keys(value).length > 16) return {};
  const actions: Record<string, PublishedPageAction> = {};
  for (const [id, item] of Object.entries(value)) {
    if (
      !name(id) ||
      !isRecord(item) ||
      item.effect !== 'query' ||
      typeof item.label !== 'string' ||
      !item.label.trim() ||
      item.label.length > 160 ||
      item.label.includes('{{') ||
      !Array.isArray(item.inputs) ||
      item.inputs.length > 16 ||
      !item.inputs.every(name) ||
      new Set(item.inputs).size !== item.inputs.length ||
      !Array.isArray(item.gateways) ||
      !item.gateways.length ||
      item.gateways.length > 16
    )
      continue;
    const inputs = item.inputs;
    const gateways: PageActionGateway[] = [];
    for (const gateway of item.gateways) {
      if (
        !isRecord(gateway) ||
        !identifier(gateway.gatewayFileId) ||
        !isRecord(gateway.bindings) ||
        Object.keys(gateway.bindings).length > 16 ||
        gateways.some((other) => other.gatewayFileId === gateway.gatewayFileId)
      )
        break;
      const bindings: Record<string, string> = {};
      for (const [key, field] of Object.entries(gateway.bindings)) {
        if (!name(key) || !name(field) || !inputs.includes(field)) break;
        bindings[key] = field;
      }
      if (Object.keys(bindings).length !== Object.keys(gateway.bindings).length) break;
      gateways.push({ gatewayFileId: gateway.gatewayFileId, bindings });
    }
    if (gateways.length === item.gateways.length) {
      const r = item.result;
      const text = (v: unknown): v is string =>
        typeof v === 'string' && !!v.trim() && v.length <= 160 && !v.includes('{{');
      const result =
        isRecord(r) &&
        identifier(r.apiId) &&
        gateways.some((g) => g.gatewayFileId === r.apiId) &&
        Array.isArray(r.path) &&
        r.path.length <= 6 &&
        r.path.every(name) &&
        text(r.label) &&
        text(r.unit)
          ? { apiId: r.apiId, path: r.path, label: r.label, unit: r.unit }
          : undefined;
      actions[id] = {
        label: item.label,
        effect: 'query',
        inputs,
        gateways,
        ...(result ? { result } : {}),
      };
    }
  }
  return actions;
}

/** Establish the authorization and exact API revisions behind a published page action. */
export async function bindPageGateways(
  action: PublishedPageAction,
  scope: RuntimeScope,
  policyDigest: string,
  headers: Headers,
  options: { baseUrl: string; fetch: typeof fetch },
  expected?: BoundPageGateway[],
): Promise<BoundPageGateway[]> {
  return Promise.all(
    action.gateways.map(async ({ gatewayFileId, bindings }) => {
      const previous = expected?.find((item) => item.gatewayFileId === gatewayFileId);
      if (expected && !previous) throw new RuntimePolicyError(409, 'Page query source changed.');
      const tool = await assertLocodeToolScope(
        {
          scope,
          toolId: gatewayFileId,
          policyDigest,
          headers,
          ...(previous ? { definitionDigest: previous.definitionDigest } : {}),
          purpose: 'bind-page-read',
        },
        options,
      );
      if (
        action.result?.apiId === gatewayFileId &&
        !resultType(tool.outputSchema, action.result.path)
      )
        throw new RuntimePolicyError(409, 'The published page output no longer matches this API.');
      const inputs = tool._meta?.inputBindings;
      if (
        Array.isArray(tool.inputSchema?.required) &&
        tool.inputSchema.required.some(
          (key) => typeof key !== 'string' || !Object.hasOwn(bindings, key),
        )
      )
        throw new RuntimePolicyError(409, 'Required API query bindings are missing.');
      for (const key of Object.keys(bindings)) {
        if (
          !inputs ||
          !Object.hasOwn(inputs, key) ||
          inputs[key]?.in !== 'query' ||
          (inputs[key]?.name ?? key) !== key
        )
          throw new RuntimePolicyError(409, 'Page query parameters no longer match the API.');
      }
      return { gatewayFileId, bindings, definitionDigest: tool._meta!.definitionDigest as string };
    }),
  );
}

export function pageQueryValues(
  gateway: PageActionGateway,
  values: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(gateway.bindings)
      .filter(([, field]) => Object.hasOwn(values, field) && values[field] != null)
      .map(([key, field]) => [key, values[field]]),
  );
}

export interface ActivePageBinding {
  pageId: string;
  bindingId: string;
  definitionDigest: string;
}
export function readActivePage(value: unknown): ActivePageBinding {
  if (
    !isRecord(value) ||
    !identifier(value.pageId) ||
    !validBinding(value.bindingId) ||
    typeof value.definitionDigest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.definitionDigest)
  ) {
    throw new RuntimePolicyError(400, 'Invalid mounted page.');
  }
  return {
    pageId: value.pageId,
    bindingId: value.bindingId,
    definitionDigest: value.definitionDigest,
  };
}
export const validBinding = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export type ActionValues = Record<string, string | boolean | number | null>;
export function actionValues(value: unknown, allowed: string[]): ActionValues {
  if (
    !isRecord(value) ||
    !Object.entries(value).every(
      ([key, item]) =>
        allowed.includes(key) &&
        (item === null ||
          typeof item === 'boolean' ||
          (typeof item === 'number' && Number.isFinite(item)) ||
          (typeof item === 'string' && item.length <= 4096)),
    )
  )
    throw new RuntimePolicyError(409, 'Invalid page action filters.');
  return value as ActionValues;
}
export interface IssuedPageAction {
  actionId: string;
  mode: 'current' | 'open';
  bindingId?: string;
  values: ActionValues;
  gateways: BoundPageGateway[];
  autoOpen?: true;
  receipt?: {
    status: 'success' | 'partial' | 'failed' | 'stale';
    completedAt: string;
    sourceApiId?: string;
  };
}
export interface ActionOwner {
  id: string;
  userId: string;
  applicationId?: string;
  topUnit?: string;
  policyDigest?: string;
}
interface PageActionRun {
  turnId: string;
  originRevision: string | undefined;
  owner: string;
  expires: number;
  target: NavigationTarget & { pageAction: IssuedPageAction };
  binding?: string;
  effective?: ActionValues;
  sourceStates: Map<string, 'pending' | 'success' | 'failed'>;
  answerDelivered?: boolean;
}
function ownerKey(s: ActionOwner) {
  return JSON.stringify([s.id, s.userId, s.applicationId, s.topUnit, s.policyDigest]);
}
/** Ephemeral grants bind a proposal to its issuer. IM history alone is never an execution grant. */
export class PageActionRuns {
  private runs = new Map<string, PageActionRun>();
  register(
    session: ActionOwner,
    turnId: string,
    originRevision: string | undefined,
    targets: NavigationTarget[],
  ) {
    const now = Date.now();
    for (const [id, run] of this.runs) if (run.expires <= now) this.runs.delete(id);
    for (const target of targets) {
      if (!target.navigationId || !target.pageAction) continue;
      if (this.runs.size >= 1024) this.runs.delete(this.runs.keys().next().value!);
      this.runs.set(target.navigationId, {
        turnId,
        originRevision,
        owner: ownerKey(session),
        sourceStates: new Map(),
        expires: now + 10 * 60_000,
        target: structuredClone({ ...target, pageAction: target.pageAction }),
        ...(target.pageAction.bindingId ? { binding: target.pageAction.bindingId } : {}),
      });
    }
  }
  get(session: ActionOwner, id: string) {
    const run = this.runs.get(id);
    if (!run || run.owner !== ownerKey(session) || run.expires <= Date.now())
      throw new RuntimePolicyError(409, 'Page action expired; request a new query.');
    return run;
  }
}

function resultType(schema: Record<string, any> | undefined, path: string[]) {
  let field =
    schema?.properties?.code && schema?.properties?.data ? schema.properties.data : schema;
  for (const key of path) {
    if (field?.type !== 'object' || !field.properties || !Object.hasOwn(field.properties, key))
      return undefined;
    field = field.properties[key];
  }
  return ['integer', 'number', 'string', 'boolean'].includes(field?.type)
    ? (field.type as string)
    : undefined;
}
export function incompletePageResult(value: Record<string, unknown>) {
  return (
    value.pageDesc != null ||
    value.hasMore === true ||
    value.truncated === true ||
    value.partial === true ||
    value.nextCursor != null
  );
}
/** Derive only a declared scalar on the authenticated GET that supplied the page itself. */
export function livePageAnswer(
  source: PageResultSource,
  gateway: BoundPageGateway,
  values: ActionValues,
  schema: Record<string, any> | undefined,
  data: unknown,
  queriedAt: string,
): string | undefined {
  if (
    source.apiId !== gateway.gatewayFileId ||
    Object.keys(values).some(
      (key) => values[key] != null && !Object.values(gateway.bindings).includes(key),
    )
  )
    return;
  const type = resultType(schema, source.path);
  if (!type) return;
  let value = data;
  for (const key of source.path) {
    if (!isRecord(value) || !Object.hasOwn(value, key) || incompletePageResult(value)) return;
    value = value[key];
  }
  if (
    value !== null &&
    !(
      (type === 'string' && typeof value === 'string' && !!value.trim() && value.length <= 256) ||
      (type === 'boolean' && typeof value === 'boolean') ||
      ((type === 'number' || type === 'integer') &&
        typeof value === 'number' &&
        Number.isFinite(value) &&
        (!Number.isInteger(value) || Number.isSafeInteger(value)) &&
        (type !== 'integer' || Number.isSafeInteger(value)))
    )
  )
    return;
  const filters = Object.entries(pageQueryValues(gateway, values))
    .map(([key, v]) => key + '=' + String(v))
    .join('，');
  return (
    (value === null
      ? source.label + '没有返回值'
      : source.label + '：' + String(value) + ' ' + source.unit) +
    '。来源 ' +
    source.apiId +
    '，查询时间 ' +
    queriedAt +
    (filters ? '，条件 ' + filters : '') +
    '。'
  );
}
export function verifyEffectiveValues(
  proposal: IssuedPageAction,
  declaration: PublishedPageAction,
  received: unknown,
  previous?: ActionValues,
): ActionValues {
  const values = actionValues(received, declaration.inputs);
  if (
    Object.entries(proposal.values).some(
      ([key, v]) => !Object.hasOwn(values, key) || values[key] !== v,
    ) ||
    (proposal.mode === 'open' &&
      Object.keys(values).some(
        (key) => values[key] != null && values[key] !== '' && !Object.hasOwn(proposal.values, key),
      )) ||
    (previous &&
      (Object.keys(previous).length !== Object.keys(values).length ||
        Object.entries(previous).some(
          ([key, v]) => !Object.hasOwn(values, key) || values[key] !== v,
        )))
  ) {
    throw new RuntimePolicyError(409, 'The effective filters do not match this execution.');
  }
  return values;
}
