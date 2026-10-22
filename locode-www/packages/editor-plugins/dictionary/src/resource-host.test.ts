import { describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  createDictionaryHostInvoker,
  createValidationRuleHostInvoker,
  createPermissionExpressionHostInvoker,
} from './resource-host';

const cases = [
  [
    'dictionary',
    createDictionaryHostInvoker,
    { catalogCode: 'resource-1' },
    'locode.admin.dictionary.create',
  ],
  [
    'rule',
    createValidationRuleHostInvoker,
    { ruleId: 'resource-1' },
    'locode.admin.validationRule.create',
  ],
  [
    'expression',
    createPermissionExpressionHostInvoker,
    { formulaCode: 'resource-1' },
    'locode.admin.permissionExpression.create',
  ],
] as const;

describe.each(cases)('%s project resource writes', (_, createInvoker, payload, createCommand) => {
  function setup() {
    let generation = '9007199254740993';
    const execute = vi.fn<(id: string, payload?: unknown) => Promise<unknown>>(async () => payload);
    const context: PluginContext = {
      commands: { execute },
      backend: {
        applicationId: 'app',
        topUnit: 'tenant',
        captureProjectGeneration: () => generation,
        request: vi.fn(),
      },
    };
    return {
      context,
      execute,
      invoke: createInvoker(context),
      changeGeneration: () => {
        generation = '9007199254740994';
      },
    };
  }

  it('validates before creation and carries the original BIGINT string to association', async () => {
    const f = setup();
    expect((await f.invoke('create', payload)).ok).toBe(true);
    expect(f.execute.mock.calls[0]![0]).toBe(createCommand);
    expect(f.execute).toHaveBeenLastCalledWith(
      'locode.admin.application.addDispense',
      expect.objectContaining({ expectedGeneration: '9007199254740993', resourceId: 'resource-1' }),
    );
  });

  it('does not create any resource if the project baseline is missing', async () => {
    const f = setup();
    delete f.context.backend!.captureProjectGeneration;
    await expect(f.invoke('create', payload)).rejects.toMatchObject({
      code: 'PROJECT_GENERATION_REQUIRED',
    });
    expect(f.execute).not.toHaveBeenCalled();
  });

  it.each(['01', '-1', '9223372036854775808'])(
    'rejects invalid baseline %s before the first write',
    async (generation) => {
      const f = setup();
      f.context.backend!.captureProjectGeneration = () => generation;
      await expect(f.invoke('create', payload)).rejects.toMatchObject({
        code: 'PROJECT_GENERATION_REQUIRED',
      });
      expect(f.execute).not.toHaveBeenCalled();
    },
  );

  it('preserves the created identity without another write if the epoch changes after creation', async () => {
    const f = setup();
    f.execute.mockImplementation(async () => {
      f.changeGeneration();
      return payload;
    });
    const result = await f.invoke('create', payload);
    expect(result).toMatchObject({
      ok: false,
      data: { resourceCreated: true, resourceId: 'resource-1' },
    });
    expect(result.reason).toContain('resource-1');
    expect(f.execute).toHaveBeenCalledTimes(1);
  });

  it('preserves the created identity when association fails', async () => {
    const f = setup();
    f.execute.mockImplementation(async (command) => {
      if (command.endsWith('addDispense')) throw new Error('association rejected');
      return payload;
    });
    expect(await f.invoke('create', payload)).toMatchObject({
      ok: false,
      data: { resourceCreated: true, resourceId: 'resource-1' },
    });
    expect(f.execute).toHaveBeenCalledTimes(2);
  });

  it('passes the same version to the existing unlink handler', async () => {
    const f = setup();
    await f.invoke('delete', { ...payload, resourceId: 'resource-1' });
    expect(f.execute).toHaveBeenCalledWith(
      'locode.admin.application.removeDispense',
      expect.objectContaining({ expectedGeneration: '9007199254740993' }),
    );
  });
});
