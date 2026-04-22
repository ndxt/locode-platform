/// <reference path="../crypto-js.d.ts" />

import CryptoJS from 'crypto-js';
import { Base64 } from 'js-base64';

type CryptoWordArray = CryptoJS.lib.WordArray;

type WordArrayLike = {
  words: number[];
  sigBytes: number;
};

type GlobalSecurityCompat = typeof globalThis & {
  $AESLogin?: boolean;
  key?: unknown;
  iv?: unknown;
};

const SECURITY_PREFIXES = ['cipher:', 'aescbc:', 'encode:'] as const;

function isWordArrayLike(value: unknown): value is WordArrayLike {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    Array.isArray((value as { words?: unknown }).words) &&
    typeof (value as { sigBytes?: unknown }).sigBytes === 'number'
  );
}

function resolveWordArray(value: unknown): CryptoWordArray | undefined {
  if (typeof value === 'string' && value.length > 0) {
    return CryptoJS.enc.Utf8.parse(value);
  }
  if (isWordArrayLike(value)) {
    return value as CryptoWordArray;
  }
  return undefined;
}

function getLegacyAesConfig():
  | {
      key: CryptoWordArray;
      iv: CryptoWordArray;
    }
  | undefined {
  const globalSecurity = globalThis as GlobalSecurityCompat;
  const key = resolveWordArray(globalSecurity.key);
  const iv = resolveWordArray(globalSecurity.iv);
  if (!key || !iv) {
    return undefined;
  }
  return {
    key,
    iv,
  };
}

function aesEncrypt(
  value: string,
  config: {
    key: CryptoWordArray;
    iv: CryptoWordArray;
  },
): string {
  const source = CryptoJS.enc.Utf8.parse(value);
  const encrypted = CryptoJS.AES.encrypt(source, config.key, {
    iv: config.iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  return encrypted.ciphertext.toString(CryptoJS.enc.Base64);
}

export function isEncodedLocodeSecret(value: string | undefined): boolean {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    SECURITY_PREFIXES.some((prefix) => value.startsWith(prefix))
  );
}

export function encodeLocodeSecret(
  value: string | undefined,
  options: {
    preferCipherPrefix?: boolean;
  } = {},
): string | undefined {
  if (!value) {
    return value;
  }
  if (isEncodedLocodeSecret(value)) {
    return value;
  }

  const aesConfig = getLegacyAesConfig();
  if (options.preferCipherPrefix && aesConfig) {
    return `cipher:${aesEncrypt(value, aesConfig)}`;
  }

  const globalSecurity = globalThis as GlobalSecurityCompat;
  if (globalSecurity.$AESLogin && aesConfig) {
    return `aescbc:${aesEncrypt(value, aesConfig)}`;
  }

  return `encode:${Base64.encode(value)}`;
}
