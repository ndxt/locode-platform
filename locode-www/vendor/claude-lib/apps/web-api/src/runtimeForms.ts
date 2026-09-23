import {
  checkSelectionValues,
  selectionInputSchema,
  type RuntimeParameterSelection,
} from './runtimeSelections.js';
import { randomUUID } from 'node:crypto';
import { compileAgentForm, validateAgentFormValues, type AgentFormObject } from '@shenbi/schema';
import { RuntimePolicyError } from './runtimePolicy.js';
import { RuntimeScopeError, type AuthorizedRuntimeTool } from './runtimeScope.js';

/** One pending API call in the existing conversation; never a published or one-time page. */
export interface RuntimeFormDraft {
  formId: string;
  revision: string;
  optApiId: string;
  definitionDigest: string;
  createdAt: string;
  expiresAt: string;
  values: AgentFormObject;
  selections?: RuntimeParameterSelection[];
  parameterStatus?: 'needs_input' | 'ready';
  execution?: {
    status: 'submitting' | 'received' | 'unknown';
    result?: unknown;
    asyncRun?: boolean;
  };
}

/** A successful call receipt does not imply that asynchronous business work has completed. */
export function isFormComplete(form?: RuntimeFormDraft): boolean {
  return (
    form?.execution?.status === 'received' &&
    (form.execution.result as { code?: unknown })?.code === 0
  );
}

export function isFormRejected(form?: RuntimeFormDraft): boolean {
  const code = (form?.execution?.result as { code?: unknown })?.code;
  return form?.execution?.status === 'received' && typeof code === 'number' && code !== 0;
}

export function parseFormReference(value: unknown): { optApiId: string; definitionDigest: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RuntimeScopeError(400);
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).some((k) => !['optApiId', 'definitionDigest'].includes(k)) ||
    typeof v.optApiId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(v.optApiId) ||
    typeof v.definitionDigest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(v.definitionDigest)
  )
    throw new RuntimeScopeError(400);
  return { optApiId: v.optApiId, definitionDigest: v.definitionDigest };
}

export function validateFormDraft(value: RuntimeFormDraft, now: string): void {
  parseFormReference({ optApiId: value.optApiId, definitionDigest: value.definitionDigest });
  if (
    !/^[a-f0-9]{32}$/.test(value.formId) ||
    !/^[a-f0-9]{32}$/.test(value.revision) ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    !Number.isFinite(Date.parse(value.expiresAt)) ||
    Date.parse(value.expiresAt) <= Date.parse(value.createdAt)
  )
    throw new RuntimeScopeError(400);
  if (Date.parse(value.expiresAt) <= Date.parse(now))
    throw new RuntimePolicyError(409, 'Form expired; cancel it and prepare again.');
}

export function prepareFormDraft(
  reference: { optApiId: string; definitionDigest: string },
  tool: AuthorizedRuntimeTool,
  values: unknown,
  now: string,
): RuntimeFormDraft {
  checkFormValues(tool, values);
  return {
    ...reference,
    formId: randomUUID().replaceAll('-', ''),
    revision: randomUUID().replaceAll('-', ''),
    createdAt: now,
    expiresAt: new Date(Date.parse(now) + 24 * 60 * 60 * 1000).toISOString(),
    values: structuredClone(values) as AgentFormObject,
    parameterStatus: formParameterStatus(tool, values),
  };
}

/** A display hint only; submission always validates the current published contract again. */
export function formParameterStatus(tool: AuthorizedRuntimeTool, values: unknown): 'needs_input' | 'ready' {
  const compiled = compileAgentForm(tool.inputSchema);
  return compiled.supported && !validateAgentFormValues(compiled.form, values, 'submit').length
    ? 'ready' : 'needs_input';
}

export function checkFormValues(tool: AuthorizedRuntimeTool, values: unknown): void {
  const compiled = compileAgentForm(tool.inputSchema);
  if (!compiled.supported)
    throw new RuntimePolicyError(409, 'This input requires the published business page.');
  if (JSON.stringify(values)?.length > 32000)
    throw new RuntimePolicyError(413, 'Form draft is too large.');
  if (validateAgentFormValues(compiled.form, values, 'draft').length)
    throw new RuntimeScopeError(400);
}

export function publicFormDraft(draft: RuntimeFormDraft, tool: AuthorizedRuntimeTool) {
  checkFormValues(tool, draft.values);
  checkSelectionValues(draft.selections, draft.values);
  return {
    ...draft,
    title: tool.title || '业务办理',
    inputSchema: selectionInputSchema(tool.inputSchema, draft.selections),
    parameterOptions: Object.fromEntries(
      (draft.selections ?? []).map((item) => [item.field, item.options]),
    ),
    executionEnabled: false as const,
  };
}

/** Merge conversational corrections without discarding unrelated parameters. */
export function mergeFormValues(base: AgentFormObject, patch: AgentFormObject): AgentFormObject {
  const result = structuredClone(base);
  for (const [key, value] of Object.entries(patch)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new RuntimeScopeError(400);
    const prior = result[key];
    result[key] =
      value &&
      prior &&
      typeof value === 'object' &&
      typeof prior === 'object' &&
      !Array.isArray(value) &&
      !Array.isArray(prior)
        ? mergeFormValues(prior, value)
        : structuredClone(value);
  }
  return result;
}

/** Models may leave required values unknown, including nested rows; submit remains strict. */
export function partialFormSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const result = { ...schema };
  delete result.required;
  // Model tools collect incomplete values. The original contract remains authoritative at submit.
  delete result.if;
  delete result.then;
  delete result.else;
  if (schema.properties && typeof schema.properties === 'object')
    result.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([key, value]) => [
        key,
        partialFormSchema(value as Record<string, unknown>),
      ]),
    );
  if (schema.items && typeof schema.items === 'object')
    result.items = partialFormSchema(schema.items as Record<string, unknown>);
  return result;
}
