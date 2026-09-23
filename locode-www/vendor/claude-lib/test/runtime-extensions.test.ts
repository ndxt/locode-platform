import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createClaudeCodeAgentRuntime,
  createFileSystemAgentProvider,
  subagentDelegationGuidance,
} from '../packages/node/src/index.js';
import { createMemoryStorageAdapter } from '../packages/node/src/adapters/storage.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { RuntimeWebFetchClient } from '../packages/node/src/runtime/webFetch.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

const servers: Array<{ close: () => Promise<void> }> = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

describe('runtime extensions', () => {
  it('uses the same bounded automatic delegation policy for continuation turns', () => {
    const guidance = subagentDelegationGuidance('auto');
    expect(guidance).toContain('at least two independent');
    expect(guidance).toContain('short confirmation such as "continue"');
    expect(guidance).toContain('create new sub-agents rather than resuming interrupted instances');
    expect(guidance).toContain('Do not delegate a single small task');
    expect(subagentDelegationGuidance('explicit')).toContain('explicitly requests');
  });

  it('loads access and default write scopes from filesystem Agent frontmatter', async () => {
    const workspace = await createTempWorkspace();
    try {
      const agentDirectory = path.join(workspace.cwd, '.claude', 'agents');
      await mkdir(agentDirectory, { recursive: true });
      await writeFile(
        path.join(agentDirectory, 'scoped-writer.md'),
        [
          '---',
          'name: scoped-writer',
          'description: Scoped implementation agent',
          'access: write',
          'default_write_scopes: [src/pages, src/api]',
          '---',
          'Implement only inside the declared scopes.',
        ].join('\n'),
        'utf8',
      );
      const adapter = createNodeWorkspaceAdapter(workspace.cwd);

      const agents = await createFileSystemAgentProvider().listAgents({
        cwd: workspace.cwd,
        workspace: adapter,
      });

      expect(agents).toContainEqual(
        expect.objectContaining({
          name: 'scoped-writer',
          access: 'write',
          defaultWriteScopes: ['src/pages', 'src/api'],
        }),
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('keeps attachments and WebFetch disabled by default', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(
        session.send({
          text: 'hello',
          attachments: [{ type: 'file', name: 'ignored.txt', data: Buffer.from('hidden needle') }],
        }),
      );

      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.not.arrayContaining([
          'ListAttachments',
          'ReadAttachment',
          'SearchAttachments',
          'WebFetch',
        ]),
      });
      expect(model.requests[0]?.messages[0]?.content).toBe('hello');
    } finally {
      await workspace.cleanup();
    }
  });

  it('stores attachments, budgets model-visible content, and exposes read/search tools', async () => {
    const workspace = await createTempWorkspace();
    const cacheDir = path.join(workspace.cwd, '.cache', 'attachments');
    const attachmentText = 'alpha\nneedle line\nomega\n';
    const attachmentId = `att_${createHash('sha256').update(attachmentText).digest('hex').slice(0, 20)}`;
    try {
      const model = new ScriptedModel(async (request) => {
        const lastMessage = request.messages.at(-1);
        if (lastMessage?.role === 'tool') {
          return streamEvents([
            { type: 'message_start', messageId: 'final' },
            {
              type: 'text_delta',
              text: lastMessage.content.includes('needle') ? 'found' : 'missing',
            },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        const last = lastMessage?.content ?? '';
        if (last.includes('search attachment')) {
          return streamEvents([
            { type: 'message_start', messageId: 'search' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'search_attachment',
              name: 'SearchAttachments',
              inputDelta: '{"query":"needle"}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
        if (last.includes('read attachment')) {
          return streamEvents([
            { type: 'message_start', messageId: 'read' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'read_attachment',
              name: 'ReadAttachment',
              inputDelta: JSON.stringify({ id: attachmentId, offset: 2, limit: 1 }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'ok' },
          { type: 'text_delta', text: 'registered' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        attachments: {
          enabled: true,
          cacheDir,
          maxSingleBytes: 1024,
          maxModelCharsPerAttachment: 40,
          maxModelCharsTotal: 120,
        },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const first = await collect(
        session.send({
          text: 'please inspect',
          attachments: [
            {
              type: 'document',
              name: 'notes.txt',
              mimeType: 'text/plain',
              data: Buffer.from(attachmentText),
            },
          ],
        }),
      );
      const messages = await session.getMessages();

      expect(first[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining(['ListAttachments', 'ReadAttachment', 'SearchAttachments']),
      });
      expect(model.requests[0]?.messages[0]?.content).toContain(attachmentId);
      expect(model.requests[0]?.messages[0]?.content).toContain('Attachment summaries truncated');
      expect(messages[0]?.metadata?.attachments).toEqual(expect.any(Array));

      const search = await collect(session.send('search attachment'));
      expect(
        search.some(
          (event) =>
            event.type === 'tool_result' && JSON.stringify(event.result).includes('needle line'),
        ),
      ).toBe(true);

      const read = await collect(session.send('read attachment'));
      expect(
        read.some(
          (event) =>
            event.type === 'tool_result' && JSON.stringify(event.result).includes('needle line'),
        ),
      ).toBe(true);
    } finally {
      await workspace.cleanup();
    }
  });

  it('sends small image attachments as multimodal content blocks', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        attachments: {
          enabled: true,
          cacheDir: path.join(workspace.cwd, '.cache'),
          inlineImageMaxBytes: 100,
        },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      await collect(
        session.send({
          text: 'describe image',
          attachments: [
            {
              type: 'image',
              name: 'tiny.png',
              mimeType: 'image/png',
              data: Buffer.from([1, 2, 3]),
            },
          ],
        }),
      );

      expect(model.requests[0]?.messages[0]?.contentBlocks).toEqual([
        expect.objectContaining({ type: 'text', text: expect.stringContaining('tiny.png') }),
        expect.objectContaining({ type: 'image', mimeType: 'image/png', data: 'AQID' }),
      ]);
    } finally {
      await workspace.cleanup();
    }
  });

  it('loads CLAUDE.md, includes, rules, and matching path frontmatter when memory is enabled', async () => {
    const workspace = await createTempWorkspace();
    const subdir = path.join(workspace.cwd, 'sub');
    try {
      await mkdir(path.join(workspace.cwd, '.claude', 'rules'), { recursive: true });
      await mkdir(subdir, { recursive: true });
      await writeFile(
        path.join(workspace.cwd, 'CLAUDE.md'),
        'root rule\n@./included.md\n@./binary.png\n',
        'utf8',
      );
      await writeFile(path.join(workspace.cwd, 'included.md'), 'included rule', 'utf8');
      await writeFile(path.join(workspace.cwd, 'binary.png'), 'not memory', 'utf8');
      await writeFile(path.join(workspace.cwd, '.claude', 'CLAUDE.md'), 'dot claude rule', 'utf8');
      await writeFile(
        path.join(workspace.cwd, '.claude', 'rules', 'common.md'),
        'common rule',
        'utf8',
      );
      await writeFile(
        path.join(workspace.cwd, '.claude', 'rules', 'sub.md'),
        '---\npaths: ["sub"]\n---\nsub path rule',
        'utf8',
      );
      await writeFile(
        path.join(workspace.cwd, '.claude', 'rules', 'other.md'),
        '---\npaths: ["other"]\n---\nother path rule',
        'utf8',
      );

      const model = new ScriptedModel(async (request) => {
        expect(request.system).toContain('root rule');
        expect(request.system).toContain('included rule');
        expect(request.system).toContain('dot claude rule');
        expect(request.system).toContain('common rule');
        expect(request.system).toContain('sub path rule');
        expect(request.system).not.toContain('other path rule');
        expect(request.system).not.toContain('not memory');
        return streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        memory: { enabled: true, includeUser: false },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: subdir });
      await collect(session.send('hello'));
    } finally {
      await workspace.cleanup();
    }
  });

  it('enables WebFetch only when configured and processes fetched content through the model', async () => {
    const workspace = await createTempWorkspace();
    const server = await startTestServer({
      '/page': {
        status: 200,
        headers: { 'content-type': 'text/html' },
        body: '<html><body><h1>Hello World</h1><p>Needle text.</p></body></html>',
      },
    });
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.querySource === 'web_fetch_apply') {
          expect(request.messages[0]?.content).toContain('Hello World');
          expect(request.metadata.sessionId).toBe('node_webfetch_session');
          return streamEvents([
            { type: 'message_start', messageId: 'summary' },
            { type: 'text_delta', text: 'summary: Needle text' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'fetch' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'web_fetch',
            name: 'WebFetch',
            inputDelta: JSON.stringify({ url: `${server.url}/page`, prompt: 'extract title' }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        webFetch: { enabled: true, maxMarkdownChars: 1000 },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'node_webfetch_session',
      });
      const events = await collect(session.send('fetch page'));

      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining(['WebFetch']),
      });
      expect(
        events.some(
          (event) =>
            event.type === 'tool_result' &&
            typeof event.result === 'object' &&
            event.result !== null &&
            'result' in event.result &&
            event.result.result === 'summary: Needle text',
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'done', isError: false });
    } finally {
      await workspace.cleanup();
    }
  });

  it('WebFetch client caches content and reports cross-host redirects', async () => {
    const workspace = await createTempWorkspace();
    let hits = 0;
    const server = await startTestServer({
      '/page': {
        status: 200,
        headers: { 'content-type': 'text/plain' },
        body: () => {
          hits += 1;
          return 'cached text';
        },
      },
      '/cross': {
        status: 302,
        headers: { location: 'https://example.com/next' },
        body: '',
      },
    });
    try {
      const model = new ScriptedModel(async () => streamEvents([]));
      const client = new RuntimeWebFetchClient({
        modelAdapter: model,
        options: { enabled: true, maxContentBytes: 1024 },
      });
      const first = await client.fetch(`${server.url}/page`);
      const second = await client.fetch(`${server.url}/page`);
      const redirect = await client.fetch(`${server.url}/cross`);

      expect(first).toMatchObject({ type: 'content', markdown: 'cached text' });
      expect(second).toMatchObject({ type: 'content', fromCache: true });
      expect(hits).toBe(1);
      expect(redirect).toMatchObject({
        type: 'redirect',
        redirectUrl: 'https://example.com/next',
      });
    } finally {
      await workspace.cleanup();
    }
  });
});

async function startTestServer(
  routes: Record<
    string,
    {
      status: number;
      headers?: Record<string, string>;
      body: string | (() => string);
    }
  >,
): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((request, response) => {
    const route = routes[request.url ?? ''];
    if (!route) {
      response.writeHead(404).end('not found');
      return;
    }
    response.writeHead(route.status, route.headers);
    response.end(typeof route.body === 'function' ? route.body() : route.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Test server did not bind to a TCP port.');
  const handle = {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
  servers.push(handle);
  return handle;
}
