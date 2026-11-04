import { describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import {
  buildTaskContextQuery,
  extractNodePageBinding,
  openNodeTaskPage,
  type PageBindingMapping,
} from './task-page-link';

const record = {
  nodeInstId: 'node-1',
  flowInstId: 'flow-1',
  flowOptId: '9007199254740993',
  userCode: 'reviewer',
  grantor: 'delegator',
  taskId: 'task-1',
  optParamsJson: { pageId: 'handle-page' },
};

describe('task page parameters', () => {
  it('carries native context and preserves empty, whitespace and JSON constant values', () => {
    const constants = {
      empty: '',
      padded: '  value  ',
      count: 0,
      enabled: false,
      nil: null,
      data: { ids: ['a', 'b'] },
      items: [0, false],
    };
    const mappings: PageBindingMapping[] = Object.entries(constants).map(([name, expr]) => ({
      name,
      from: 'const',
      expr,
    }));
    expect(buildTaskContextQuery(record, mappings)).toEqual({
      nodeInstId: 'node-1',
      flowInstId: 'flow-1',
      flowOptId: '9007199254740993',
      userCode: 'reviewer',
      grantor: 'delegator',
      taskId: 'task-1',
      mode: 'form',
      empty: '',
      padded: '  value  ',
      count: '0',
      enabled: 'false',
      nil: 'null',
      data: '{"ids":["a","b"]}',
      items: '[0,false]',
    });
  });

  it('protects native context even when absent, and does not interpret unknown sources', () => {
    const names = [
      'nodeInstId',
      'flowInstId',
      'flowOptId',
      'userCode',
      'grantor',
      'taskId',
      'mode',
    ];
    const mappings = names.map((name) => ({ name, from: 'const', expr: 'override' }));
    mappings.push({ name: 'unrecognized', from: 'unknown', expr: 'must-not-become-constant' });
    mappings.push({ name: 'variable', from: 'var', expr: 'pending-variable' });
    mappings.push({ name: '', from: 'const', expr: 'unfinished' });
    expect(buildTaskContextQuery({}, mappings, undefined, 'view')).toEqual({ mode: 'view' });
    expect(buildTaskContextQuery(record, mappings).userCode).toBe('reviewer');
  });

  it('defaults only a missing source to const and preserves unsupported source values', () => {
    const unsupportedSources = [null, false, 0, [], {}, '', 'future-source'];
    const binding = {
      pageId: 'handle-page',
      params: [
        { name: 'implicit', expr: '' },
        ...unsupportedSources.map((from, index) => ({
          name: `unsupported${index}`,
          from,
          expr: 'must-not-become-constant',
        })),
      ],
    };
    const extracted = extractNodePageBinding({ optParamsJson: binding });
    expect(buildTaskContextQuery({}, extracted!.mappings)).toEqual({
      mode: 'form',
      implicit: '',
    });
    expect(extracted?.binding).toBe(binding);
    expect(binding.params.slice(1).map((row) => ('from' in row ? row.from : undefined))).toEqual(
      unsupportedSources,
    );
  });

  it('maps aliases from task and flow fields without confusing the operator with initiator', () => {
    const mappings = [
      { name: 'handler', from: 'task', expr: 'userCode' },
      { name: 'initiator', from: 'flow', expr: 'userCode' },
      { name: 'recordId', from: 'flow', expr: 'flowOptId' },
    ];
    expect(buildTaskContextQuery(record, mappings, { userCode: 'initiator' })).toMatchObject({
      handler: 'reviewer',
      initiator: 'initiator',
      recordId: '9007199254740993',
    });
    expect(buildTaskContextQuery(record, mappings)).not.toHaveProperty('initiator');
  });
});

describe('task page navigation', () => {
  it('uses the configured view page and falls back to the operation page when unspecified', () => {
    const withView = {
      ...record,
      optParamsJson: { pageId: 'handle-page', viewPageId: 'view-page' },
    };
    expect(extractNodePageBinding(withView)?.pageId).toBe('handle-page');
    expect(extractNodePageBinding(withView, { viewMode: true })).toMatchObject({
      pageId: 'view-page',
      mode: 'view',
    });
    expect(
      extractNodePageBinding({
        ...withView,
        optParamsJson: {
          ...withView.optParamsJson,
          mode: 'view',
          viewPageId: 'NO',
        },
      }),
    ).toMatchObject({ pageId: 'handle-page', mode: 'view' });
  });

  it('can view a configured view page without an operation page and preserves raw binding', () => {
    const binding = {
      pageId: 'NO',
      viewPageId: 'view-only',
      custom: { empty: '' },
      params: [
        { name: 'blank', from: 'const', expr: '', custom: 1 },
        { name: '', from: 'const', expr: '' },
      ],
    };
    expect(extractNodePageBinding({ optParamsJson: binding })).toBeNull();
    const extracted = extractNodePageBinding({ optParamsJson: binding }, { viewMode: true });
    expect(extracted?.binding).toBe(binding);
    expect(extracted?.pageId).toBe('view-only');
    expect(extracted?.mappings).toEqual([{ name: 'blank', from: 'const', expr: '' }]);
    expect(binding.params).toHaveLength(2);
  });

  it('uses unified binding only and leaves unbound tasks to the caller', async () => {
    const execute = vi.fn();
    const context = { commands: { execute } } as unknown as PluginContext;
    expect(await openNodeTaskPage(context, { optApiId: 'obsolete-page' })).toBe(false);
    expect(await openNodeTaskPage(context, { optParamsJson: { pageId: 'NO', custom: true } })).toBe(
      false,
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('opens with native context and a business-key alias without an extra instance request', async () => {
    const execute = vi.fn().mockResolvedValue({ opened: true });
    const context = { commands: { execute } } as unknown as PluginContext;
    const task = {
      ...record,
      optParamsJson: {
        pageId: 'handle-page',
        viewPageId: 'view-page',
        mode: 'view',
        params: [{ name: 'recordId', from: 'flow', expr: 'flowOptId' }],
      },
    };
    expect(await openNodeTaskPage(context, task)).toBe(true);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith('workspace.openRuntimeResource', {
      fileId: 'view-page',
      query: expect.objectContaining({
        nodeInstId: 'node-1',
        flowOptId: '9007199254740993',
        recordId: '9007199254740993',
        mode: 'view',
      }),
    });
  });

  it('fetches missing flow fields once and uses flow semantics for same-named task fields', async () => {
    const execute = vi.fn(async (command: string) =>
      command === FLOW_HOST_COMMAND_IDS.listInstances
        ? { rows: [{ flowInstId: 'flow-1', userCode: 'initiator', instState: 'running' }] }
        : { opened: true },
    );
    const context = { commands: { execute } } as unknown as PluginContext;
    await openNodeTaskPage(context, {
      ...record,
      instState: 'node-state',
      optParamsJson: {
        pageId: 'handle-page',
        params: [
          { name: 'initiator', from: 'flow', expr: 'userCode' },
          { name: 'flowState', from: 'flow', expr: 'instState' },
        ],
      },
    });
    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenLastCalledWith('workspace.openRuntimeResource', {
      fileId: 'handle-page',
      query: expect.objectContaining({
        userCode: 'reviewer',
        initiator: 'initiator',
        flowState: 'running',
      }),
    });
  });

  it('surfaces a failed required lookup instead of silently opening with dropped mappings', async () => {
    const execute = vi.fn().mockRejectedValue(new Error('Lookup failed'));
    const context = { commands: { execute } } as unknown as PluginContext;
    await expect(
      openNodeTaskPage(context, {
        ...record,
        optParamsJson: {
          pageId: 'handle-page',
          params: [{ name: 'initiator', from: 'flow', expr: 'userCode' }],
        },
      }),
    ).rejects.toThrow('Lookup failed');
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).not.toHaveBeenCalledWith('workspace.openRuntimeResource', expect.anything());
  });
});
