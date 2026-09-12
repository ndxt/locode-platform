import { describe, expect, it } from 'vitest';
import { compactDraftDigests, draftDigest, normalizeDraftDigest } from './draft-digest';

describe('draft digest compatibility', () => {
  it('hashes old serialization verbatim and accepts mixed versions', () => {
    const old = JSON.stringify({
      fileType: 'page',
      name: '中文页面',
      content: { body: [], state: {} },
    });
    const next = draftDigest(old);
    expect(next).toMatch(/^sha256:v1:[a-f0-9]{64}$/);
    expect(normalizeDraftDigest(old)).toBe(next);
    expect(normalizeDraftDigest(next)).toBe(next);
    expect(
      compactDraftDigests({ lastSyncedDigest: old, lastPublishedDigest: next, dirty: true }),
    ).toEqual({ lastSyncedDigest: next, lastPublishedDigest: next, dirty: true });
    expect(draftDigest(old.replace('中文页面', '修改页面'))).not.toBe(next);
  });
  it('preserves missing and unknown values instead of inventing a clean baseline', () => {
    expect(normalizeDraftDigest(undefined)).toBeUndefined();
    expect(normalizeDraftDigest('old')).toBe('old');
    expect(normalizeDraftDigest('sha256:v2:unknown')).toBe('sha256:v2:unknown');
  });
});
