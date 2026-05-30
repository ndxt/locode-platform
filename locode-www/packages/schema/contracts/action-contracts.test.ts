import { describe, expect, it } from 'vitest';
import { ACTION_CONTRACTS, buildActionPromptSummary } from './action-contracts';
import type { CallGatewayAction } from '../types/action';

describe('action contracts', () => {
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
});
