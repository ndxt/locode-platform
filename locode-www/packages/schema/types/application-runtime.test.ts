import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FRAMEWORK_PAGE_REFERENCE,
  DEFAULT_LOGIN_PAGE_REFERENCE,
  getBuiltinApplicationPages,
  isBuiltinApplicationPageReference,
  readApplicationPageReference,
} from './application-runtime';

describe('application runtime page references', () => {
  it('keeps builtin roles separate from arbitrary platform resource IDs', () => {
    expect(getBuiltinApplicationPages('login').map((page) => page.id)).toEqual(['login-default']);
    expect(getBuiltinApplicationPages('framework').map((page) => page.id)).toEqual([
      'framework-default',
    ]);
    expect(isBuiltinApplicationPageReference(DEFAULT_LOGIN_PAGE_REFERENCE, 'login')).toBe(true);
    expect(isBuiltinApplicationPageReference(DEFAULT_FRAMEWORK_PAGE_REFERENCE, 'login')).toBe(
      false,
    );
    expect(
      isBuiltinApplicationPageReference({ source: 'platform', id: 'login-default' }, 'login'),
    ).toBe(false);
    expect(readApplicationPageReference({ source: 'platform', id: 'RandomResourceId' })).toEqual({
      source: 'platform',
      id: 'RandomResourceId',
    });
  });

  it('rejects old strings and malformed or extended reference objects', () => {
    for (const value of [
      '',
      'default',
      'random-page',
      null,
      [],
      { source: 'other', id: 'a' },
      { source: 'platform', id: '' },
      { source: 'platform', id: ' a ' },
      { source: 'builtin', id: 'login-default', extra: true },
    ]) {
      expect(readApplicationPageReference(value)).toBeUndefined();
    }
  });
});
