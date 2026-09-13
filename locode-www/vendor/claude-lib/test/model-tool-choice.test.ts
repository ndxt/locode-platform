import { describe, expect, it } from 'vitest';
import { resolveToolChoice } from '../packages/core/src/adapters/modelRequest.js';
import { resolveModelProviderProfile } from '../packages/core/src/adapters/modelProfiles/registry.js';

describe('provider tool choice compatibility', () => {
  const qwen = {
    provider: 'qwen',
    baseURL: 'https://coding.dashscope.aliyuncs.com/v1',
    model: 'qwen3.6-plus',
  };
  const request = { system: '', messages: [], tools: [], toolChoice: 'required' as const };
  it('maps unsupported Qwen required to auto without changing the recovery request', () => {
    expect(resolveToolChoice(qwen, resolveModelProviderProfile(qwen), request)).toBe('auto');
    expect(request.toolChoice).toBe('required');
  });
  it('preserves supported required and explicit none/named selections', () => {
    const options = { baseURL: 'https://example.test/v1', model: 'other-model' };
    expect(resolveToolChoice(options, resolveModelProviderProfile(options), request)).toBe(
      'required',
    );
    for (const choice of ['auto', 'none', { type: 'function', function: { name: 'Read' } }]) {
      expect(
        resolveToolChoice(qwen, resolveModelProviderProfile(qwen), {
          ...request,
          toolChoice: choice,
        }),
      ).toEqual(choice);
    }
  });
});
