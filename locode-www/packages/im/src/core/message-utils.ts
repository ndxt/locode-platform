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
  const output: Array<Message | undefined> = [];
  for (const message of messages) {
    const aliases = getMessageAliases(message);
    const matches = [
      ...new Set(
        aliases
          .map((key) => indexByKey.get(key))
          .filter((index): index is number => index !== undefined),
      ),
    ];
    const existingIndex = matches[0];
    if (existingIndex !== undefined) {
      output[existingIndex] = {
        ...Object.assign({}, ...matches.map((index) => output[index])),
        ...message,
        pending: message.pending ?? false,
        failed: message.failed ?? false,
      };
      // A receipt can join a locally pending message and an already hydrated server copy.
      for (const duplicateIndex of matches.slice(1)) {
        output[duplicateIndex] = undefined;
        for (const [alias, index] of indexByKey) {
          if (index === duplicateIndex) indexByKey.set(alias, existingIndex);
        }
      }
      aliases.forEach((key) => indexByKey.set(key, existingIndex));
      continue;
    }
    aliases.forEach((key) => indexByKey.set(key, output.length));
    output.push(message);
  }
  return output.filter((message): message is Message => Boolean(message));
}

export function getMessageAliases(message: Message): string[] {
  const clientId = getMessageClientId(message);
  const aliases = [
    ...(message.msgId ? [`id:${message.msgId}`] : []),
    ...(clientId ? [`client:${clientId}`] : []),
  ];
  return aliases.length ? aliases : [getMessageKey(message)];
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
