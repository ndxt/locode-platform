import { describe, expect, it } from 'vitest';
import {
  assertWorkflowFlowSaveIntent,
  bindWorkflowFlowSaveIntent,
  normalizeWorkflowFlowIntent,
  rekeyWorkflowFlowIntent,
  workflowOptParamToBackend,
  workflowOptParamToFrontend,
} from './workflow-flow-intent';
const source = () => ({
  id: 'flow',
  name: 'Name',
  type: 'workflow-flow',
  attrs: { unknown: { nullValue: null } } as Record<string, unknown>,
  nodes: [{ id: 's', type: 'start', x: 0, y: 0, properties: {} as Record<string, unknown> }],
  edges: [],
});
function firstNodeProperties(document: Record<string, unknown>) {
  return (document.nodes as Array<{ properties: Record<string, unknown> }>)[0]!.properties;
}
describe('authored flow intent projection', () => {
  it('is immutable and idempotent, derives only missing identities without layout or business defaults', () => {
    const input = source(),
      bytes = JSON.stringify(input),
      projected = normalizeWorkflowFlowIntent(input).document;
    expect(JSON.stringify(input)).toBe(bytes);
    expect(normalizeWorkflowFlowIntent(projected).document).toEqual(projected);
    expect(projected.layout).toBeUndefined();
    expect(firstNodeProperties(projected).noticeType).toBeUndefined();
    expect(firstNodeProperties(projected)).toMatchObject({
      type: 'start',
      nodeType: 'A',
      label: '开始',
      nodeCode: 's',
    });
    expect(
      bindWorkflowFlowSaveIntent(input, { id: 'flow', moduleId: 'resolved-owner' }).attrs,
    ).toMatchObject({ moduleId: 'resolved-owner', unknown: { nullValue: null } });
  });
  it('rejects explicit identity/owner conflicts without mutating source, retaining custom label', () => {
    const input = source();
    input.attrs.flowName = 'Other';
    expect(() => assertWorkflowFlowSaveIntent(input)).toThrow('/attrs/flowName');
    delete input.attrs.flowName;
    input.attrs.moduleId = 'wrong';
    expect(() => bindWorkflowFlowSaveIntent(input, { id: 'flow', moduleId: 'actual' })).toThrow(
      '/attrs/moduleId',
    );
    delete input.attrs.moduleId;
    input.nodes[0]!.properties.label = 'Custom';
    expect(firstNodeProperties(assertWorkflowFlowSaveIntent(input)).label).toBe('Custom');
  });
  it('keeps definition diagnostics out of the lossless save codec', () => {
    const input = source();
    input.name = '';
    input.nodes[0]!.id = '';
    input.nodes[0]!.type = 'commonly';
    input.nodes[0]!.properties.optParam = '{unfinished';
    expect(firstNodeProperties(assertWorkflowFlowSaveIntent(input)).optParam).toBe('{unfinished');
    expect(assertWorkflowFlowSaveIntent(input).name).toBe('');
  });
  it('preserves presentation only while the independent formal parameter agrees', () => {
    const value = '{ "mode": "form", "params": [] }';
    const formal = workflowOptParamToBackend(value, 'C', 'C');
    expect(workflowOptParamToFrontend(formal, 'C', 'C', { value })).toBe(value);
    expect(() =>
      workflowOptParamToFrontend({ mode: 'view', params: [] }, 'C', 'C', { value }),
    ).toThrow('/properties/optParam');
    expect(workflowOptParamToFrontend({}, 'C', 'C')).toBe('{}');
  });
});

it('explicit copy/rename updates both aliases without hiding conflicts on ordinary saves', () => {
  const initial = normalizeWorkflowFlowIntent(source()).document;
  const copy = rekeyWorkflowFlowIntent(initial, { id: 'copy', name: 'Copied' });
  expect(copy.attrs).toMatchObject({ flowCode: 'copy', flowName: 'Copied' });
  expect(initial.id).toBe('flow');
  expect(() => assertWorkflowFlowSaveIntent({ ...initial, id: 'copy' })).toThrow('/attrs/flowCode');
});
