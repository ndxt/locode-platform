import { describe, expect, it } from 'vitest';
import { getFileSaveAction, isFileSaveConflict } from './file-save';

describe('file save classification', () => {
  it('uses body equality instead of object order, optional properties or revision counters', () => {
    expect(getFileSaveAction({ a: 1, b: 2 }, { a: 3, b: 2 }, { b: 2, a: 1, c: undefined })).toBe(
      'write',
    );
    expect(getFileSaveAction({ a: 1 }, { a: 1 }, { a: 2 })).toBe('adopt-current');
    expect(getFileSaveAction({ a: 1 }, { a: 2 }, { a: 2 })).toBe('adopt-current');
    expect(getFileSaveAction({ a: 1 }, { a: 2 }, { a: 3 })).toBe('conflict');
  });
  it('does not confuse SQL, transport, authentication or project generation errors with file conflicts', () => {
    for (const code of [
      'WORKSPACE_SESSION_STALE',
      'AGENT_WRITE_CONFLICT',
      'WORKSPACE_LOCAL_REVISION_CHANGED',
    ])
      expect(isFileSaveConflict(Object.assign(new Error('changed'), { code }))).toBe(true);
    for (const error of [
      new Error('revision changed'),
      { status: 409 },
      { code: 'PROJECT_GENERATION_CHANGED' },
      { code: 'ETIMEDOUT' },
      { code: 401 },
      { code: 'DDL_FAILED' },
    ])
      expect(isFileSaveConflict(error)).toBe(false);
  });
});
