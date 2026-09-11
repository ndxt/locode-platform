import CryptoJS from 'crypto-js';

const PREFIX = 'sha256:v1:';

/** Hash the original serialization verbatim: key order remains part of equality. */
export function draftDigest(serialized: string): string {
  return `${PREFIX}${CryptoJS.SHA256(serialized).toString()}`;
}

export function normalizeDraftDigest(value: string | undefined): string | undefined {
  if (!value || /^sha256:v1:[a-f0-9]{64}$/.test(value)) return value;
  // Unknown versions/invalid old values must never become a matching clean digest.
  if (!value.startsWith('{')) return value;
  return draftDigest(value);
}

export function compactDraftDigests<
  T extends {
    lastSyncedDigest?: string | undefined;
    lastPublishedDigest?: string | undefined;
  },
>(value: T): T {
  const synced = normalizeDraftDigest(value.lastSyncedDigest);
  const published =
    value.lastPublishedDigest === value.lastSyncedDigest
      ? synced
      : normalizeDraftDigest(value.lastPublishedDigest);
  return {
    ...value,
    ...(value.lastSyncedDigest ? { lastSyncedDigest: synced } : {}),
    ...(value.lastPublishedDigest ? { lastPublishedDigest: published } : {}),
  };
}

export const draftDigestMigration = { version: PREFIX, normalize: normalizeDraftDigest };
