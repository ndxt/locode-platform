import { describe, expect, it } from 'vitest';
import { CLEAR_SHELL_STORAGE_SCRIPT, createBridgeScript, parseBridgeMessage } from './bridge';

describe('CLEAR_SHELL_STORAGE_SCRIPT', () => {
  it('clears login storage and the bootstrap cookie while retaining unrelated preferences', () => {
    const local = new Map([
      ['locode2_store', JSON.stringify({ accessToken: 'old-session' })],
      ['theme', 'light'],
    ]);
    const session = new Map([['page-state', 'old-session-data']]);
    const document = { cookie: 'locodeShell=old-session' };

    new Function('localStorage', 'sessionStorage', 'document', CLEAR_SHELL_STORAGE_SCRIPT)(
      { removeItem: (key: string) => local.delete(key) },
      { clear: () => session.clear() },
      document,
    );

    expect(local.has('locode2_store')).toBe(false);
    expect(local.get('theme')).toBe('light');
    expect(session.size).toBe(0);
    expect(document.cookie).toBe('locodeShell=; Max-Age=0; path=/');
  });

  it('expires the bootstrap cookie even when storage is unavailable', () => {
    const document = { cookie: 'locodeShell=old-session' };

    new Function('localStorage', 'document', CLEAR_SHELL_STORAGE_SCRIPT)(undefined, document);

    expect(document.cookie).toBe('locodeShell=; Max-Age=0; path=/');
  });
});

describe('createBridgeScript', () => {
  it('writes the token into locode storage and keeps hostile characters inside a string', () => {
    const token = 'ab"c\n</script>\u2028';
    const script = createBridgeScript(token, { topInset: 16, bottomInset: 28 });

    expect(script).toContain('locode2_store');
    expect(script).toContain('locode-auth-required');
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
