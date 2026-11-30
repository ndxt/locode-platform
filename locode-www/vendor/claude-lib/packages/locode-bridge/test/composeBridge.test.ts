import assert from 'node:assert/strict';
import test from 'node:test';
import { publishLocodeAgentCompose, subscribeLocodeAgentCompose } from '../src/composeBridge.js';

test('compose requests wait for the AI panel and are delivered without auto-send', async () => {
  const request = {
    prompt: '生成用户列表页面',
    applicationId: 'app-1',
  };

  assert.deepEqual(await publishLocodeAgentCompose(request), {
    accepted: true,
    pending: true,
  });

  const received = await new Promise<typeof request>((resolve) => {
    const unsubscribe = subscribeLocodeAgentCompose((value) => {
      unsubscribe();
      resolve(value as typeof request);
    }, 'app-1');
  });
  assert.deepEqual(received, request);
});

test('compose requests reach an already mounted panel immediately', async () => {
  const received: string[] = [];
  const unsubscribe = subscribeLocodeAgentCompose((request) => {
    received.push(request.prompt!);
  });

  assert.deepEqual(await publishLocodeAgentCompose({ prompt: '继续生成详情页' }), {
    accepted: true,
    pending: false,
  });
  unsubscribe();

  assert.deepEqual(received, ['继续生成详情页']);
});

test('workspace file mentions wait for their project even with another panel mounted', async () => {
  const other: unknown[] = [];
  const off = subscribeLocodeAgentCompose((r) => {
    other.push(r);
  }, 'b');
  const request = { applicationId: 'a', workspacePaths: ['材料/表 结构.json'], append: true };
  assert.equal((await publishLocodeAgentCompose(request)).pending, true);
  assert.deepEqual(other, []);
  const received = await new Promise((resolve) => {
    const stop = subscribeLocodeAgentCompose((r) => {
      stop();
      resolve(r);
    }, 'a');
  });
  assert.deepEqual(received, request);
  off();
});

test('a queued reference stays with its original user when another user opens the same project', async () => {
  const request = { applicationId: 'shared', workspacePaths: ['采购/收货复核.md'] };
  assert.equal((await publishLocodeAgentCompose(request, 'alice')).pending, true);
  const other: unknown[] = [];
  const off = subscribeLocodeAgentCompose(
    (value) => {
      other.push(value);
    },
    'shared',
    'bob',
  );
  await Promise.resolve();
  assert.deepEqual(other, []);
  const received: unknown[] = [];
  const stop = subscribeLocodeAgentCompose(
    (value) => {
      received.push(value);
    },
    'shared',
    'alice',
  );
  await Promise.resolve();
  assert.deepEqual(received, [request]);
  assert.deepEqual(other, []);
  stop();
  off();
});

test('an open panel acknowledges references after it has added them to the input', async () => {
  let finish!: () => void;
  const resolvingFiles = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const stop = subscribeLocodeAgentCompose(() => resolvingFiles, 'project', 'alice');
  let acknowledged = false;
  const delivery = publishLocodeAgentCompose(
    { applicationId: 'project', workspacePaths: ['规范.md'] },
    'alice',
  ).then(() => {
    acknowledged = true;
  });
  await Promise.resolve();
  assert.equal(acknowledged, false);
  finish();
  await delivery;
  assert.equal(acknowledged, true);
  stop();
});
