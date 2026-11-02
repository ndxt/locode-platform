import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import {
  createClaudeCodeAgentRuntime,
  type ModelAdapter,
  type RuntimeMessage,
} from '../packages/core/src/browser.js';
import {
  ClaudeWebDatabase,
  createBrowserAgentProvider,
  createBrowserLspAdapter,
  createBrowserSkillProvider,
  createBrowserWorkspaceMemoryServiceFactory,
  createIndexedDbAttachmentServiceFactory,
  createIndexedDbStorageAdapter,
  createIndexedDbWorkspaceAdapter,
  createProxyMcpAdapter,
  createProxyWebFetchServiceFactory,
  importBrowserSkillZip,
  listBrowserWorkspaceInstructionFiles,
  listBrowserWorkspaceSkills,
} from '../packages/web/src/index.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  ScriptedBrowserModel,
} from './browserHarness.js';
import { importSkillZipFiles } from '../apps/web/src/app/skillImports.js';
import { createWebFetchTool } from '../packages/core/src/tools/web/createWebFetchTool.js';
import type { ToolExecutionContext } from '../packages/core/src/tools/types.js';

describe('web indexeddb adapters', () => {
  it('loads access and default write scopes from browser Agent frontmatter', async () => {
    const db = testDb('agent-frontmatter');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.writeTextAtomic(
        '.claude/agents/scoped-writer.md',
        [
          '---',
          'name: scoped-writer',
          'description: Scoped implementation agent',
          'access: write',
          'defaultWriteScopes: [src/pages, src/api]',
          '---',
          'Implement only inside the declared scopes.',
        ].join('\n'),
        { createDirs: true },
      );

      const agents = await createBrowserAgentProvider().listAgents({
        cwd: workspace.cwd(),
        workspace,
      });

      expect(agents).toContainEqual(
        expect.objectContaining({
          name: 'scoped-writer',
          access: 'write',
          defaultWriteScopes: ['src/pages', 'src/api'],
        }),
      );
    } finally {
      db.close();
    }
  });

  it('stores, lists, searches, and protects workspace text files', async () => {
    const db = testDb('workspace');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.writeTextAtomic('src/a.ts', 'alpha\nbeta\n', { createDirs: true });
      await workspace.writeTextAtomic('src/nested/b.ts', 'gamma\nalpha\n', { createDirs: true });
      expect(workspace.createDirectory).toBeDefined();
      await workspace.createDirectory!('empty/nested', { recursive: true });

      await expect(
        workspace.readTextRange('src/a.ts', { offsetLine: 2, limitLines: 1 }),
      ).resolves.toMatchObject({ content: 'beta', startLine: 2, numLines: 1 });
      await expect(workspace.stat('/workspace/empty/nested')).resolves.toMatchObject({
        exists: true,
        isDirectory: true,
        isFile: false,
      });
      await expect(workspace.listDir('/workspace/empty/nested')).resolves.toEqual([]);
      await expect(workspace.listDir('/workspace/empty')).resolves.toEqual([
        expect.objectContaining({ name: 'nested', isDirectory: true }),
      ]);
      await expect(workspace.listDir('/workspace/src')).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'a.ts', isFile: true }),
          expect.objectContaining({ name: 'nested', isDirectory: true }),
        ]),
      );
      await expect(workspace.glob('**/*.ts', { cwd: workspace.cwd() })).resolves.toEqual([
        'src/a.ts',
        'src/nested/b.ts',
      ]);
      await expect(workspace.grep('alpha', { cwd: workspace.cwd() })).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: 'src/a.ts', line: 1 }),
          expect.objectContaining({ path: 'src/nested/b.ts', line: 2 }),
        ]),
      );
      expect(workspace.movePath).toBeDefined();
      await workspace.movePath!('src/a.ts', 'src/renamed.ts');
      await expect(workspace.readTextWithMetadata('src/a.ts')).resolves.toMatchObject({
        exists: false,
      });
      await expect(workspace.readTextWithMetadata('src/renamed.ts')).resolves.toMatchObject({
        exists: true,
        content: 'alpha\nbeta\n',
      });
      await workspace.movePath!('src/nested', 'empty/moved');
      await expect(workspace.readTextWithMetadata('src/nested/b.ts')).resolves.toMatchObject({
        exists: false,
      });
      await expect(workspace.readTextWithMetadata('empty/moved/b.ts')).resolves.toMatchObject({
        exists: true,
        content: 'gamma\nalpha\n',
      });
      await expect(workspace.glob('**/*.ts', { cwd: workspace.cwd() })).resolves.toEqual([
        'empty/moved/b.ts',
        'src/renamed.ts',
      ]);
      expect(workspace.deleteFile).toBeDefined();
      await expect(workspace.deleteFile!('empty/moved')).rejects.toThrow(/recursive/);
      await workspace.deleteFile!('empty/moved', { recursive: true });
      await expect(workspace.glob('**/*.ts', { cwd: workspace.cwd() })).resolves.toEqual([
        'src/renamed.ts',
      ]);
      await expect(workspace.readTextWithMetadata('empty/moved/b.ts')).resolves.toMatchObject({
        exists: false,
      });

      const before = await workspace.readTextWithMetadata('src/renamed.ts');
      await workspace.writeTextAtomic('src/renamed.ts', 'changed\n', {
        expectedVersion: before.version,
      });
      await expect(
        workspace.writeTextAtomic('src/renamed.ts', 'stale\n', {
          expectedVersion: before.version,
        }),
      ).rejects.toThrow(/changed/);

      await workspace.clear();
      await expect(workspace.listFiles()).resolves.toEqual([]);
      await expect(workspace.listDir(workspace.cwd())).resolves.toEqual([]);
    } finally {
      await db.delete();
    }
  });

  it('uses transactional existence and revision guards for agent mutations', async () => {
    const db = testDb('workspace-agent-cas');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.writeTextAtomic('src/existing.ts', 'initial\n', {
        createDirs: true,
        expectedExists: false,
      });
      const before = await workspace.readTextWithMetadata('src/existing.ts');
      await workspace.writeTextAtomic('src/existing.ts', 'newer\n', {
        expectedExists: true,
        expectedVersion: before.version,
      });

      await expect(
        workspace.deleteFile!('src/existing.ts', {
          expectedExists: true,
          expectedVersion: before.version,
        }),
      ).rejects.toMatchObject({ code: 'AGENT_WRITE_CONFLICT' });
      await expect(
        workspace.movePath!('src/existing.ts', 'src/moved.ts', {
          expectedSourceExists: true,
          expectedSourceVersion: before.version,
          expectedDestinationExists: false,
        }),
      ).rejects.toMatchObject({ code: 'AGENT_WRITE_CONFLICT' });
      await expect(workspace.readTextWithMetadata('src/existing.ts')).resolves.toMatchObject({
        content: 'newer\n',
      });

      const createResults = await Promise.allSettled([
        workspace.writeTextAtomic('src/raced.ts', 'Agent A\n', { expectedExists: false }),
        workspace.writeTextAtomic('src/raced.ts', 'Agent B\n', { expectedExists: false }),
      ]);
      expect(createResults.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(createResults.filter((result) => result.status === 'rejected')).toHaveLength(1);
      const rejected = createResults.find(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );
      expect(rejected?.reason).toMatchObject({ code: 'AGENT_WRITE_CONFLICT' });
      await expect(workspace.readTextWithMetadata('src/raced.ts')).resolves.toMatchObject({
        exists: true,
        content: expect.stringMatching(/^Agent [AB]\n$/),
      });
    } finally {
      await db.delete();
    }
  });

  it('stores resumable transcripts and session summaries', async () => {
    const db = testDb('storage');
    try {
      const storage = createIndexedDbStorageAdapter({ db });
      await storage.writeTranscript(
        's1',
        [
          {
            id: 'u1',
            role: 'user',
            content: 'hello from browser',
          },
        ],
        {
          cwd: '/workspace',
          model: 'model-a',
          provider: 'provider-a',
        },
      );
      await storage.appendTranscript('s1', [
        {
          id: 'a1',
          role: 'assistant',
          content: 'hi',
        },
      ]);

      await expect(storage.readTranscript('s1')).resolves.toHaveLength(2);
      await expect(storage.listSessions({ cwd: '/workspace' })).resolves.toEqual([
        expect.objectContaining({
          sessionId: 's1',
          messageCount: 2,
          firstPrompt: 'hello from browser',
          model: 'model-a',
        }),
      ]);
      await expect(storage.getLatestSession({ cwd: '/workspace' })).resolves.toMatchObject({
        sessionId: 's1',
      });
    } finally {
      await db.delete();
    }
  });

  it('excludes internal recovery prompts from browser session summaries', async () => {
    const db = testDb('storage-recovery-prompts');
    try {
      const storage = createIndexedDbStorageAdapter({ db });
      const messages: RuntimeMessage[] = [
        {
          id: 'output-recovery',
          role: 'user',
          content: 'retry after output limit',
          metadata: { runtime: 'max_output_tokens_recovery' },
        },
        {
          id: 'tool-rejected',
          role: 'user',
          content: 'retry with corrected tool input',
          metadata: { runtime: 'tool_input_rejected' },
        },
        { id: 'visible', role: 'user', content: 'visible browser prompt: tool_input_rejected' },
        {
          id: 'later-rejection',
          role: 'user',
          content: 'correct the unavailable tool',
          metadata: { runtime: 'tool_input_rejected' },
        },
      ];
      await storage.writeTranscript('recovery-session', messages, { cwd: '/workspace' });
      await expect(storage.getLatestSession({ cwd: '/workspace' })).resolves.toMatchObject({
        firstPrompt: 'visible browser prompt: tool_input_rejected',
        lastPrompt: 'visible browser prompt: tool_input_rejected',
      });
      await expect(storage.readTranscript('recovery-session')).resolves.toEqual(messages);
    } finally {
      await db.delete();
    }
  });

  it('stores sidechain and agent metadata with session ids', async () => {
    const db = testDb('storage-sidechains');
    try {
      const storage = createIndexedDbStorageAdapter({ db });
      await storage.appendSidechainTranscript(
        'agent-a',
        [{ id: 'u1', role: 'user', content: 'delegate' }],
        null,
        's1',
      );
      await storage.writeAgentMetadata('agent-a', { kind: 'worker' }, 's1');

      await expect(db.sidechains.get('agent-a')).resolves.toMatchObject({
        agentId: 'agent-a',
        sessionId: 's1',
      });
      await expect(db.agentMetadata.get('agent-a')).resolves.toMatchObject({
        agentId: 'agent-a',
        sessionId: 's1',
        metadata: { kind: 'worker' },
      });
    } finally {
      await db.delete();
    }
  });

  it('prepares, lists, reads, and searches browser attachments', async () => {
    const db = testDb('attachments');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      const service = await createIndexedDbAttachmentServiceFactory({ db })({
        sessionId: 's1',
        cwd: workspace.cwd(),
        currentDirectory: workspace.cwd(),
        workspace,
      });

      const prepared = await service.prepare('inspect this', [
        {
          type: 'file',
          name: 'note.txt',
          mimeType: 'text/plain',
          data: new TextEncoder().encode('attached alpha\nattached beta'),
        },
      ]);
      const duplicate = await service.prepare('inspect this again', [
        {
          type: 'file',
          name: 'note.txt',
          mimeType: 'text/plain',
          data: new TextEncoder().encode('attached alpha\nattached beta'),
        },
      ]);

      expect(prepared.text).toContain('<attachments>');
      expect(prepared.records).toHaveLength(1);
      expect(duplicate.records[0].id).toBe(prepared.records[0].id);
      await expect(service.list()).resolves.toHaveLength(1);
      await expect(
        service.readText(prepared.records[0].id, { offsetLine: 2, limitLines: 1 }),
      ).resolves.toMatchObject({ content: 'attached beta', startLine: 2 });
      await expect(service.search('alpha')).resolves.toEqual([
        expect.objectContaining({ index: expect.any(Number) }),
      ]);
    } finally {
      await db.delete();
    }
  });

  it('extracts docx text through the browser attachment service', async () => {
    const db = testDb('docx-attachments');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('docx extraction should not call the server endpoint'));
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      const service = await createIndexedDbAttachmentServiceFactory({
        db,
        serverExtractionEndpoint: '/api/attachments/extract-text',
      })({
        sessionId: 's1',
        cwd: workspace.cwd(),
        currentDirectory: workspace.cwd(),
        workspace,
      });
      const docxBytes = createMinimalDocxBytes('Browser docx extraction works');

      const prepared = await service.prepare('read this document', [
        {
          type: 'document',
          name: 'requirements.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          data: docxBytes,
        },
      ]);

      expect(prepared.text).toContain('Browser docx extraction works');
      expect(prepared.records).toHaveLength(1);
      expect(prepared.records[0]).toMatchObject({
        name: 'requirements.docx',
        textExtracted: true,
        textChars: expect.any(Number),
      });
      expect(fetchMock).not.toHaveBeenCalled();
      await expect(service.readText(prepared.records[0].id)).resolves.toMatchObject({
        content: expect.stringContaining('Browser docx extraction works'),
        startLine: 1,
      });

      const now = new Date().toISOString();
      await db.attachments.put({
        id: 'att_old_docx',
        sessionId: 's1',
        hash: 'old-docx-hash',
        type: 'document',
        name: 'old-requirements.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: docxBytes.byteLength,
        createdAt: now,
        updatedAt: now,
        blobPath: 'idb://attachments/att_old_docx/blob',
        textChars: 0,
        textExtracted: false,
        extractionError:
          'Text extraction is not available for this file type in the browser adapter.',
        sessions: ['s1'],
        summary: 'No extracted text.',
        bytes: new Blob([new Uint8Array(docxBytes)], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      });
      const preparedHistory = await service.prepare('read previous upload', [
        {
          type: 'document',
          name: 'old-requirements.docx',
          uri: 'idb://attachments/att_old_docx/text',
        },
      ]);
      expect(preparedHistory.text).toContain('Browser docx extraction works');

      await expect(service.list()).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'att_old_docx',
            textExtracted: true,
            textChars: expect.any(Number),
          }),
        ]),
      );
      await expect(service.readText('att_old_docx')).resolves.toMatchObject({
        content: expect.stringContaining('Browser docx extraction works'),
        startLine: 1,
      });
      await expect(db.attachments.get('att_old_docx')).resolves.toMatchObject({
        textExtracted: true,
        textChars: expect.any(Number),
        textPath: 'idb://attachments/att_old_docx/text',
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('extracts doc text through the configured server endpoint', async () => {
    const db = testDb('doc-attachments');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            text: 'Legacy doc extraction works',
            extracted: true,
          }),
          {
            headers: { 'content-type': 'application/json' },
          },
        ),
    );
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      const service = await createIndexedDbAttachmentServiceFactory({
        db,
        serverExtractionEndpoint: '/api/attachments/extract-text',
      })({
        sessionId: 's1',
        cwd: workspace.cwd(),
        currentDirectory: workspace.cwd(),
        workspace,
      });

      const prepared = await service.prepare('read this document', [
        {
          type: 'document',
          name: 'requirements.doc',
          mimeType: 'application/msword',
          data: new Uint8Array([1, 2, 3]),
        },
      ]);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toContain('/api/attachments/extract-text');
      expect(String(url)).toContain('name=requirements.doc');
      expect(String(url)).toContain('mimeType=application%2Fmsword');
      expect(init).toMatchObject({
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream' },
      });
      expect(prepared.text).toContain('Legacy doc extraction works');
      expect(prepared.records[0]).toMatchObject({
        name: 'requirements.doc',
        textExtracted: true,
        textChars: expect.any(Number),
      });
      await expect(service.readText(prepared.records[0].id)).resolves.toMatchObject({
        content: 'Legacy doc extraction works',
        startLine: 1,
      });
      await expect(service.search('Legacy')).resolves.toEqual([
        expect.objectContaining({ index: expect.any(Number) }),
      ]);

      const now = new Date().toISOString();
      await db.attachments.put({
        id: 'att_old_doc',
        sessionId: 's1',
        hash: 'old-doc-hash',
        type: 'document',
        name: 'old-requirements.doc',
        mimeType: 'application/msword',
        size: 2,
        createdAt: now,
        updatedAt: now,
        blobPath: 'idb://attachments/att_old_doc/blob',
        textChars: 0,
        textExtracted: false,
        extractionError:
          'Text extraction is not available for this file type in the browser adapter.',
        sessions: ['s1'],
        summary: 'No extracted text.',
        bytes: new Blob([new Uint8Array([4, 5])], { type: 'application/msword' }),
      });
      fetchMock.mockClear();
      await expect(service.readText('att_old_doc')).resolves.toMatchObject({
        content: 'Legacy doc extraction works',
        startLine: 1,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await expect(db.attachments.get('att_old_doc')).resolves.toMatchObject({
        textExtracted: true,
        textChars: expect.any(Number),
        textPath: 'idb://attachments/att_old_doc/text',
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('keeps doc extraction errors readable when the server endpoint fails', async () => {
    const db = testDb('doc-attachment-errors');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: 'server unavailable' }), {
          status: 500,
          statusText: 'Internal Server Error',
          headers: { 'content-type': 'application/json' },
        }),
    );
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      const service = await createIndexedDbAttachmentServiceFactory({
        db,
        serverExtractionEndpoint: '/api/attachments/extract-text',
      })({
        sessionId: 's1',
        cwd: workspace.cwd(),
        currentDirectory: workspace.cwd(),
        workspace,
      });

      const prepared = await service.prepare('read this document', [
        {
          type: 'document',
          name: 'broken.doc',
          mimeType: 'application/msword',
          data: new Uint8Array([1, 2, 3]),
        },
      ]);

      expect(prepared.records[0]).toMatchObject({
        textExtracted: false,
        extractionError: 'Server text extraction failed (500): server unavailable',
      });
      expect(prepared.text).toContain('Server text extraction failed (500): server unavailable');
      await expect(service.readText(prepared.records[0].id)).resolves.toMatchObject({
        content: '',
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('passes the invoking session from WebFetch tools to the browser summary proxy', async () => {
    const db = testDb('webfetch-session');
    const summaryRequests: unknown[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).endsWith('/fetch')) {
        return Response.json({
          type: 'content',
          url: 'https://example.com',
          finalUrl: 'https://example.com',
          status: 200,
          statusText: 'OK',
          contentType: 'text/markdown',
          bytes: 7,
          markdown: 'Content',
          fromCache: false,
        });
      }
      summaryRequests.push(JSON.parse(String(init?.body)));
      return Response.json({ text: 'Summary' });
    });
    const workspace = createIndexedDbWorkspaceAdapter({ db });
    const runtime = await createClaudeCodeAgentRuntime({
      webFetch: { enabled: true },
      adapters: {
        permissions: browserAutoPermission(),
        workspace,
        model: new ScriptedBrowserModel((request) =>
          browserStreamEvents(
            request.messages.some((message) => message.role === 'tool')
              ? [
                  { type: 'text_delta', text: 'done' },
                  { type: 'message_stop', stopReason: 'stop' },
                ]
              : [
                  {
                    type: 'tool_use_delta',
                    index: 0,
                    toolUseId: 'fetch_page',
                    name: 'WebFetch',
                    inputDelta: JSON.stringify({ url: 'https://example.com', prompt: 'Summarize' }),
                  },
                  { type: 'message_stop', stopReason: 'tool_calls' },
                ],
          ),
        ),
      },
      services: { createWebFetchService: createProxyWebFetchServiceFactory() },
    });
    try {
      for (const sessionId of ['webfetch_session_a', 'webfetch_session_b']) {
        const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId });
        const events = await collectBrowserEvents(session.send('Summarize this page'));
        expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
      }
      expect(summaryRequests).toEqual([
        { prompt: 'Summarize', markdown: 'Content', sessionId: 'webfetch_session_a' },
        { prompt: 'Summarize', markdown: 'Content', sessionId: 'webfetch_session_b' },
      ]);
    } finally {
      await runtime.dispose();
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('uses a child trace session for WebFetch when tool services belong to the parent', async () => {
    const applyPrompt = vi.fn().mockResolvedValue('Summary');
    const context = {
      trace: { sessionId: 'child_session' },
      services: {
        sessionId: 'parent_session',
        abortSignal: new AbortController().signal,
        webFetch: { enabled: true },
        webFetchClient: {
          fetch: async () => ({ type: 'content', markdown: 'Content' }),
          applyPrompt,
        },
      },
    } as unknown as ToolExecutionContext;
    const result = await createWebFetchTool()
      .execute({ url: 'https://example.com', prompt: 'Summarize' }, context)
      .next();
    expect(result.done).toBe(true);
    expect(result.value).not.toHaveProperty('isError', true);
    expect(applyPrompt).toHaveBeenCalledWith(
      'Summarize',
      'Content',
      context.services.abortSignal,
      'child_session',
    );
  });

  it('registers the browser tool surface through public runtime APIs', async () => {
    const db = testDb('runtime');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.importTextFiles({
        '.claude/skills/example/SKILL.md': '---\nname: example\n---\nSkill body.\n',
      });
      const model: ModelAdapter = {
        async *stream() {
          yield* browserStreamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'ready' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        },
      };
      const runtime = await createClaudeCodeAgentRuntime({
        attachments: { enabled: true },
        webFetch: { enabled: true },
        adapters: {
          model,
          workspace,
          permissions: browserAutoPermission(),
          storage: createIndexedDbStorageAdapter({ db }),
          agents: createBrowserAgentProvider(),
          skills: createBrowserSkillProvider(),
          mcp: createProxyMcpAdapter(),
          lsp: createBrowserLspAdapter({ workspace }),
        },
        services: {
          createAttachmentService: createIndexedDbAttachmentServiceFactory({ db }),
          createWebFetchService: createProxyWebFetchServiceFactory(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId: 'web_tools' });
      const events = await collectBrowserEvents(session.send('hello'));
      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining([
          'Read',
          'Edit',
          'Write',
          'CreateDirectory',
          'Move',
          'Glob',
          'Grep',
          'TodoWrite',
          'EnterPlanMode',
          'ExitPlanMode',
          'Skill',
          'ListMcpResources',
          'ReadMcpResource',
          'LSP',
          'WebFetch',
          'ListAttachments',
          'ReadAttachment',
          'SearchAttachments',
        ]),
      });
      expect(events[0]).toMatchObject({ type: 'session_init' });
      if (events[0]?.type === 'session_init') {
        expect(events[0].tools).not.toContain('Agent');
        expect(events[0].tools).not.toContain('AgentList');
        expect(events[0].tools).not.toContain('AgentWait');
        expect(events[0].tools).not.toContain('AgentCancel');
      }
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'ready', isError: false });
      await session.dispose();
      await runtime.dispose();

      const enabledRuntime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace,
          permissions: browserAutoPermission(),
          storage: createIndexedDbStorageAdapter({ db }),
        },
      });
      const enabledSession = await enabledRuntime.createSession({
        cwd: workspace.cwd(),
        sessionId: 'web_tools_subagents',
      });
      const enabledEvents = await collectBrowserEvents(enabledSession.send('hello'));
      expect(enabledEvents[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining(['Agent', 'AgentList', 'AgentWait', 'AgentCancel']),
      });
      await enabledSession.dispose();
      await enabledRuntime.dispose();
    } finally {
      await db.delete();
    }
  });

  it('can disable MCP skill proxy methods while keeping MCP resources', () => {
    const mcp = createProxyMcpAdapter({ enableSkills: false });

    expect(mcp.listResources).toBeDefined();
    expect(mcp.readResource).toBeDefined();
    expect(mcp.listSkills).toBeUndefined();
    expect(mcp.loadSkill).toBeUndefined();
  });

  it('loads browser workspace skills with standard frontmatter', async () => {
    const db = testDb('skills');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.importTextFiles({
        '.claude/skills/std/SKILL.md': [
          '---',
          'description: Browser standard skill',
          'allowed-tools: [Read]',
          'argument-hint: "<file>"',
          'when_to_use: When browser skill parsing is needed',
          'user-invocable: false',
          'arguments: [target]',
          '---',
          'Inspect $target with $ARGUMENTS in ${CLAUDE_SESSION_ID}.',
        ].join('\n'),
        '.claude/skills/std/tools/id.tool.json': JSON.stringify({
          schema: 'claude-web-skill-tool/v1',
          name: 'generate_id',
          description: 'Generate an id.',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
          runner: { kind: 'randomId', length: 8, alphabet: 'lowernum', countInput: 'count' },
        }),
        '.claude/skills/std/tools/bad.tool.json': JSON.stringify({
          schema: 'claude-web-skill-tool/v1',
          name: 'bad tool',
          description: 'Bad tool.',
          inputSchema: { type: 'object' },
          runner: { kind: 'randomId' },
        }),
      });
      const provider = createBrowserSkillProvider();
      const skills = await provider.listSkills({ cwd: workspace.cwd(), workspace });
      expect(skills).toEqual([
        expect.objectContaining({
          name: 'std',
          description: 'Browser standard skill',
          allowedTools: ['Read'],
          argumentHint: '<file>',
          whenToUse: 'When browser skill parsing is needed',
          userInvocable: false,
          tools: [
            expect.objectContaining({
              skillName: 'std',
              name: 'generate_id',
              runner: expect.objectContaining({ kind: 'randomId', length: 8, countInput: 'count' }),
            }),
          ],
        }),
      ]);
      expect(skills[0]?.metadata?.skillToolErrors).toEqual([
        expect.stringContaining('Skill tool name'),
      ]);
      const loaded = await provider.loadSkill('std', {
        cwd: workspace.cwd(),
        workspace,
        args: 'src/a.ts',
        sessionId: 'web_session',
      });
      expect(loaded?.content).toContain('Inspect src/a.ts with src/a.ts in web_session.');
      expect(loaded?.tools?.map((tool) => tool.name)).toEqual(['generate_id']);
    } finally {
      await db.delete();
    }
  });

  it('lists browser workspace instruction files in stable order with truncation', async () => {
    const db = testDb('workspace-instructions-list');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.importTextFiles({
        '.claude/AGENTS.md': 'Use dot claude AGENTS rules.\n',
        'AGENTS.md': 'Use project AGENTS rules.\n',
        'CLAUDE.md': 'Use project CLAUDE rules.\n',
        '.claude/CLAUDE.md': 'Use dot claude rules.\n',
        '.claude/rules/b.md': 'Rule B.\n',
        '.claude/rules/a.md': 'Rule A.\n',
        '.claude/rules/nested/c.md': 'Rule C.\n',
      });

      await expect(
        listBrowserWorkspaceInstructionFiles({
          workspace,
          cwd: workspace.cwd(),
        }),
      ).resolves.toEqual([
        expect.objectContaining({
          relativePath: '.claude/AGENTS.md',
          content: 'Use dot claude AGENTS rules.',
        }),
        expect.objectContaining({
          relativePath: 'AGENTS.md',
          content: 'Use project AGENTS rules.',
        }),
        expect.objectContaining({
          relativePath: 'CLAUDE.md',
          content: 'Use project CLAUDE rules.',
        }),
        expect.objectContaining({
          relativePath: '.claude/CLAUDE.md',
          content: 'Use dot claude rules.',
        }),
        expect.objectContaining({ relativePath: '.claude/rules/a.md', content: 'Rule A.' }),
        expect.objectContaining({ relativePath: '.claude/rules/b.md', content: 'Rule B.' }),
        expect.objectContaining({ relativePath: '.claude/rules/nested/c.md', content: 'Rule C.' }),
      ]);

      await workspace.writeTextAtomic('AGENTS.md', '', { createDirs: true });
      await workspace.writeTextAtomic('.claude/AGENTS.md', '0123456789abcdef', {
        createDirs: true,
      });
      await expect(
        listBrowserWorkspaceInstructionFiles({
          workspace,
          cwd: workspace.cwd(),
          options: { includeClaude: false, includeRules: false, maxFileChars: 8 },
        }),
      ).resolves.toEqual([
        expect.objectContaining({
          relativePath: '.claude/AGENTS.md',
          content: '01234567\n\n[Instruction file truncated due to maxFileChars=8.]',
          truncated: true,
        }),
      ]);
    } finally {
      await db.delete();
    }
  });

  it('injects browser workspace instructions into every model turn', async () => {
    const db = testDb('workspace-instructions-runtime');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.importTextFiles({
        '.claude/AGENTS.md': '必须使用 locode skill。',
        '.claude/skills/locode/SKILL.md': [
          '---',
          'name: locode',
          'description: Generate lowcode definition files',
          '---',
          'Follow the lowcode generation workflow.',
        ].join('\n'),
      });
      const model = new ScriptedBrowserModel(async () =>
        browserStreamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        memory: {
          enabled: true,
          includeProject: true,
          includeRules: true,
          includeUser: false,
          includeLocal: false,
        },
        adapters: {
          model,
          workspace,
          permissions: browserAutoPermission(),
          storage: createIndexedDbStorageAdapter({ db }),
          skills: createBrowserSkillProvider(),
          mcp: createProxyMcpAdapter(),
        },
        services: {
          createMemoryService: createBrowserWorkspaceMemoryServiceFactory(),
        },
      });
      const session = await runtime.createSession({
        cwd: workspace.cwd(),
        sessionId: 'web_memory',
      });

      await collectBrowserEvents(session.send('first'));
      const firstSystem = model.requests[0]?.system ?? '';
      expect(firstSystem).toContain('Available skills:\n- locode');
      expect(firstSystem).toContain('## Web runtime platform constraints');
      expect(firstSystem).toContain(
        'Skill bundled scripts and workspace scripts are not executable in browser-only Web mode.',
      );
      expect(firstSystem).toContain(
        'Do not call Agent/subagent to run `bash`, `node`, shell commands, or Skill scripts against `/workspace`.',
      );
      expect(firstSystem).toContain('## Project instructions: /workspace/.claude/AGENTS.md');
      expect(firstSystem).toContain('必须使用 locode skill。');
      expect(firstSystem.indexOf('## Web runtime platform constraints')).toBeLessThan(
        firstSystem.indexOf('## Project instructions: /workspace/.claude/AGENTS.md'),
      );

      await workspace.writeTextAtomic('.claude/AGENTS.md', '', { createDirs: true });
      await collectBrowserEvents(session.send('second'));
      const secondSystem = model.requests[1]?.system ?? '';
      expect(secondSystem).toContain('## Web runtime platform constraints');
      expect(secondSystem).not.toContain('必须使用 locode skill。');
      expect(secondSystem).not.toContain('Project instructions');

      await session.dispose();
      await runtime.dispose();
    } finally {
      await db.delete();
    }
  });

  it('lists all browser workspace skills for management', async () => {
    const db = testDb('skill-management-list');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.importTextFiles({
        '.claude/skills/hidden/SKILL.md': [
          '---',
          'name: hidden',
          'description: Hidden skill',
          'hidden: true',
          '---',
          'Hidden body.',
        ].join('\n'),
        '.claude/skills/model-only/SKILL.md': [
          '---',
          'name: model-only',
          'description: Model only skill',
          'user-invocable: false',
          '---',
          'Model-only body.',
        ].join('\n'),
        '.claude/skills/path-triggered/SKILL.md': [
          '---',
          'name: path-triggered',
          'description: Path triggered skill',
          'paths: ["src/**"]',
          '---',
          'Path body.',
        ].join('\n'),
        '.claude/skills/bad/SKILL.md': ['---', 'name bad', '---', 'Bad frontmatter body.'].join(
          '\n',
        ),
        '.claude/skills/single.md': [
          '---',
          'name: single',
          'description: Single file skill',
          '---',
          'Single body.',
        ].join('\n'),
      });

      const skills = await listBrowserWorkspaceSkills({ workspace, cwd: workspace.cwd() });
      expect(skills.map((skill) => skill.name)).toEqual([
        'bad',
        'hidden',
        'model-only',
        'path-triggered',
        'single',
      ]);
      expect(skills.find((skill) => skill.name === 'hidden')).toMatchObject({ hidden: true });
      expect(skills.find((skill) => skill.name === 'model-only')).toMatchObject({
        userInvocable: false,
      });
      expect(skills.find((skill) => skill.name === 'path-triggered')?.paths).toEqual(['src/**']);
      expect(skills.find((skill) => skill.name === 'bad')?.frontmatterErrors).toEqual([
        'Invalid frontmatter line 1: name bad',
      ]);
      expect(skills.find((skill) => skill.name === 'single')).toMatchObject({
        kind: 'file',
        deleteIsDirectory: false,
      });
    } finally {
      await db.delete();
    }
  });

  it('imports and deletes single Skill zip files', async () => {
    const db = testDb('skill-management-import');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      const rootResult = await importBrowserSkillZip({
        workspace,
        cwd: workspace.cwd(),
        file: zipBlob('root.zip', [
          {
            name: 'SKILL.md',
            content: '---\nname: root-skill\ndescription: Root skill\n---\nRoot body.\n',
          },
          { name: 'references/guide.md', content: '# Guide\n' },
        ]),
      });
      expect(rootResult.skill).toMatchObject({
        name: 'root-skill',
        kind: 'directory',
        deleteIsDirectory: true,
      });
      await expect(
        workspace.readTextWithMetadata('.claude/skills/root-skill/references/guide.md'),
      ).resolves.toMatchObject({ exists: true, content: '# Guide\n' });

      const nestedResult = await importBrowserSkillZip({
        workspace,
        cwd: workspace.cwd(),
        file: zipBlob('nested.zip', [
          {
            name: 'packed/SKILL.md',
            content: '---\nname: nested-skill\ndescription: Nested skill\n---\nNested body.\n',
          },
          { name: 'packed/scripts/run.ts', content: 'export const ok = true\n' },
        ]),
      });
      expect(nestedResult.skill.name).toBe('nested-skill');
      await expect(
        workspace.readTextWithMetadata('.claude/skills/nested-skill/scripts/run.ts'),
      ).resolves.toMatchObject({ exists: true });

      await workspace.deleteFile!(nestedResult.skill.deletePath, {
        recursive: nestedResult.skill.deleteIsDirectory,
      });
      await expect(
        listBrowserWorkspaceSkills({ workspace, cwd: workspace.cwd() }),
      ).resolves.not.toEqual(
        expect.arrayContaining([expect.objectContaining({ name: 'nested-skill' })]),
      );
    } finally {
      await db.delete();
    }
  });

  it('imports multiple Skill zip files with per-file results', async () => {
    const db = testDb('skill-management-batch-import');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await importBrowserSkillZip({
        workspace,
        cwd: workspace.cwd(),
        file: zipBlob('duplicate.zip', [
          {
            name: 'SKILL.md',
            content: '---\nname: duplicate\ndescription: Original\n---\nOriginal.\n',
          },
        ]),
      });

      const confirmRequests: string[] = [];
      const summary = await importSkillZipFiles({
        workspace,
        cwd: workspace.cwd(),
        files: [
          zipBlob('alpha.zip', [
            { name: 'SKILL.md', content: '---\nname: alpha\ndescription: Alpha\n---\nAlpha.\n' },
          ]),
          zipBlob('duplicate.zip', [
            {
              name: 'SKILL.md',
              content: '---\nname: duplicate\ndescription: Changed\n---\nChanged.\n',
            },
          ]),
          zipBlob('missing.zip', [{ name: 'README.md', content: '# Missing\n' }]),
        ],
        confirmOverwrite({ fileName }) {
          confirmRequests.push(fileName);
          return false;
        },
      });

      expect(summary.imported.map((item) => item.result.skill.name)).toEqual(['alpha']);
      expect(summary.skipped.map((item) => item.fileName)).toEqual(['duplicate.zip']);
      expect(summary.failed).toEqual([
        expect.objectContaining({
          fileName: 'missing.zip',
          message: expect.stringMatching(/missing SKILL\.md/),
        }),
      ]);
      expect(confirmRequests).toEqual(['duplicate.zip']);
      await expect(
        workspace.readTextWithMetadata('.claude/skills/duplicate/SKILL.md'),
      ).resolves.toMatchObject({
        content: '---\nname: duplicate\ndescription: Original\n---\nOriginal.\n',
      });

      const overwriteSummary = await importSkillZipFiles({
        workspace,
        cwd: workspace.cwd(),
        files: [
          zipBlob('duplicate.zip', [
            {
              name: 'SKILL.md',
              content: '---\nname: duplicate\ndescription: Changed\n---\nChanged.\n',
            },
          ]),
        ],
        confirmOverwrite: () => true,
      });
      expect(overwriteSummary.imported).toHaveLength(1);
      expect(overwriteSummary.imported[0]?.result.overwritten).toBe(true);
      await expect(
        workspace.readTextWithMetadata('.claude/skills/duplicate/SKILL.md'),
      ).resolves.toMatchObject({
        content: '---\nname: duplicate\ndescription: Changed\n---\nChanged.\n',
      });
    } finally {
      await db.delete();
    }
  });

  it('rejects invalid Skill zip imports with clear errors', async () => {
    const db = testDb('skill-management-invalid-import');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await expect(
        importBrowserSkillZip({
          workspace,
          cwd: workspace.cwd(),
          file: zipBlob('missing.zip', [{ name: 'README.md', content: '# Missing\n' }]),
        }),
      ).rejects.toThrow(/missing SKILL\.md/);
      await expect(
        importBrowserSkillZip({
          workspace,
          cwd: workspace.cwd(),
          file: zipBlob('multi.zip', [
            { name: 'a/SKILL.md', content: '---\nname: a\n---\n' },
            { name: 'b/SKILL.md', content: '---\nname: b\n---\n' },
          ]),
        }),
      ).rejects.toThrow(/exactly one Skill/);
      await expect(
        importBrowserSkillZip({
          workspace,
          cwd: workspace.cwd(),
          file: zipBlob('unsafe.zip', [
            { name: '../SKILL.md', content: '---\nname: unsafe\n---\n' },
          ]),
        }),
      ).rejects.toThrow(/Unsafe Skill zip path/);
      await expect(
        importBrowserSkillZip({
          workspace,
          cwd: workspace.cwd(),
          file: zipBlob('binary.zip', [
            { name: 'SKILL.md', content: '---\nname: binary\n---\n' },
            { name: 'assets/logo.png', content: 'not a png' },
          ]),
        }),
      ).rejects.toThrow(/Unsupported Skill zip file type/);

      await importBrowserSkillZip({
        workspace,
        cwd: workspace.cwd(),
        file: zipBlob('duplicate.zip', [
          { name: 'SKILL.md', content: '---\nname: duplicate\n---\n' },
        ]),
      });
      await expect(
        importBrowserSkillZip({
          workspace,
          cwd: workspace.cwd(),
          file: zipBlob('duplicate.zip', [
            { name: 'SKILL.md', content: '---\nname: duplicate\n---\nChanged.\n' },
          ]),
        }),
      ).rejects.toThrow(/Skill already exists/);
      await expect(
        importBrowserSkillZip({
          workspace,
          cwd: workspace.cwd(),
          file: zipBlob('duplicate.zip', [
            { name: 'SKILL.md', content: '---\nname: duplicate\n---\nChanged.\n' },
          ]),
          overwrite: true,
        }),
      ).resolves.toMatchObject({ overwritten: true });
      await expect(
        workspace.readTextWithMetadata('.claude/skills/duplicate/SKILL.md'),
      ).resolves.toMatchObject({ content: '---\nname: duplicate\n---\nChanged.\n' });
    } finally {
      await db.delete();
    }
  });

  it('refreshes current session skills on demand', async () => {
    const db = testDb('skill-session-refresh');
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db });
      await workspace.importTextFiles({
        '.claude/skills/old/SKILL.md': '---\nname: old\ndescription: Old skill\n---\nOld body.\n',
      });
      const model: ModelAdapter = {
        async *stream() {
          yield* browserStreamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'ok' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        },
      };
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace,
          permissions: browserAutoPermission(),
          storage: createIndexedDbStorageAdapter({ db }),
          skills: createBrowserSkillProvider(),
          mcp: createProxyMcpAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId: 'refresh' });
      const before = await collectBrowserEvents(session.send('before'));
      expect(before[0]).toMatchObject({
        type: 'session_init',
        skills: [expect.objectContaining({ name: 'old' })],
      });

      await workspace.writeTextAtomic(
        '.claude/skills/new/SKILL.md',
        ['---', 'name: new', 'description: New skill', '---', 'New body.'].join('\n'),
        { createDirs: true },
      );
      await session.refreshSkills();
      const after = await collectBrowserEvents(session.send('after'));
      expect(after[0]).toMatchObject({
        type: 'session_init',
        skills: expect.arrayContaining([
          expect.objectContaining({ name: 'old' }),
          expect.objectContaining({ name: 'new' }),
        ]),
      });
      await session.dispose();
      await runtime.dispose();
    } finally {
      await db.delete();
    }
  });
});

function testDb(name: string): ClaudeWebDatabase {
  return new ClaudeWebDatabase(
    `claude-web-test-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
}

function createMinimalDocxBytes(text: string): Uint8Array {
  return createZipBytes([
    {
      name: '[Content_Types].xml',
      content: [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
        '</Types>',
      ].join(''),
    },
    {
      name: '_rels/.rels',
      content: [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>',
        '</Relationships>',
      ].join(''),
    },
    {
      name: 'word/document.xml',
      content: [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        '<w:body><w:p><w:r><w:t>',
        escapeXml(text),
        '</w:t></w:r></w:p></w:body>',
        '</w:document>',
      ].join(''),
    },
  ]);
}

function zipBlob(
  name: string,
  files: Array<{ name: string; content: string }>,
): Blob & { name: string } {
  return Object.assign(
    new Blob([new Uint8Array(createZipBytes(files))], { type: 'application/zip' }),
    { name },
  );
}

function createZipBytes(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localFiles: Uint8Array[] = [];
  const centralFiles: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const crc = crc32(data);
    const local = concatBytes([
      uint32(0x04034b50),
      uint16(20),
      uint16(0),
      uint16(0),
      uint16(0),
      uint16(0),
      uint32(crc),
      uint32(data.length),
      uint32(data.length),
      uint16(name.length),
      uint16(0),
      name,
      data,
    ]);
    localFiles.push(local);
    centralFiles.push(
      concatBytes([
        uint32(0x02014b50),
        uint16(20),
        uint16(20),
        uint16(0),
        uint16(0),
        uint16(0),
        uint16(0),
        uint32(crc),
        uint32(data.length),
        uint32(data.length),
        uint16(name.length),
        uint16(0),
        uint16(0),
        uint16(0),
        uint16(0),
        uint32(0),
        uint32(offset),
        name,
      ]),
    );
    offset += local.length;
  }

  const centralDirectory = concatBytes(centralFiles);
  const end = concatBytes([
    uint32(0x06054b50),
    uint16(0),
    uint16(0),
    uint16(files.length),
    uint16(files.length),
    uint32(centralDirectory.length),
    uint32(offset),
    uint16(0),
  ]);
  return concatBytes([...localFiles, centralDirectory, end]);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function uint16(value: number): Uint8Array {
  const out = new Uint8Array(2);
  new DataView(out.buffer).setUint16(0, value, true);
  return out;
}

function uint32(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return out;
}

const CRC32_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) {
    value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value = CRC32_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
