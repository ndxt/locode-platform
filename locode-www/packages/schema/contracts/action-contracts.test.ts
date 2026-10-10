import { describe, expect, it } from 'vitest';
import { ACTION_CONTRACTS, buildActionPromptSummary } from './action-contracts';
import type { CallGatewayAction, DownloadGatewayAction, ThrowAction } from '../types/action';

describe('action contracts', () => {
  it('exposes confirm centering without overriding the host default', () => {
    const contract = ACTION_CONTRACTS.confirm;

    expect(contract.params.centered).toMatchObject({
      name: 'centered',
      type: 'boolean',
      required: false,
    });
    expect(contract.params.centered).not.toHaveProperty('default');
    expect(contract.defaultTemplate).not.toHaveProperty('centered');
  });

  it('exposes callGateway HTTP method options for editor and AI prompts', () => {
    const contract = ACTION_CONTRACTS.callGateway;

    expect(contract.params.method).toMatchObject({
      name: 'method',
      type: 'enum',
      default: 'GET',
    });
    expect(contract.params.method?.enum?.map((item) => item.value)).toEqual([
      'GET',
      'POST',
      'PUT',
      'DELETE',
    ]);
    expect(contract.defaultTemplate).toMatchObject({
      type: 'callGateway',
      method: 'GET',
      gatewayFileId: '',
    });
    expect(buildActionPromptSummary()).toContain('`method`: `enum` *(optional)* default: `"GET"`');
  });

  it('allows callGateway actions to persist non-GET methods', () => {
    const action: CallGatewayAction = {
      type: 'callGateway',
      method: 'DELETE',
      gatewayFileId: 'gateway-delete',
    };

    expect(action.method).toBe('DELETE');
  });

  it('exposes downloadGateway for authenticated Gateway file downloads', () => {
    const contract = ACTION_CONTRACTS.downloadGateway;

    expect(contract).toMatchObject({
      type: 'downloadGateway',
      group: 'data',
      async: true,
      defaultTemplate: {
        type: 'downloadGateway',
        method: 'GET',
        gatewayFileId: '',
      },
    });
    expect(contract.params.filename).toMatchObject({
      type: 'PropValue',
      allowExpression: true,
    });
    expect(buildActionPromptSummary()).toContain('`downloadGateway`');

    const action: DownloadGatewayAction = {
      type: 'downloadGateway',
      method: 'GET',
      gatewayFileId: 'gateway-export',
      filename: '导出.xlsx',
    };
    expect(action.gatewayFileId).toBe('gateway-export');
  });

  it('marks callModuleMethod as async and exposes throw for flow interruption', () => {
    expect(ACTION_CONTRACTS.callModuleMethod.async).toBe(true);
    expect(ACTION_CONTRACTS.throw).toMatchObject({
      type: 'throw',
      group: 'flow',
      params: {
        message: expect.objectContaining({
          type: 'PropValue',
          required: true,
          allowExpression: true,
        }),
      },
    });
    expect(buildActionPromptSummary()).toContain('`throw`');

    const action: ThrowAction = {
      type: 'throw',
      message: '{{ error.message }}',
    };
    expect(action.message).toBe('{{ error.message }}');
  });
});
