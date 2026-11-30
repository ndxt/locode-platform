import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FRAMEWORK_PAGE_REFERENCE,
  DEFAULT_LOGIN_PAGE_REFERENCE,
  ASSISTANT_FRAMEWORK_ID,
  getBuiltinApplicationPages,
  isBuiltinApplicationPageReference,
  isAssistantFramework,
  readApplicationPageReference,
} from './application-runtime';

describe('application runtime page references', () => {
  it('keeps builtin roles separate from arbitrary platform resource IDs', () => {
    expect(getBuiltinApplicationPages('login').map((page) => page.id)).toEqual(['login-default']);
    expect(getBuiltinApplicationPages('framework').map((page) => page.id)).toEqual([
      'framework-default',
      'framework-assistant',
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
    const agentFramework = { source: 'builtin', id: ASSISTANT_FRAMEWORK_ID } as const;
    expect(isBuiltinApplicationPageReference(agentFramework, 'login')).toBe(false);
    expect(isAssistantFramework(agentFramework)).toBe(true);
    expect(isAssistantFramework({ ...agentFramework, source: 'platform' })).toBe(false);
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
