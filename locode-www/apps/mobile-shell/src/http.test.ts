import { describe, expect, it } from 'vitest';
import {
  encodeBase64,
  readHeaderToken,
  readPayloadToken,
  toImageDataUri,
  unwrapData,
} from './http';

describe('login token extraction', () => {
  it('reads the session token from the response header before the payload', () => {
    expect(
      readHeaderToken({
        get: (name) => (name === 'x-auth-token' ? ' header-token ' : null),
      }),
    ).toBe('header-token');
    expect(readPayloadToken({ code: 0, data: { accessToken: 'body-token' } })).toBe('body-token');
    expect(readPayloadToken({ token: 'plain-token' })).toBe('plain-token');
  });

  it('treats wrapped 401 and 302 payloads as an expired session', () => {
    expect(unwrapData({ code: 401, message: '请登录' })).toEqual({
      ok: false,
      authRequired: true,
      message: '请登录',
    });
    expect(unwrapData({ code: 302, data: { message: '登录失效' } })).toEqual({
      ok: false,
      authRequired: true,
      message: '登录失效',
    });
    expect(unwrapData({ code: 0, data: [{ moduleId: 'home' }] })).toEqual({
      ok: true,
      data: [{ moduleId: 'home' }],
    });
  });
});

describe('encodeBase64', () => {
  it('encodes captcha bytes for a data uri', () => {
    expect(encodeBase64(new Uint8Array([104, 105]))).toBe('aGk=');
    expect(toImageDataUri('image/png', new Uint8Array([104, 105]))).toBe(
      'data:image/png;base64,aGk=',
    );
    expect(toImageDataUri('text/html', new Uint8Array([104, 105]))).toBe(
      'data:image/png;base64,aGk=',
    );
  });
});
