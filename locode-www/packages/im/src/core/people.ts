import type { Member } from '../types';

export function directoryRows(payload: unknown): Record<string, unknown>[] {
  const data = payload as Record<string, unknown> | undefined;
  const rows = Array.isArray(payload)
    ? payload
    : [data?.objList, data?.rows, data?.list, data?.data].find(Array.isArray);
  return (rows ?? []).filter(
    (row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object',
  );
}

export function directoryText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function contactRows(payload: unknown): Member[] {
  const members = new Map<string, Member>();
  for (const row of directoryRows(payload)) {
    const userCode = directoryText(row.userCode);
    if (!userCode) continue;
    const userName = directoryText(row.userName);
    members.set(userCode, {
      userCode,
      userName: userName !== userCode ? userName || undefined : undefined,
    });
  }
  return [...members.values()];
}

export function memberOptions(members: Member[]) {
  return members.map(({ userCode, userName }) => ({
    value: userCode,
    label: userName && userName !== userCode ? userName + ' (' + userCode + ')' : userCode,
  }));
}
