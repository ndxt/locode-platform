import type { Message } from '../types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function getMessageClientId(message: Pick<Message, 'clientMsgId' | 'extraParams'>) {
  if (message.clientMsgId?.trim()) {
    return message.clientMsgId.trim();
  }
  if (!message.extraParams?.trim()) {
    return undefined;
  }
  try {
    const extraParams = JSON.parse(message.extraParams) as unknown;
    return isRecord(extraParams) && typeof extraParams.clientMsgId === 'string'
      ? extraParams.clientMsgId
      : undefined;
  } catch {
    return undefined;
  }
}

export function getMessageTimestamp(message: Pick<Message, 'sendTime'>): number | undefined {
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

export function getMessageKey(message: Message): string {
  const clientMsgId = getMessageClientId(message);
  if (clientMsgId) {
    return `client:${clientMsgId}`;
  }
  return (
    message.msgId ||
    `${message.msgType}-${message.sender}-${message.receiver}-${message.groupId}-${message.sendTime}-${message.content}`
  );
}

export function uniqueMessages(messages: Message[]): Message[] {
  const indexByKey = new Map<string, number>();
  const output: Message[] = [];
  for (const message of messages) {
    const key = getMessageKey(message);
    const existingIndex = indexByKey.get(key);
    if (existingIndex !== undefined) {
      output[existingIndex] = {
        ...output[existingIndex],
        ...message,
        pending: message.pending ?? false,
        failed: message.failed ?? false,
      };
      continue;
    }
    indexByKey.set(key, output.length);
    output.push(message);
  }
  return output;
}

export function getConversationKey(
  message: Message,
  currentUserCode?: string | undefined,
): string | undefined {
  if (message.msgType === 'G' && message.groupId) {
    return `G:${message.groupId}`;
  }
  if (message.msgType === 'C') {
    const sender = message.sender ?? '';
    const receiver = message.receiver ?? '';
    const target = sender === currentUserCode ? receiver : sender;
    return target ? `C:${target}` : undefined;
  }
  return undefined;
}

export function sortMessages(messages: Message[]): Message[] {
  return [...messages].sort((left, right) => {
    const leftTime = getMessageTimestamp(left) ?? 0;
    const rightTime = getMessageTimestamp(right) ?? 0;
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    return String(left.msgId ?? '').localeCompare(String(right.msgId ?? ''));
  });
}

export function isPrivateMessageForTarget(
  message: Message,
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

export function isGroupMessageForTarget(message: Message, groupId: string): boolean {
  return message.msgType === 'G' && message.groupId === groupId;
}
