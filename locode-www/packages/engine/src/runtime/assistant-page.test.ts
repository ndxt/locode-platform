import dayjs from 'dayjs';
import type { PageSchema } from '@shenbi/schema';
import { describe, expect, it, vi } from 'vitest';
import { createAssistantPageInstance } from './assistant-page';
import type { GatewayExecuteResult, GatewayExecutor } from '../types/contracts';

function setup() {
  const page: PageSchema = {
    body: {
      component: 'Form',
      id: 'filters',
      children: [
        {
          component: 'Form.Item',
          props: { name: 'period' },
          children: [{ component: 'DatePicker', props: { picker: 'year' } }],
        },
        { component: 'Form.Item', props: { name: 'category' }, children: [{ component: 'Input' }] },
      ],
    },
    state: { rows: { default: [] }, total: {} },
    paramsSchema: { period: { kind: 'string', required: true }, category: { kind: 'string' } },
    methods: {
      query: {
        params: ['period', 'category'],
        body: ['rows', 'total'].map((key) => ({
          type: 'callGateway',
          method: 'GET',
          gatewayFileId: key,
          params: { period: '{{ params.period }}', q: '{{ params.category }}' },
          onSuccess: [{ type: 'setState', key, value: '{{ response.value }}' }],
        })),
      },
    },
    assistantActions: {
      search: {
        label: 'Filter',
        effect: 'query',
        method: 'query',
        inputs: ['period', 'category'],
        formRef: 'filters',
      },
    },
  };
  const draft: Record<string, unknown> = { period: dayjs('2026-01-01'), category: 'edited' };
  const form = {
    getFieldsValue: () => ({ ...draft }),
    setFieldsValue: vi.fn((patch) => {
      Object.assign(draft, patch);
    }),
  };
  const dispatch = vi.fn();
  const binding = createAssistantPageInstance(page, () => form, dispatch)!;
  return { binding, api: binding.instance, draft, form, dispatch };
}
const response = (value: unknown): GatewayExecuteResult => ({
  status: 200,
  data: { value },
  logs: [],
});
const req = (requestId: string, values: Record<string, unknown>) => ({
  requestId,
  actionId: 'search',
  values,
});
describe('assistant page instance', () => {
  it('uses actual edits, keeps model strings as plain data, and consumes a request once', async () => {
    const { api, form, dispatch } = setup();
    const gateway = vi.fn<GatewayExecutor>().mockResolvedValue(response(0));
    const query = req('turn-1', { category: '{{ untouched text }}' });
    const [first, second] = await Promise.all([
      api.execute(query, gateway),
      api.execute(query, gateway),
    ]);
    expect(second).toEqual(first);
    expect(first.status).toBe('success');
    expect(form.setFieldsValue).toHaveBeenCalledExactlyOnceWith({
      category: '{{ untouched text }}',
    });
    expect(gateway.mock.calls.map(([id, r]) => [id, r.query])).toEqual([
      ['rows', { period: '2026', q: '{{ untouched text }}' }],
      ['total', { period: '2026', q: '{{ untouched text }}' }],
    ]);
    expect(dispatch.mock.calls.at(-1)?.[0]).toEqual({ type: 'MERGE', data: { total: 0 } });
    await expect(api.execute(req('turn-1', { category: 'changed' }), gateway)).rejects.toThrow(
      'changed',
    );
  });
  it('reports independent failure, validates all inputs before dispatch', async () => {
    const { api, form, dispatch } = setup();
    const gateway = vi
      .fn<GatewayExecutor>()
      .mockRejectedValueOnce(new Error('Denied'))
      .mockResolvedValue(response(2));
    await expect(api.execute(req('a', { period: 'not-a-date' }), gateway)).rejects.toThrow();
    await expect(api.execute(req('b', { unknown: 'q' }), gateway)).rejects.toThrow();
    expect(form.setFieldsValue).not.toHaveBeenCalled();
    expect(gateway).not.toHaveBeenCalled();
    expect(await api.execute(req('c', { period: '2025' }), gateway)).toEqual({
      status: 'partial',
      calls: [
        { gatewayFileId: 'rows', status: 'failed' },
        { gatewayFileId: 'total', status: 'success' },
      ],
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
  it('binds explicit clearing, zero and false as distinct filter changes', async () => {
    const draft: Record<string, unknown> = { term: 'old', minimum: 2, active: true };
    const page: PageSchema = {
      body: { component: 'Form', id: 'filter' },
      paramsSchema: {
        term: { kind: 'string', nullable: true },
        minimum: { kind: 'number' },
        active: { kind: 'boolean' },
      },
      assistantActions: {
        apply: {
          label: 'Apply',
          formRef: 'filter',
          method: 'apply',
          effect: 'query',
          inputs: ['term', 'minimum', 'active'],
        },
      },
      methods: {
        apply: {
          params: ['term', 'minimum', 'active'],
          body: [
            {
              type: 'callGateway',
              method: 'GET',
              gatewayFileId: 'lookup',
              params: {
                term: '{{ params.term }}',
                minimum: '{{ params.minimum }}',
                active: '{{ params.active }}',
              },
            },
          ],
        },
      },
    };
    const form = {
      getFieldsValue: () => ({ ...draft }),
      setFieldsValue: (patch: object) => Object.assign(draft, patch),
    };
    const api = createAssistantPageInstance(page, () => form, vi.fn())!.instance;
    const gateway = vi.fn<GatewayExecutor>().mockResolvedValue(response(0));
    const receipt = await api.execute(
      { requestId: 'clear', actionId: 'apply', values: { term: null, minimum: 0, active: false } },
      gateway,
    );
    expect(receipt.status).toBe('success');
    expect(draft).toEqual({ term: null, minimum: 0, active: false });
    expect(gateway.mock.calls[0]?.[1].query).toEqual({ minimum: '0', active: 'false' });
  });
  it('discards delayed results after a newer request, unmount or form edit', async () => {
    for (const change of ['query', 'edit', 'unmount', 'panel', 'patch']) {
      const { binding, api, dispatch, draft } = setup();
      let resolve!: (v: GatewayExecuteResult) => void;
      let current = true;
      const gateway = vi
        .fn<GatewayExecutor>()
        .mockImplementationOnce(
          () =>
            new Promise((r) => {
              resolve = r;
            }),
        )
        .mockResolvedValue(response(2));
      const pending = api.execute(req('old', { period: '2024' }), gateway, () => current);
      if (change === 'query') await api.execute(req('new', { period: '2025' }), gateway);
      if (change === 'edit') binding.formEdited('filters');
      if (change === 'unmount') binding.dispose();
      if (change === 'patch') draft.period = '2022';
      if (change === 'panel') current = false;
      resolve(response('old'));
      expect((await pending).status).toBe('stale');
      expect(dispatch.mock.calls.map(([a]) => Object.values(a.data))).not.toContainEqual(['old']);
    }
  });
});
