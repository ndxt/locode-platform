import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { runProbe } from '../../docker/jituo/lib/probe.mjs';

const privateValue = 'PRIVATE_SENTINEL_NEVER_LOG';
const modelEnv = {
  OPENAI_BASE_URL: 'http://internal-model/v1',
  OPENAI_MODEL: 'internal-test-model',
  OPENAI_API_KEY: privateValue,
};
const chat = { choices: [{ message: { role: 'assistant', content: `OK ${privateValue}` } }] };
const tool = {
  choices: [
    {
      message: {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call-install-check',
            type: 'function',
            function: { name: 'installation_check', arguments: '{"value":"OK"}' },
          },
        ],
      },
    },
  ],
};
const eventStream =
  'data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
function reply(body, contentType = 'application/json') {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    headers: { 'content-type': contentType },
  });
}
function goodResponse(payload) {
  if (payload.stream) return reply(eventStream, 'text/event-stream');
  return reply(payload.tools ? tool : chat);
}
function logger() {
  const messages = [];
  return { messages, log: (value) => messages.push(value) };
}
function noPrivateOutput(output) {
  assert.ok(!output.messages.join('\n').includes(privateValue));
}

test('model probe verifies a real local HTTP chat/tools/tool-result/SSE conversation without leaking payloads', async () => {
  const requests = [];
  const server = createServer(async (request, response) => {
    const buffers = [];
    for await (const chunk of request) buffers.push(chunk);
    const payload = JSON.parse(Buffer.concat(buffers).toString());
    requests.push({ payload, authorization: request.headers.authorization, url: request.url });
    response.setHeader('content-type', payload.stream ? 'text/event-stream' : 'application/json');
    if (payload.stream) {
      response.write(eventStream.slice(0, 18));
      response.end(eventStream.slice(18));
    } else response.end(JSON.stringify(payload.tools ? tool : chat));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const output = logger();
  try {
    const code = await runProbe('model', {
      ...output,
      env: { ...modelEnv, OPENAI_BASE_URL: `http://127.0.0.1:${server.address().port}/v1/` },
    });
    assert.equal(code, 0);
    assert.equal(requests.length, 4);
    assert.ok(
      requests.every(
        ({ authorization, url, payload }) =>
          authorization === `Bearer ${privateValue}` &&
          url === '/v1/chat/completions' &&
          payload.model === modelEnv.OPENAI_MODEL,
      ),
    );
    assert.equal(requests[2].payload.messages[2].role, 'tool');
    assert.equal(requests[2].payload.messages[2].tool_call_id, 'call-install-check');
    assert.ok(output.messages.some((line) => line.startsWith('MODEL_OK:')));
    noPrivateOutput(output);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('missing model is distinguished from failure and never makes a request', async () => {
  const output = logger();
  const code = await runProbe('model', {
    ...output,
    env: {},
    fetchImpl: () => assert.fail('Missing model must not make an HTTP request'),
  });
  assert.equal(code, 3);
  assert.match(output.messages[0], /^MODEL_NOT_CONFIGURED/);
});

for (const [name, failureResponse] of [
  ['empty assistant completion', () => reply({ choices: [{ message: {} }] })],
  ['unsupported tool calls', (payload) => (payload.tools ? reply(chat) : goodResponse(payload))],
  [
    'invalid tool arguments',
    (payload) =>
      payload.tools
        ? reply({
            choices: [
              {
                message: {
                  ...tool.choices[0].message,
                  tool_calls: [
                    {
                      ...tool.choices[0].message.tool_calls[0],
                      function: { name: 'installation_check', arguments: privateValue },
                    },
                  ],
                },
              },
            ],
          })
        : goodResponse(payload),
  ],
  [
    'unfinished stream',
    (payload) =>
      payload.stream
        ? reply('data: {"choices":[{"delta":{"content":"OK"}}]}\n\n', 'text/event-stream')
        : goodResponse(payload),
  ],
  [
    'plain JSON masquerading as a stream',
    (payload) => (payload.stream ? reply({ content: 'data: choices' }) : goodResponse(payload)),
  ],
  ['invalid JSON echoing a private credential', () => reply(privateValue)],
  ['oversized response', () => reply(privateValue.repeat(60000))],
]) {
  test(`model probe rejects ${name} without logging the response`, async () => {
    const output = logger();
    const code = await runProbe('model', {
      ...output,
      env: modelEnv,
      fetchImpl: async (_url, options) => failureResponse(JSON.parse(options.body)),
    });
    assert.equal(code, 1);
    assert.ok(output.messages.at(-1).startsWith('CHECK_FAILED:'));
    noPrivateOutput(output);
  });
}

test('network and timeout failures never print exception details or credentials', async () => {
  const output = logger();
  assert.equal(
    await runProbe('model', {
      ...output,
      env: modelEnv,
      fetchImpl: async () => {
        throw new Error(`connection failed ${privateValue}`);
      },
    }),
    1,
  );
  noPrivateOutput(output);
  assert.equal(
    await runProbe('model', {
      ...output,
      env: { ...modelEnv, PROBE_TIMEOUT_MS: 'NaN' },
      fetchImpl: () => assert.fail('Invalid timeout must fail before fetch'),
    }),
    1,
  );
  noPrivateOutput(output);
});

test('smoke validates a complete credential receipt while keeping every value private', async () => {
  const receipt = Object.fromEntries(
    [
      'installationId',
      'baselineId',
      'tenantCode',
      'platformLogin',
      'tenantLogin',
      'platformPassword',
      'tenantPassword',
    ].map((key) => [key, privateValue]),
  );
  receipt.formatVersion = 1;
  const output = logger();
  const fetchImpl = async (url) =>
    reply(
      url.includes('loginConfig') ? { code: 0, data: { captchaEnabled: true } } : { status: 'ok' },
    );
  assert.equal(
    await runProbe('smoke', {
      ...output,
      env: {},
      fetchImpl,
      readCredentials: () => JSON.stringify(receipt),
    }),
    0,
  );
  noPrivateOutput(output);
  assert.equal(
    await runProbe('smoke', { ...output, env: {}, fetchImpl, readCredentials: () => '{}' }),
    1,
  );
  assert.equal(
    await runProbe('smoke', { ...output, env: {}, fetchImpl, readCredentials: () => privateValue }),
    1,
  );
  noPrivateOutput(output);
});

const dockerAvailable =
  spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 15000 }).status === 0;
for (const ubuntu of ['22.04', '24.04']) test(
  `Ubuntu ${ubuntu} installer preserves credentials and rejects unsafe images/backups before mutation`,
  { skip: !dockerAvailable, timeout: 60000 },
  () => {
    const source = fileURLToPath(new URL('../../', import.meta.url))
      .replaceAll('\\', '/')
      .replace(/\/$/, '');
    const result = spawnSync(
      'docker',
      [
        'run',
        '--rm',
        '--network',
        'none',
        '--mount',
        `type=bind,source=${source},target=/source,readonly`,
        `ubuntu:${ubuntu}`,
        'bash',
        '/source/scripts/jituo/installer-fixture.sh',
      ],
      { encoding: 'utf8', timeout: 55000, maxBuffer: 1024 * 1024 },
    );
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.ok(!`${result.stdout}${result.stderr}`.includes(privateValue));
    assert.match(result.stdout, /PASS restore: replaces only the selected installation/);
  },
);
