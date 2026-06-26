import type { ImMessage } from './types';

export function getImMessageTimestamp(message: Pick<ImMessage, 'sendTime'>): number | undefined {
  if (message.sendTime instanceof Date) {
    return message.sendTime.getTime();
  }
  if (typeof message.sendTime === 'number') {
    return message.sendTime;
  }
  if (typeof message.sendTime === 'string' && message.sendTime.trim()) {
    const parsed = Date.parse(message.sendTime);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function getImMessageKey(message: ImMessage): string {
  return (
    message.msgId ||
    `${message.msgType}-${message.sender}-${message.receiver}-${message.groupId}-${message.sendTime}-${message.content}`
  );
}

export function uniqueImMessages(messages: ImMessage[]): ImMessage[] {
  const seen = new Set<string>();
  const output: ImMessage[] = [];
  for (const message of messages) {
    const key = getImMessageKey(message);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    output.push(message);
  }
  return output;
}

export function sortImMessages(messages: ImMessage[]): ImMessage[] {
  return [...messages].sort((left, right) => {
    const leftTime = getImMessageTimestamp(left) ?? 0;
    const rightTime = getImMessageTimestamp(right) ?? 0;
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    return String(left.msgId ?? '').localeCompare(String(right.msgId ?? ''));
  });
}

export function isPrivateImMessageForTarget(
  message: ImMessage,
  targetId: string,
  currentUserCode?: string,
): boolean {
  if (message.msgType !== 'C') {
    return false;
  }
  const sender = message.sender ?? '';
  const receiver = message.receiver ?? '';
  return (
    (sender === targetId && receiver === currentUserCode) ||
    (sender === currentUserCode && receiver === targetId)
  );
}

export function isGroupImMessageForTarget(message: ImMessage, groupId: string): boolean {
  return message.msgType === 'G' && message.groupId === groupId;
}
