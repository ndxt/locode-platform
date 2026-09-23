import { expect, it } from 'vitest';
import { uniqueMessages } from './message-utils';

it('joins history, pending and receipt copies even when they initially expose different IDs', () => {
  const common = { msgType: 'C', sender: 'me', receiver: 'alice', content: 'hello' };
  const messages = uniqueMessages([
    { ...common, msgId: 'server-id' },
    { ...common, clientMsgId: 'client-id', pending: true },
    { ...common, msgId: 'server-id', extraParams: '{"clientMsgId":"client-id"}' },
  ]);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ msgId: 'server-id', pending: false, failed: false });
});
