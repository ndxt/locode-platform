import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LocodeApiClient,
  clearLocodeAuthCache,
  clearLocodeBootstrapAuth,
  getAccessToken,
  getLocodeBootstrapAuth,
  resolveLocodeApiPrefix,
  setLocodeBootstrapAuth,
} from './client';

describe('resolveLocodeApiPrefix', () => {
  it('uses the development locode proxy prefix outside production', () => {
    expect(resolveLocodeApiPrefix(false)).toBe('/apis/locode');
  });

  it('uses the deployed locode gateway prefix in production', () => {
    expect(resolveLocodeApiPrefix(true)).toBe('/locode/shenbi/api/locode');
  });
});

describe('LocodeApiClient', () => {
  it('prefixes relative locode requests with the configured api prefix', () => {
    const client = new LocodeApiClient('/locode/shenbi/api/locode');

    expect(client['resolvePath']('/sys/auth/currentUser')).toBe(
      '/locode/shenbi/api/locode/sys/auth/currentUser',
    );
    expect(client['resolvePath']('sys/auth/currentUser')).toBe(
      '/locode/shenbi/api/locode/sys/auth/currentUser',
    );
  });

  it('preserves explicit absolute locode paths', () => {
    const client = new LocodeApiClient('/locode/shenbi/api/locode');

    expect(client['resolvePath']('/apis/locode/sys/auth/currentUser')).toBe(
      '/apis/locode/sys/auth/currentUser',
    );
    expect(client['resolvePath']('/locode/shenbi/api/locode/sys/auth/currentUser')).toBe(
      '/locode/shenbi/api/locode/sys/auth/currentUser',
    );
    expect(client['resolvePath']('https://example.com/apis/locode/sys/auth/currentUser')).toBe(
      'https://example.com/apis/locode/sys/auth/currentUser',
    );
  });
});

describe('locode bootstrap auth cache', () => {
  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    });
    localStorage.clear();
  });

  it('persists bootstrap token and metadata into locode2_store', () => {
    setLocodeBootstrapAuth({
      accessToken: 'token-1',
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });

    expect(getAccessToken()).toBe('token-1');
    expect(getLocodeBootstrapAuth()).toEqual({
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });
  });

  it('clears bootstrap metadata without dropping the validated access token by default', () => {
    setLocodeBootstrapAuth({
      accessToken: 'token-1',
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });

    clearLocodeBootstrapAuth();

    expect(getAccessToken()).toBe('token-1');
    expect(getLocodeBootstrapAuth()).toBeUndefined();
  });

  it('clears token and bootstrap metadata together when requested', () => {
    setLocodeBootstrapAuth({
      accessToken: 'token-1',
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });

    clearLocodeBootstrapAuth({ clearAccessToken: true });

    expect(getAccessToken()).toBeUndefined();
    expect(getLocodeBootstrapAuth()).toBeUndefined();
  });

  it('removes bootstrap auth from the global locode auth cache reset', () => {
    setLocodeBootstrapAuth({
      accessToken: 'token-1',
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });

    clearLocodeAuthCache();

    expect(getAccessToken()).toBeUndefined();
    expect(getLocodeBootstrapAuth()).toBeUndefined();
  });
});
