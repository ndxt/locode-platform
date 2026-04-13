import { describe, expect, it } from 'vitest';
import {
  LocodeApiClient,
  resolveLocodeApiPrefix,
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
