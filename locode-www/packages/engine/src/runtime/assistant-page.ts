import dayjs from 'dayjs';
import {
  compileAssistantPageActions,
  type CompiledAssistantPageAction,
  type PageSchema,
} from '@shenbi/schema';
import type { GatewayExecutor, StateAction } from '../types/contracts';

type Values = Record<string, string | number | boolean | null>;
export interface AssistantPageRequest {
  actionId: string;
  values: Record<string, unknown>;
  requestId: string;
}
export interface AssistantPageReceipt {
  status: 'success' | 'partial' | 'failed' | 'stale';
  calls: Array<{ gatewayFileId: string; status: 'success' | 'failed' }>;
}
export interface AssistantPageInstance {
  readonly revision: number;
  snapshot(actionId: string): Values;
  execute(
    request: AssistantPageRequest,
    gateway: GatewayExecutor,
    isCurrent?: () => boolean,
  ): Promise<AssistantPageReceipt>;
}

interface RuntimeForm {
  getFieldsValue(): Record<string, unknown>;
  setFieldsValue(patch: Record<string, unknown>): void;
}

function readPath(value: unknown, path: string[]) {
  for (const part of path) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, part))
      throw new Error('Invalid query response');
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

/** Bound to one mounted root. Gateways must execute with the current business identity. */
export function createAssistantPageInstance(
  page: PageSchema,
  getRef: (id: string) => unknown,
  dispatch: (action: StateAction) => void,
) {
  if (page.assistantActions === undefined) return undefined;
  let actions: Record<string, CompiledAssistantPageAction>;
  try {
    actions = compileAssistantPageActions(page);
  } catch {
    return undefined;
  }
  let revision = 0;
  let sequence = 0;
  let mounted = true;
  let otherOperations = 0;
  const receipts = new Map<string, { signature: string; promise: Promise<AssistantPageReceipt> }>();

  function target(id: string) {
    const action = Object.hasOwn(actions, id) && actions[id];
    if (!mounted || !action) throw new Error('Page query is unavailable');
    const form = getRef(action.declaration.formRef) as RuntimeForm | undefined;
    if (
      !form ||
      typeof form.getFieldsValue !== 'function' ||
      typeof form.setFieldsValue !== 'function'
    )
      throw new Error('Page form is not ready');
    return { action, form };
  }

  function fields(
    action: CompiledAssistantPageAction,
    source: Record<string, unknown>,
    fromForm: boolean,
  ): Values {
    const values: Values = {};
    for (const [key, raw] of Object.entries(source)) {
      if (raw === undefined && fromForm) continue;
      if (!action.declaration.inputs.includes(key)) {
        if (fromForm && (raw === null || raw === '')) continue;
        throw new Error('Filter is not declared for this query');
      }
      const schema = page.paramsSchema![key]!;
      const format = action.dateFormats[key];
      const value = fromForm && format && dayjs.isDayjs(raw) ? raw.format(format) : raw;
      if (value === null && fromForm && !schema.nullable) continue;
      if (value === '' && fromForm && schema.kind !== 'string') continue;
      if (value !== null ? typeof value !== schema.kind : !schema.nullable)
        throw new Error('Invalid query filter type');
      if (typeof value === 'number' && !Number.isFinite(value))
        throw new Error('Invalid numeric filter');
      if (
        typeof value === 'string' &&
        format &&
        value &&
        (!dayjs(value).isValid() || dayjs(value).format(format) !== value)
      )
        throw new Error('Invalid date filter');
      if (value !== null && schema.enum && !schema.enum.some((item) => item === value))
        throw new Error('Invalid query option');
      if (value !== null && schema.enumFromState) {
        const choices = page.state?.[schema.enumFromState]?.default;
        if (!Array.isArray(choices) || !choices.some((item) => item && item.value === value))
          throw new Error('Unknown page choice');
      }
      values[key] = value as Values[string];
    }
    return values;
  }

  function snapshot(id: string) {
    const { action, form } = target(id);
    return fields(action, form.getFieldsValue(), true);
  }

  async function run(
    request: AssistantPageRequest,
    gateway: GatewayExecutor,
    isCurrent: () => boolean,
  ): Promise<AssistantPageReceipt> {
    const { action, form } = target(request.actionId);
    if (otherOperations || !isCurrent()) return { status: 'stale', calls: [] };
    const patch = fields(action, request.values, false);
    const effective = fields(action, { ...form.getFieldsValue(), ...patch }, true);
    for (const name of action.declaration.inputs) {
      const value = effective[name];
      if (
        page.paramsSchema![name]!.required === true &&
        (value == null || (typeof value === 'string' && !value.trim()))
      )
        throw new Error('A required query filter is missing');
    }
    const runId = ++sequence;
    const editRevision = ++revision;
    const current = () => {
      if (
        !mounted ||
        sequence !== runId ||
        revision !== editRevision ||
        !isCurrent() ||
        form !== getRef(action.declaration.formRef)
      )
        return false;
      // Programmatic form edits may not emit onValuesChange.
      try {
        const live = fields(action, form.getFieldsValue(), true);
        return action.declaration.inputs.every((name) => Object.is(live[name], effective[name]));
      } catch {
        return false;
      }
    };
    form.setFieldsValue(patch);
    const calls: AssistantPageReceipt['calls'] = [];
    for (const step of action.gateways) {
      if (!current()) return { status: 'stale', calls };
      const query: Record<string, string> = {};
      for (const [parameter, field] of Object.entries(step.bindings)) {
        const v = effective[field];
        if (v !== undefined && v !== null) query[parameter] = String(v);
      }
      try {
        const result = await gateway(step.gatewayFileId, {
          method: 'GET',
          path: '',
          query,
          body: undefined,
          params: {},
          headers: {},
          accessScope: 'operation',
          accessScopeExplicit: true,
        });
        if (result.error || result.status < 200 || result.status >= 300)
          throw new Error('Page query failed');
        const data = Object.fromEntries(
          step.assignments.map(({ key, path }) => [key, readPath(result.data, path)]),
        );
        if (current() && Object.keys(data).length) dispatch({ type: 'MERGE', data });
        calls.push({ gatewayFileId: step.gatewayFileId, status: 'success' });
      } catch {
        calls.push({ gatewayFileId: step.gatewayFileId, status: 'failed' });
      }
      if (!current()) return { status: 'stale', calls };
    }
    const successes = calls.filter((call) => call.status === 'success').length;
    return {
      status: successes === calls.length ? 'success' : successes ? 'partial' : 'failed',
      calls,
    };
  }

  const instance: AssistantPageInstance = {
    get revision() {
      return revision;
    },
    snapshot,
    async execute(request, gateway, isCurrent = () => true) {
      if (
        !mounted ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(request.requestId) ||
        !request.values ||
        typeof request.values !== 'object' ||
        Array.isArray(request.values) ||
        typeof gateway !== 'function'
      )
        throw new Error('Invalid page query request');
      const signature = JSON.stringify([
        request.actionId,
        Object.entries(request.values).sort(([a], [b]) => a.localeCompare(b)),
      ]);
      const old = receipts.get(request.requestId);
      if (old) {
        if (old.signature !== signature) throw new Error('Page query request changed');
        return old.promise;
      }
      const promise = run(request, gateway, isCurrent);
      receipts.set(request.requestId, { signature, promise });
      return promise;
    },
  };

  return {
    instance,
    formEdited(formId: string) {
      if (Object.values(actions).some((action) => action.declaration.formRef === formId))
        revision++;
    },
    beginManualOperation() {
      revision++;
      otherOperations++;
      return () => {
        otherOperations--;
      };
    },
    activate() {
      mounted = true;
    },
    dispose() {
      mounted = false;
      sequence++;
      revision++;
      receipts.clear();
    },
  };
}
