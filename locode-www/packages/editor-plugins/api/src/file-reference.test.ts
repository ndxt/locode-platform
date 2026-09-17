import { describe, expect, it } from 'vitest';
import { getFileOptionRuntimeId } from './file-reference';

describe('runtime file options', () => {
  it('requires an explicit confirmed identity and rejects conflicting metadata', () => {
    const option = { rawValue: 'node', path: 'page.node', label: 'Page', remoteId: 'artifact' };
    expect(getFileOptionRuntimeId(option)).toBe('artifact');
    expect(getFileOptionRuntimeId({ ...option, remoteId: undefined })).toBeUndefined();
    expect(getFileOptionRuntimeId({ ...option, status: 'missing' })).toBeUndefined();
    expect(getFileOptionRuntimeId({ ...option, runtimeId: 'node' })).toBeUndefined();
    expect(getFileOptionRuntimeId({ runtimeId: 'local-node' })).toBe('local-node');
    expect(getFileOptionRuntimeId({ remoteId: ' same ', runtimeId: 'same' })).toBe('same');
  });
});
