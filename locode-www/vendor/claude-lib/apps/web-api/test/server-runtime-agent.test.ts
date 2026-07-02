import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveLocodeKnowledgeFileDocuments } from '../src/server.ts';

test('server resolves Locode uploaded file ids into runtime knowledge documents', async () => {
  const calls: string[] = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    assert.equal(
      init?.headers instanceof Headers ? init.headers.get('authorization') : undefined,
      'Bearer t',
    );

    if (url === 'https://locode.example/api/file/info/file/file-1') {
      return new Response(
        JSON.stringify({
          data: {
            fileId: 'file-1',
            fileName: '油料制度.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    }
    if (url === 'https://locode.example/api/file/download/file/file-1') {
      return new Response(Buffer.from('doc bytes'), {
        headers: { 'content-type': 'application/octet-stream' },
      });
    }
    return new Response('missing', { status: 404 });
  };

  const documents = await resolveLocodeKnowledgeFileDocuments(
    {
      applicationId: 'demo-app',
      knowledgeBaseId: 'kb-demo',
      fileIds: ['file-1'],
      requestHeaders: new Headers({ authorization: 'Bearer t' }),
    },
    {
      fetcher: fetcher as typeof fetch,
      locodeApiBaseUrl: 'https://locode.example/api',
      extractAttachmentText: async (bytes, name, mimeType) => {
        assert.equal(bytes.toString(), 'doc bytes');
        assert.equal(name, '油料制度.docx');
        assert.equal(
          mimeType,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
        return { text: '出库操作遵循先进先出原则。', extracted: true };
      },
    },
  );

  assert.deepEqual(calls, [
    'https://locode.example/api/file/info/file/file-1',
    'https://locode.example/api/file/download/file/file-1',
  ]);
  assert.deepEqual(documents, [
    {
      id: 'file-1',
      title: '油料制度.docx',
      content: '出库操作遵循先进先出原则。',
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  ]);
});
