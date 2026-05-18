import assert from 'node:assert/strict'
import { test } from 'node:test'
import { app } from '../src/server.ts'
import { createProxyMcpAdapter } from '../../../packages/web/src/proxyMcp.ts'

test('agent MCP resources include generated Web skill resources', async () => {
  const response = await app.request('/api/agent/mcp/resources')
  assert.equal(response.status, 200)
  const payload = (await response.json()) as {
    resources?: Array<{ uri: string }>
  }
  const uris = new Set(payload.resources?.map((resource) => resource.uri))
  assert.ok(uris.has('skill://_catalog.md'))
  assert.ok(uris.has('skill://_instructions/AGENTS.md'))
  assert.ok(uris.has('skill://locode-api/SKILL.md'))
  assert.ok(uris.has('skill://locode-api/references/_index.md'))
  assert.ok(uris.has('skill://locode-api/references/api-gateway-schema.md'))
})

test('agent MCP resource can read catalog, index, real files, and directories', async () => {
  await assertReadable('skill://_catalog.md', 'Web Skill Catalog')
  await assertReadable('skill://locode-api/references/_index.md', 'api-gateway-schema.md')
  await assertReadable('skill://locode-api/references/api-gateway-schema.md', 'api-gateway')
  await assertReadable('skill://locode-api/references', 'api-gateway-schema.md')
})

test('agent MCP resource returns suggestions for guessed reference names', async () => {
  const response = await app.request('/api/agent/mcp/resource', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri: 'skill://locode-api/references/api-document-schema.md' }),
  })
  assert.equal(response.status, 404)
  const payload = (await response.json()) as {
    error?: string
    suggestions?: Array<{ uri: string }>
  }
  assert.equal(payload.error, 'Skill resource not found.')
  assert.ok(
    payload.suggestions?.some(
      (item) => item.uri === 'skill://locode-api/references/api-gateway-schema.md',
    ),
  )
})

test('agent MCP resource rejects traversal paths', async () => {
  const response = await app.request('/api/agent/mcp/resource', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri: 'skill://locode-db/../AGENTS.md' }),
  })
  assert.equal(response.status, 400)
})

test('proxy MCP read errors include sidecar suggestions', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        error: 'Skill resource not found.',
        suggestions: [
          {
            uri: 'skill://locode-api/references/api-gateway-schema.md',
            reason: 'Use the actual locode-api reference file name.',
          },
        ],
      }),
      {
        status: 404,
        statusText: 'Not Found',
        headers: { 'content-type': 'application/json' },
      },
    )
  try {
    const adapter = createProxyMcpAdapter({ readEndpoint: '/api/agent/mcp/resource' })
    await assert.rejects(
      () => adapter.readResource('skill://locode-api/references/api-document-schema.md'),
      /api-gateway-schema\.md/,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

async function assertReadable(uri: string, expectedText: string): Promise<void> {
  const response = await app.request('/api/agent/mcp/resource', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri }),
  })
  assert.equal(response.status, 200)
  const payload = (await response.json()) as { resource?: string }
  assert.match(payload.resource ?? '', new RegExp(escapeRegExp(expectedText)))
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
