import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  createClaudeCodeAgentRuntime,
  type ModelAdapter,
} from '../packages/core/src/browser.js'
import {
  ClaudeWebDatabase,
  createBrowserAgentProvider,
  createBrowserLspAdapter,
  createBrowserSkillProvider,
  createIndexedDbAttachmentServiceFactory,
  createIndexedDbStorageAdapter,
  createIndexedDbWorkspaceAdapter,
  createProxyMcpAdapter,
  createProxyWebFetchServiceFactory,
} from '../packages/web/src/index.js'
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
} from './browserHarness.js'

describe('web indexeddb adapters', () => {
  it('stores, lists, searches, and protects workspace text files', async () => {
    const db = testDb('workspace')
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db })
      await workspace.writeTextAtomic('src/a.ts', 'alpha\nbeta\n', { createDirs: true })
      await workspace.writeTextAtomic('src/nested/b.ts', 'gamma\nalpha\n', { createDirs: true })

      await expect(workspace.readTextRange('src/a.ts', { offsetLine: 2, limitLines: 1 }))
        .resolves.toMatchObject({ content: 'beta', startLine: 2, numLines: 1 })
      await expect(workspace.listDir('/workspace/src'))
        .resolves.toEqual(expect.arrayContaining([
          expect.objectContaining({ name: 'a.ts', isFile: true }),
          expect.objectContaining({ name: 'nested', isDirectory: true }),
        ]))
      await expect(workspace.glob('**/*.ts', { cwd: workspace.cwd() }))
        .resolves.toEqual(['src/a.ts', 'src/nested/b.ts'])
      await expect(workspace.grep('alpha', { cwd: workspace.cwd() }))
        .resolves.toEqual(expect.arrayContaining([
          expect.objectContaining({ path: 'src/a.ts', line: 1 }),
          expect.objectContaining({ path: 'src/nested/b.ts', line: 2 }),
        ]))
      expect(workspace.deleteFile).toBeDefined()
      await expect(workspace.deleteFile!('src/nested')).rejects.toThrow(/recursive/)
      await workspace.deleteFile!('src/nested', { recursive: true })
      await expect(workspace.glob('**/*.ts', { cwd: workspace.cwd() }))
        .resolves.toEqual(['src/a.ts'])
      await expect(workspace.readTextWithMetadata('src/nested/b.ts'))
        .resolves.toMatchObject({ exists: false })

      const before = await workspace.readTextWithMetadata('src/a.ts')
      await workspace.writeTextAtomic('src/a.ts', 'changed\n', {
        expectedVersion: before.version,
      })
      await expect(workspace.writeTextAtomic('src/a.ts', 'stale\n', {
        expectedVersion: before.version,
      })).rejects.toThrow(/changed/)

      await workspace.clear()
      await expect(workspace.listFiles()).resolves.toEqual([])
      await expect(workspace.listDir(workspace.cwd())).resolves.toEqual([])
    } finally {
      await db.delete()
    }
  })

  it('stores resumable transcripts and session summaries', async () => {
    const db = testDb('storage')
    try {
      const storage = createIndexedDbStorageAdapter({ db })
      await storage.writeTranscript('s1', [{
        id: 'u1',
        role: 'user',
        content: 'hello from browser',
      }], {
        cwd: '/workspace',
        model: 'model-a',
        provider: 'provider-a',
      })
      await storage.appendTranscript('s1', [{
        id: 'a1',
        role: 'assistant',
        content: 'hi',
      }])

      await expect(storage.readTranscript('s1')).resolves.toHaveLength(2)
      await expect(storage.listSessions({ cwd: '/workspace' })).resolves.toEqual([
        expect.objectContaining({
          sessionId: 's1',
          messageCount: 2,
          firstPrompt: 'hello from browser',
          model: 'model-a',
        }),
      ])
      await expect(storage.getLatestSession({ cwd: '/workspace' }))
        .resolves.toMatchObject({ sessionId: 's1' })
    } finally {
      await db.delete()
    }
  })

  it('prepares, lists, reads, and searches browser attachments', async () => {
    const db = testDb('attachments')
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db })
      const service = await createIndexedDbAttachmentServiceFactory({ db })({
        sessionId: 's1',
        cwd: workspace.cwd(),
        currentDirectory: workspace.cwd(),
        workspace,
      })

      const prepared = await service.prepare('inspect this', [{
        type: 'file',
        name: 'note.txt',
        mimeType: 'text/plain',
        data: new TextEncoder().encode('attached alpha\nattached beta'),
      }])
      const duplicate = await service.prepare('inspect this again', [{
        type: 'file',
        name: 'note.txt',
        mimeType: 'text/plain',
        data: new TextEncoder().encode('attached alpha\nattached beta'),
      }])

      expect(prepared.text).toContain('<attachments>')
      expect(prepared.records).toHaveLength(1)
      expect(duplicate.records[0].id).toBe(prepared.records[0].id)
      await expect(service.list()).resolves.toHaveLength(1)
      await expect(service.readText(prepared.records[0].id, { offsetLine: 2, limitLines: 1 }))
        .resolves.toMatchObject({ content: 'attached beta', startLine: 2 })
      await expect(service.search('alpha')).resolves.toEqual([
        expect.objectContaining({ index: expect.any(Number) }),
      ])
    } finally {
      await db.delete()
    }
  })

  it('extracts docx text through the browser attachment service', async () => {
    const db = testDb('docx-attachments')
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db })
      const service = await createIndexedDbAttachmentServiceFactory({ db })({
        sessionId: 's1',
        cwd: workspace.cwd(),
        currentDirectory: workspace.cwd(),
        workspace,
      })
      const docxBytes = createMinimalDocxBytes('Browser docx extraction works')

      const prepared = await service.prepare('read this document', [{
        type: 'document',
        name: 'requirements.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        data: docxBytes,
      }])

      expect(prepared.text).toContain('Browser docx extraction works')
      expect(prepared.records).toHaveLength(1)
      expect(prepared.records[0]).toMatchObject({
        name: 'requirements.docx',
        textExtracted: true,
        textChars: expect.any(Number),
      })
      await expect(service.readText(prepared.records[0].id))
        .resolves.toMatchObject({
          content: expect.stringContaining('Browser docx extraction works'),
          startLine: 1,
        })

      const now = new Date().toISOString()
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
        extractionError: 'Text extraction is not available for this file type in the browser adapter.',
        sessions: ['s1'],
        summary: 'No extracted text.',
        bytes: new Blob([docxBytes], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      })
      const preparedHistory = await service.prepare('read previous upload', [{
        type: 'document',
        name: 'old-requirements.docx',
        uri: 'idb://attachments/att_old_docx/text',
      }])
      expect(preparedHistory.text).toContain('Browser docx extraction works')

      await expect(service.list())
        .resolves.toEqual(expect.arrayContaining([
          expect.objectContaining({
            id: 'att_old_docx',
            textExtracted: true,
            textChars: expect.any(Number),
          }),
        ]))
      await expect(service.readText('att_old_docx'))
        .resolves.toMatchObject({
          content: expect.stringContaining('Browser docx extraction works'),
          startLine: 1,
        })
      await expect(db.attachments.get('att_old_docx'))
        .resolves.toMatchObject({
          textExtracted: true,
          textChars: expect.any(Number),
          textPath: 'idb://attachments/att_old_docx/text',
        })
    } finally {
      await db.delete()
    }
  })

  it('registers the browser tool surface through public runtime APIs', async () => {
    const db = testDb('runtime')
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db })
      await workspace.importTextFiles({
        '.claude/skills/example/SKILL.md': '---\nname: example\n---\nSkill body.\n',
      })
      const model: ModelAdapter = {
        async *stream() {
          yield* browserStreamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'ready' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        },
      }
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
      })
      const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId: 'web_tools' })
      const events = await collectBrowserEvents(session.send('hello'))
      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining([
          'Read',
          'Edit',
          'Write',
          'Glob',
          'Grep',
          'TodoWrite',
          'Agent',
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
      })
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'ready', isError: false })
      await session.dispose()
      await runtime.dispose()
    } finally {
      await db.delete()
    }
  })

  it('loads browser workspace skills with standard frontmatter', async () => {
    const db = testDb('skills')
    try {
      const workspace = createIndexedDbWorkspaceAdapter({ db })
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
      })
      const provider = createBrowserSkillProvider()
      const skills = await provider.listSkills({ cwd: workspace.cwd(), workspace })
      expect(skills).toEqual([
        expect.objectContaining({
          name: 'std',
          description: 'Browser standard skill',
          allowedTools: ['Read'],
          argumentHint: '<file>',
          whenToUse: 'When browser skill parsing is needed',
          userInvocable: false,
        }),
      ])
      const loaded = await provider.loadSkill('std', {
        cwd: workspace.cwd(),
        workspace,
        args: 'src/a.ts',
        sessionId: 'web_session',
      })
      expect(loaded?.content).toContain('Inspect src/a.ts with src/a.ts in web_session.')
    } finally {
      await db.delete()
    }
  })
})

function testDb(name: string): ClaudeWebDatabase {
  return new ClaudeWebDatabase(`claude-web-test-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`)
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
  ])
}

function createZipBytes(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder()
  const localFiles: Uint8Array[] = []
  const centralFiles: Uint8Array[] = []
  let offset = 0

  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = encoder.encode(file.content)
    const crc = crc32(data)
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
    ])
    localFiles.push(local)
    centralFiles.push(concatBytes([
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
    ]))
    offset += local.length
  }

  const centralDirectory = concatBytes(centralFiles)
  const end = concatBytes([
    uint32(0x06054b50),
    uint16(0),
    uint16(0),
    uint16(files.length),
    uint16(files.length),
    uint32(centralDirectory.length),
    uint32(offset),
    uint16(0),
  ])
  return concatBytes([...localFiles, centralDirectory, end])
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function uint16(value: number): Uint8Array {
  const out = new Uint8Array(2)
  new DataView(out.buffer).setUint16(0, value, true)
  return out
}

function uint32(value: number): Uint8Array {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, value, true)
  return out
}

const CRC32_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) {
    value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  }
  return value >>> 0
})

function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff
  for (const byte of bytes) {
    value = CRC32_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8)
  }
  return (value ^ 0xffffffff) >>> 0
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
