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

  it('enables organization group chats independently and only with a boolean true', () => {
    for (const unitAsImGroup of [undefined, null, false, 'true', 1]) {
      expect(readApplicationImConfig({ im: { unitAsImGroup } }).unitAsImGroup).toBe(false);
    }
    expect(readApplicationImConfig('{"im":{"unitAsImGroup":true}}')).toEqual({
      enabled: false,
      placement: 'right-bottom',
      unitAsImGroup: true,
    });
  });

  it.each(['right-bottom', 'left-bottom', 'header'] as const)(
    'reads %s placement from object and serialized configuration',
    (placement) => {
      const setup = { im: { enabled: true, placement } };
      const expected = { enabled: true, placement, unitAsImGroup: false };
      expect(readApplicationImConfig(setup)).toEqual(expected);
      expect(readApplicationImConfig(JSON.stringify(setup))).toEqual(expected);
      expect(readApplicationImConfig({ im: { enabled: false, placement } })).toEqual({
        ...expected,
        enabled: false,
      });
    },
  );

  it('defaults old or malformed placement to the right without enabling IM', () => {
    for (const setup of [undefined, 'invalid', [], { im: [] }, { im: { placement: 'bottom' } }]) {
      expect(readApplicationImConfig(setup)).toEqual({
        enabled: false,
        placement: 'right-bottom',
        unitAsImGroup: false,
      });
    }
    for (const placement of [undefined, null, 1, {}, 'top']) {
      expect(readApplicationImConfig({ im: { enabled: true, placement } })).toEqual({
        enabled: true,
        placement: 'right-bottom',
        unitAsImGroup: false,
      });
    }
  });
});
