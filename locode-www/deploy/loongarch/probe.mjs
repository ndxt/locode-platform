import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

class CheckFailure extends Error {}

function optionsWithDefaults(options) {
  return {
    env: process.env,
    fetchImpl: globalThis.fetch,
    log: console.log,
    readCredentials: () => fs.readFileSync('/install-state/credentials.json', 'utf8'),
    ...options,
  };
}

async function request(url, options, context) {
  const timeout = Number(context.env.PROBE_TIMEOUT_MS ?? 15000);
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120000) {
    throw new CheckFailure('PROBE_TIMEOUT_MS must be an integer between 1 and 120000.');
  }
  const response = await context.fetchImpl(url, {
    ...options,
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new CheckFailure(`Service returned HTTP ${response.status}.`);
  return response;
}

async function text(response) {
  if (!response.body) throw new CheckFailure('Service returned an empty response.');
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 1024 * 1024) {
        await reader.cancel();
        throw new CheckFailure('Probe response exceeded the 1 MiB verification limit.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function json(response) {
  try {
    return JSON.parse(await text(response));
  } catch (error) {
    if (error instanceof CheckFailure) throw error;
    // JSON parser errors can quote a response containing a credential. Never log those errors.
    throw new CheckFailure('Service returned an invalid JSON response.');
  }
}

function isChatMessage(message) {
  return (
    message?.role === 'assistant' && typeof message.content === 'string' && message.content.trim()
  );
}

export async function probeModel(options = {}) {
  const context = optionsWithDefaults(options);
  const { env, log } = context;
  const base = env.OPENAI_BASE_URL?.trim().replace(/\/+$/, '');
  const id = env.OPENAI_MODEL?.trim();
  if (!base || !id) {
    log(
      'MODEL_NOT_CONFIGURED: fill OPENAI_BASE_URL and OPENAI_MODEL in the private .env, then recreate agent.',
    );
    return false;
  }
  if ((env.MODEL_API_FORMAT ?? 'openai') !== 'openai') {
    throw new CheckFailure('This probe verifies OpenAI chat-compatible endpoints only.');
  }
  let address;
  try {
    address = new URL(base);
  } catch {
    throw new CheckFailure('Model URL must be a valid http(s) address.');
  }
  if (
    !['http:', 'https:'].includes(address.protocol) ||
    address.username ||
    address.password ||
    address.search ||
    address.hash
  ) {
    throw new CheckFailure(
      'Model URL must be http(s) without embedded credentials, query or fragment.',
    );
  }
  const headers = { 'content-type': 'application/json' };
  if (address.hostname === 'opencode.ai' && address.pathname.startsWith('/zen/go/')) {
    headers['user-agent'] = 'locode-installation-check/0.1.67';
    headers['x-opencode-session'] = 'locode-lab-' + globalThis.crypto.randomUUID();
  }
  if (env.OPENAI_API_KEY) headers.authorization = `Bearer ${env.OPENAI_API_KEY}`;
  const complete = async (body) =>
    request(
      `${base}/chat/completions`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: id, ...body }),
      },
      context,
    );
  const result = await json(
    await complete({ messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 32 }),
  );
  if (!isChatMessage(result.choices?.[0]?.message)) {
    throw new CheckFailure('Model did not return an OpenAI assistant chat completion.');
  }
  const toolPrompt = { role: 'user', content: 'Call installation_check with value OK.' };
  const toolsResult = await json(
    await complete({
      messages: [toolPrompt],
      tools: [
        {
          type: 'function',
          function: {
            name: 'installation_check',
            description: 'Installation verification only, no side effects.',
            parameters: {
              type: 'object',
              properties: { value: { type: 'string' } },
              required: ['value'],
              additionalProperties: false,
            },
          },
        },
      ],
      tool_choice: { type: 'function', function: { name: 'installation_check' } },
      max_tokens: 128,
    }),
  );
  const toolMessage = toolsResult.choices?.[0]?.message;
  const calls = toolMessage?.tool_calls;
  if (
    toolMessage?.role !== 'assistant' ||
    !Array.isArray(calls) ||
    calls.length !== 1 ||
    calls[0].type !== 'function' ||
    calls[0].function?.name !== 'installation_check' ||
    typeof calls[0].id !== 'string' ||
    !calls[0].id ||
    typeof calls[0].function.arguments !== 'string'
  ) {
    throw new CheckFailure(
      'Chat works, but required tool-call compatibility was not demonstrated.',
    );
  }
  let args;
  try {
    args = JSON.parse(calls[0].function.arguments);
  } catch {
    throw new CheckFailure('Model returned invalid tool-call arguments.');
  }
  if (args?.value !== 'OK')
    throw new CheckFailure('Model returned unexpected tool-call arguments.');
  const followup = await json(
    await complete({
      messages: [
        toolPrompt,
        toolMessage,
        { role: 'tool', tool_call_id: calls[0].id, content: 'OK' },
      ],
      max_tokens: 32,
    }),
  );
  if (!isChatMessage(followup.choices?.[0]?.message)) {
    throw new CheckFailure('Model did not complete the tool-result conversation.');
  }
  const streamed = await complete({
    messages: [{ role: 'user', content: 'Reply with OK.' }],
    max_tokens: 32,
    stream: true,
  });
  if (!streamed.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream')) {
    throw new CheckFailure('Model did not return a streaming event response.');
  }
  let content = false;
  let finished = false;
  for (const line of (await text(streamed)).split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '[DONE]') {
      finished = true;
      continue;
    }
    if (!data) continue;
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      throw new CheckFailure('Model returned an invalid streaming event.');
    }
    const choice = event.choices?.[0];
    if (typeof choice?.delta?.content === 'string' && choice.delta.content.length) content = true;
    if (choice?.finish_reason) finished = true;
  }
  if (!content || !finished)
    throw new CheckFailure('A complete streamed chat response was not demonstrated.');
  log(
    'MODEL_OK: chat, streaming, tool-call arguments and tool-result conversation verified. No model response or credential was logged.',
  );
  return true;
}

export async function probeSmoke(options = {}) {
  const context = optionsWithDefaults(options);
  const report = { checkedAt: new Date().toISOString(), checks: [] };
  for (const [name, url] of [
    ['backend-login-config', 'http://backend:8080/apis/sys/auth/loginConfig'],
    ['agent', 'http://agent:3100/health'],
    ['web', 'http://web/home'],
    ['documents', 'http://web/documents/'],
    ['application-shell', 'http://web/applications/route-check/app'],
    ['application-page', 'http://web/applications/route-check/page/route-check'],
    ['application-help', 'http://web/applications/route-check/helpdoc'],
    ['web-backend-proxy', 'http://web/locode2/api/sys/auth/loginConfig'],
    ['web-agent-proxy', 'http://web/locode2/agents/health'],
  ]) {
    const response = await request(url, {}, context);
    if (name.includes('login-config') || name === 'web-backend-proxy') {
      const body = await json(response);
      if (body.code !== 0 || typeof body.data?.captchaEnabled !== 'boolean') {
        throw new CheckFailure(`Invalid login configuration: ${name}`);
      }
    }
    report.checks.push({ name, passed: true });
    context.log(`OK ${name}`);
  }
  let credentials;
  try {
    credentials = JSON.parse(context.readCredentials());
  } catch {
    throw new CheckFailure('Bootstrap credentials receipt is missing or invalid.');
  }
  if (
    credentials?.formatVersion !== 1 ||
    ![
      'installationId',
      'baselineId',
      'tenantCode',
      'platformLogin',
      'tenantLogin',
      'platformPassword',
      'tenantPassword',
    ].every((key) => typeof credentials[key] === 'string' && credentials[key].length > 0)
  ) {
    throw new CheckFailure('Bootstrap credentials receipt is incomplete.');
  }
  report.checks.push({ name: 'bootstrap-credentials-file', passed: true });
  context.log('OK bootstrap-credentials-file');
  report.modelConfigured = Boolean(
    context.env.OPENAI_BASE_URL?.trim() && context.env.OPENAI_MODEL?.trim(),
  );
  context.log(JSON.stringify(report));
}

export async function runProbe(mode, options = {}) {
  const context = optionsWithDefaults(options);
  try {
    if (mode === 'model') return (await probeModel(context)) ? 0 : 3;
    if (mode !== 'smoke') throw new CheckFailure('Unknown probe mode; use smoke or model.');
    await probeSmoke(context);
    return 0;
  } catch (error) {
    const detail =
      error instanceof CheckFailure
        ? error.message
        : 'Unable to finish the check (network, timeout or invalid response).';
    context.log(`CHECK_FAILED: ${detail}`);
    return 1;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = await runProbe(process.argv[2] ?? 'smoke');
}
