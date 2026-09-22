import { describe, expect, it } from 'vitest';
import { readApplicationImConfig } from './config';

describe('application IM settings', () => {
  it('enables only explicit true, including serialized backend configuration', () => {
    for (const setup of [
      undefined,
      {},
      'invalid',
      { im: { enabled: 'true' } },
      { im: { enabled: 1 } },
      { im: { enabled: false } },
    ]) {
      expect(readApplicationImConfig(setup).enabled).toBe(false);
    }
    expect(readApplicationImConfig({ im: { enabled: true } }).enabled).toBe(true);
    expect(readApplicationImConfig('{"im":{"enabled":true}}').enabled).toBe(true);
  });
});
