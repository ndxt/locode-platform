import { describe, expect, it } from 'vitest';
import { createBridgeScript, parseBridgeMessage } from './bridge';

describe('createBridgeScript', () => {
  it('writes the token into locode storage and keeps hostile characters inside a string', () => {
    const token = 'ab"c\n</script>\u2028';
    const script = createBridgeScript(token, { topInset: 16, bottomInset: 28 });

    expect(script).toContain('locode2_store');
    expect(script).toContain('locode-auth-required');
    expect(script).toContain('__LOCODE_NATIVE_SHELL__');
    expect(script).toContain('--locode-safe-area-bottom');
    expect(script).toContain('28px');
    expect(script).toContain(JSON.stringify(token).replace(/</g, '\\u003c'));
    expect(script.includes('ab"c')).toBe(false);
    expect(script.includes('</script>')).toBe(false);
  });
});

describe('parseBridgeMessage', () => {
  it('accepts title, rotated token, navigation, and auth-required messages', () => {
    expect(parseBridgeMessage(JSON.stringify({ type: 'title', title: '订单' }))).toEqual({
      type: 'title',
      title: '订单',
    });
    expect(parseBridgeMessage(JSON.stringify({ type: 'token', token: ' next ' }))).toEqual({
      type: 'token',
      token: 'next',
    });
    expect(parseBridgeMessage(JSON.stringify({ type: 'navigation', canGoBack: true }))).toEqual({
      type: 'navigation',
      canGoBack: true,
    });
    expect(parseBridgeMessage(JSON.stringify({ type: 'auth-required' }))).toEqual({
      type: 'auth-required',
    });
  });

  it('rejects malformed messages and blank tokens', () => {
    expect(parseBridgeMessage('not-json')).toBeUndefined();
    expect(parseBridgeMessage(JSON.stringify({ type: 'token', token: '  ' }))).toBeUndefined();
    expect(
      parseBridgeMessage(JSON.stringify({ type: 'navigation', canGoBack: 'yes' })),
    ).toBeUndefined();
    expect(parseBridgeMessage(JSON.stringify({ type: 'other' }))).toBeUndefined();
  });
});
