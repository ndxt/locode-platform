import { artifactDiffDigest } from '@local/claude-code-agent-locode-mcp/browser';
import { createDisplayError, i18n } from '@shenbi/i18n/core';

type SessionOwnerRecord = { metadata?: Record<string, unknown> };

/** Check persisted native identity before reading history or applying this caller's metadata. */
export async function resolveLocodeSessionResearchOwner(
  userCode: string | undefined,
  existing: SessionOwnerRecord | undefined,
): Promise<string | undefined> {
  const current = isNativeUserCode(userCode) ? await artifactDiffDigest({ userCode }) : undefined;
  if (!existing) return current;
  if (!current) throw ownerUnavailable();
  const previous = existing.metadata?.researchOwnerFingerprint;
  const persistedUserCode = existing.metadata?.userCode;
  // The Panel persisted this field from getLocodeContext(), backed by native authentication.
  if (
    persistedUserCode !== undefined &&
    (!isNativeUserCode(persistedUserCode) || persistedUserCode !== userCode)
  )
    throw ownerUnavailable();
  if (previous !== undefined) {
    if (typeof previous !== 'string' || !/^[a-f0-9]{64}$/.test(previous) || previous !== current)
      throw ownerUnavailable();
    return previous;
  }
  if (!isNativeUserCode(persistedUserCode)) throw ownerUnavailable();
  return current;
}

/** Apply the same restore rule before rendering any saved title or message count. */
export async function filterLocodeUserSessions<T extends SessionOwnerRecord>(
  userCode: string | undefined,
  records: readonly T[],
): Promise<T[]> {
  const owned = await Promise.all(
    records.map(async (record) => {
      try {
        return Boolean(await resolveLocodeSessionResearchOwner(userCode, record));
      } catch {
        return false;
      }
    }),
  );
  return records.filter((_record, index) => owned[index]);
}

function isNativeUserCode(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Boolean(value.trim()) &&
    value === value.trim() &&
    value !== 'anonymous'
  );
}

function ownerUnavailable(): Error & { code: 'LOCODE_SESSION_OWNER_UNAVAILABLE' } {
  return Object.assign(
    createDisplayError(() => i18n.t('bridge.sessionOwnerUnavailable', { ns: 'agentChat' })),
    {
      code: 'LOCODE_SESSION_OWNER_UNAVAILABLE' as const,
    },
  );
}
