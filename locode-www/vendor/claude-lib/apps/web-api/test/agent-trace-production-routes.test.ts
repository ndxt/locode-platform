import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.NODE_ENV = 'production';
delete process.env.AGENT_TRACE_LEVEL;
delete process.env.AGENT_TRACE_MAX_LEVEL;
delete process.env.AGENT_TRACE_API_ENABLED;

const { app } = await import('../src/server.ts');

test('production exposes a same-origin off clamp while keeping trace mutation disabled', async () => {
  const configResponse = await app.request('/api/agent-traces/config', {
    headers: { host: 'agent.example', origin: 'https://agent.example' },
  });
  assert.equal(configResponse.status, 200);
  const config = (await configResponse.json()) as Record<string, unknown>;
  assert.equal(config.enabled, false);
  assert.equal(config.apiEnabled, false);
  assert.equal(config.level, 'off');
  assert.equal(config.maxLevel, 'off');
  assert.equal(config.enforceMaxLevel, true);

  const crossOriginResponse = await app.request('/api/agent-traces/config', {
    headers: { host: 'agent.example', origin: 'https://evil.example' },
  });
  assert.equal(crossOriginResponse.status, 403);

  const ingestResponse = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: 'agent.example',
      origin: 'https://agent.example',
    },
    body: JSON.stringify({ events: [] }),
  });
  assert.equal(ingestResponse.status, 404);

  const deleteAllResponse = await app.request('/api/agent-traces', { method: 'DELETE' });
  assert.equal(deleteAllResponse.status, 404);
});
