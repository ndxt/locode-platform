import assert from 'node:assert/strict';
import test from 'node:test';
import { publishLocodeAgentCompose, subscribeLocodeAgentCompose } from '../src/composeBridge.js';

test('compose requests wait for the AI panel and are delivered without auto-send', async () => {
  const request = {
    prompt: '生成用户列表页面',
    applicationId: 'app-1',
  };

  assert.deepEqual(publishLocodeAgentCompose(request), {
    accepted: true,
    pending: true,
  });

  const received = await new Promise<typeof request>((resolve) => {
    const unsubscribe = subscribeLocodeAgentCompose((value) => {
      unsubscribe();
      resolve(value as typeof request);
    });
  });
  assert.deepEqual(received, request);
});

test('compose requests reach an already mounted panel immediately', () => {
  const received: string[] = [];
  const unsubscribe = subscribeLocodeAgentCompose((request) => received.push(request.prompt));

  assert.deepEqual(publishLocodeAgentCompose({ prompt: '继续生成详情页' }), {
    accepted: true,
    pending: false,
  });
  unsubscribe();

  assert.deepEqual(received, ['继续生成详情页']);
});
