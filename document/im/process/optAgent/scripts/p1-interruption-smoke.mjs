// Run from web-api: node --import tsx ../../../../../document/im/process/optAgent/scripts/p1-interruption-smoke.mjs
// Real Java authentication/storage and HTTP disconnect; deterministic local model, no external model calls.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
const root = new URL('../../../../../', import.meta.url);
const runtimeRoot = new URL('locode-www/vendor/claude-lib/apps/web-api/', root);
const require = createRequire(new URL('package.json', runtimeRoot));
const { serve } = require('@hono/node-server');
const { createRuntimeAgentRouter } = await import(new URL('src/runtimeAgent.ts', runtimeRoot));
const { createLocodeConversationStore } = await import(new URL('src/runtimeConversation.ts', runtimeRoot));
const { createLocodeIdentityVerifier } = await import(new URL('src/runtimeIdentity.ts', runtimeRoot));
const { createLocodeScopeAuthorizer } = await import(new URL('src/runtimeScope.ts', runtimeRoot));
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const account = accounts.match(/^\| A \| (UserA) \| ([^|]+) \|/m);
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const login = await fetch(`${base}/sys/auth/testLogin`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: inventory.scope.topUnit, loginSource: 'p1-interruption-smoke' }),
});
const token = login.headers.get('x-auth-token');
assert.ok(token, 'Login failed');
const headers = { 'content-type': 'application/json', 'x-auth-token': token };
let signalObserved = false;
let resume = false;
const report = { at: new Date().toISOString(), modelCalls: 0, businessWrites: false, roleChanges: false, checks: [] };
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
const options = {
  authenticate: createLocodeIdentityVerifier({ baseUrl: () => base }),
  authorizeScope: createLocodeScopeAuthorizer({ baseUrl: () => base }),
  conversationStore: h => createLocodeConversationStore({ baseUrl: base, headers: h }),
  streamModel: async function* ({ signal }) {
    if (resume) { yield 'P1 recovered answer'; return; }
    yield 'P1 partial answer';
    await new Promise(resolve => {
      const finish = () => { signalObserved = true; resolve(); };
      if (signal.aborted) finish();
      else signal.addEventListener('abort', finish, { once: true });
    });
  },
};
const router = createRuntimeAgentRouter(options);
const server = serve({ fetch: router.fetch, hostname: '127.0.0.1', port: 0 });
if (!server.listening) await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
let sessionId;
const restoredRouter = createRuntimeAgentRouter(options);
try {
  const response = await fetch(`${origin}/sessions`, { method: 'POST', headers, body: JSON.stringify({ applicationId: inventory.scope.applicationId }) });
  check('Create isolated temporary conversation', response.status === 200);
  sessionId = (await response.json()).sessionId;
  const abort = new AbortController();
  const stream = await fetch(`${origin}/sessions/${sessionId}/messages/stream`, { method: 'POST', headers, body: JSON.stringify({ message: 'P1 interruption acceptance probe' }), signal: abort.signal });
  check('Open real HTTP stream', stream.status === 200);
  const reader = stream.body.getReader();
  let text = '';
  while (!text.includes('P1 partial answer')) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false);
    text += new TextDecoder().decode(chunk.value);
  }
  abort.abort();
  await reader.cancel().catch(() => {});
  let state;
  const deadline = Date.now() + 20000;
  do {
    await new Promise(resolve => setTimeout(resolve, 100));
    const loaded = await restoredRouter.request(`/sessions/${sessionId}`, { headers });
    assert.equal(loaded.status, 200);
    state = await loaded.json();
  } while (state.busy && Date.now() < deadline);
  check('HTTP disconnect reaches model cancellation', signalObserved);
  check('Java persisted interrupted response and released lease', !state.busy && state.messages.some(m => m.content.includes('P1 partial answer') && m.content.includes('Response interrupted')));
  check('New router restores original user message exactly once', state.messages.filter(m => m.role === 'user').length === 1);
  resume = true;
  const followup = await restoredRouter.request(`/sessions/${sessionId}/messages/stream`, { method: 'POST', headers, body: JSON.stringify({ message: 'Continue after interruption' }) });
  check('Recovered conversation accepts next turn', followup.status === 200 && (await followup.text()).includes('message_done'));
  const final = await (await restoredRouter.request(`/sessions/${sessionId}`, { headers })).json();
  check('Follow-up persisted without duplicate messages', !final.busy && final.messages.length === 4 && final.messages[3].content === 'P1 recovered answer');
} catch (error) {
  report.failure = error.message;
  process.exitCode = 1;
} finally {
  if (sessionId) {
    const removed = await restoredRouter.request(`/sessions/${sessionId}`, { method: 'DELETE', headers });
    report.checks.push({ name: 'Temporary conversation removed', passed: removed.status === 200 });
    if (removed.status !== 200) process.exitCode = 1;
  }
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await writeFile(new URL('locode-platform-core/target/p1-interruption-result.json', root), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
