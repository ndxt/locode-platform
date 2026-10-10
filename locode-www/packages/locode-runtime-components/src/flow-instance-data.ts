import type { FlowInstanceGraphResult } from '@shenbi/editor-plugin-workflow/instance-view';
import { runtimeComponentText } from './i18n';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parse(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** Unwrap transport envelopes only; preserve native geometry and runtime evidence. */
export function readFlowInstanceSnapshot(value: unknown): {
  data?: FlowInstanceGraphResult;
  error?: string;
} {
  if (value == null) return {};
  let current = parse(value);
  for (let depth = 0; depth < 3 && record(current); depth += 1) {
    if ('flow' in current || 'flowJsonDesc' in current || 'error' in current) break;
    if (!('data' in current)) break;
    current = parse(current.data);
  }
  if (!record(current)) {
    return { error: runtimeComponentText('theWorkflowGraphDataFormatIsInvalid') };
  }
  if (typeof current.error === 'string' && current.error) return { error: current.error };
  const flow = parse(current.flow ?? current.flowJsonDesc);
  if (!record(flow)) return { error: runtimeComponentText('noWorkflowDefinitionDataFound') };
  return {
    data: {
      ...current,
      flowInstId: typeof current.flowInstId === 'string' ? current.flowInstId : '',
      flow,
    } as FlowInstanceGraphResult,
  };
}
