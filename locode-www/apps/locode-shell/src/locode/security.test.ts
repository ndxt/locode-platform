import CryptoJS from 'crypto-js';
import { afterEach, describe, expect, it } from 'vitest';
import { encodeLocodeSecret } from './security';

type GlobalSecurityCompat = typeof globalThis & {
  $AESLogin?: boolean;
  key?: unknown;
  iv?: unknown;
};

function clearGlobalSecurity() {
  const globalSecurity = globalThis as GlobalSecurityCompat;
  delete globalSecurity.$AESLogin;
  delete globalSecurity.key;
  delete globalSecurity.iv;
}

afterEach(() => {
  clearGlobalSecurity();
});

describe('encodeLocodeSecret', () => {
  it('falls back to legacy encode prefix when AES config is unavailable', () => {
    expect(encodeLocodeSecret('secret')).toBe('encode:c2VjcmV0');
  });

  it('uses cipher prefix for resource passwords when AES config exists', () => {
    const globalSecurity = globalThis as GlobalSecurityCompat;
    globalSecurity.key = '1234567890abcdef';
    globalSecurity.iv = 'fedcba0987654321';

    const encrypted = CryptoJS.AES.encrypt(
      CryptoJS.enc.Utf8.parse('secret'),
      CryptoJS.enc.Utf8.parse('1234567890abcdef'),
      {
        iv: CryptoJS.enc.Utf8.parse('fedcba0987654321'),
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
      },
    ).ciphertext.toString(CryptoJS.enc.Base64);

    expect(encodeLocodeSecret('secret', { preferCipherPrefix: true })).toBe(
      `cipher:${encrypted}`,
    );
  });

  it('uses aescbc prefix when legacy AES login mode is enabled', () => {
    const globalSecurity = globalThis as GlobalSecurityCompat;
    globalSecurity.$AESLogin = true;
    globalSecurity.key = '1234567890abcdef';
    globalSecurity.iv = 'fedcba0987654321';

    expect(encodeLocodeSecret('secret')).toMatch(/^aescbc:/);
  });

  it('keeps already encoded values unchanged', () => {
    expect(encodeLocodeSecret('cipher:gwCHZmD+XZckUyzNjGDjAg==')).toBe(
      'cipher:gwCHZmD+XZckUyzNjGDjAg==',
    );
  });
});
