import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RuntimeAttachmentService } from '../packages/core/src/runtime/services.js';
import { extractAttachmentText } from '../packages/node/src/runtime/attachmentExtractors.js';
import { createIndexedDbAttachmentServiceFactory } from '../packages/web/src/attachments.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createIndexedDbWorkspaceAdapter } from '../packages/web/src/workspace.js';

const endpoint = '/api/agent/attachments/extract-text';
const databases: ClaudeWebDatabase[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(databases.splice(0).map((database) => database.delete()));
});

describe('Locode research browser attachments', () => {
  it('keeps DOC extraction on the configured server and forwards the uploaded bytes', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        jsonResponse({ text: 'Reviewed DOC requirement\r\nSecond line', extracted: true }),
      );
    const service = await attachmentService(endpoint);

    const result = await prepareDocument(service, 'requirements.doc', bytes);
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(String(url)).pathname).toBe(endpoint);
    expect(new URL(String(url)).searchParams.get('mimeType')).toBe('application/msword');
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
    });
    expect(new Uint8Array(init!.body as ArrayBuffer)).toEqual(bytes);
    expect(result.records[0].textExtracted).toBe(true);
    await expect(
      service.readText(result.records[0].id, { offsetLine: 2, limitLines: 1 }),
    ).resolves.toMatchObject({ content: 'Second line', totalLines: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('extracts an actual PDF through the existing server extractor and makes it readable', async () => {
    const bytes = pdfBytes('Reviewed PDF requirement');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const parsed = new URL(String(url));
      expect(parsed.pathname).toBe(endpoint);
      expect(parsed.searchParams.get('name')).toBe('requirements.pdf');
      expect(parsed.searchParams.get('mimeType')).toBe('application/pdf');
      return jsonResponse(
        await extractAttachmentText(
          Buffer.from(init!.body as ArrayBuffer),
          parsed.searchParams.get('name')!,
          parsed.searchParams.get('mimeType')!,
        ),
      );
    });
    const service = await attachmentService(endpoint);

    const result = await prepareDocument(service, 'requirements.pdf', bytes);
    expect(result.records[0]).toMatchObject({ textExtracted: true, extractionError: undefined });
    expect(result.text).toContain('Reviewed PDF requirement');
    await expect(service.readText(result.records[0].id)).resolves.toMatchObject({
      content: expect.stringContaining('Reviewed PDF requirement'),
    });
    await expect(service.search('PDF requirement')).resolves.toEqual([
      expect.objectContaining({ record: expect.objectContaining({ id: result.records[0].id }) }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('routes PDF MIME types to the server even when the file extension is missing', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ text: 'PDF identified by MIME', extracted: true }));
    const service = await attachmentService(endpoint);

    const result = await service.prepare('Read material', [
      {
        type: 'document',
        name: 'requirements',
        mimeType: 'application/pdf',
        data: new Uint8Array([1]),
      },
    ]);
    expect(result.records[0].textExtracted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports empty PDF extraction even when the upstream claims extraction succeeded', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ text: ' \r\n\t', extracted: true }),
    );
    const service = await attachmentService(endpoint);

    const result = await prepareDocument(service, 'empty.pdf');
    expect(result.records[0]).toMatchObject({
      textExtracted: false,
      extractionError: 'No text content found in server-extracted attachment.',
    });
    expect(result.records[0].textPath).toBeUndefined();
    expect(result.text).toContain('No text content found');
    await expect(service.readText(result.records[0].id)).resolves.toMatchObject({ content: '' });
    await expect(service.search('requirement')).resolves.toEqual([]);
  });

  it.each([undefined, false, ''])(
    'reports PDF unsupported with extractor %s',
    async (configured) => {
      const fetchMock = vi
        .spyOn(globalThis, 'fetch')
        .mockRejectedValue(new Error('No server extractor'));
      const service = await attachmentService(configured);

      const result = await prepareDocument(service, 'requirements.pdf');
      expect(result.records[0]).toMatchObject({
        textExtracted: false,
        extractionError:
          'Text extraction for .pdf attachments requires the web-api extraction endpoint.',
      });
      expect(result.text).toContain('requires the web-api extraction endpoint');
      await expect(service.readText(result.records[0].id)).resolves.toMatchObject({ content: '' });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('retains the existing extractor failure for a corrupt PDF', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) =>
      jsonResponse(
        await extractAttachmentText(
          Buffer.from(init!.body as ArrayBuffer),
          'broken.pdf',
          'application/pdf',
        ),
      ),
    );
    const service = await attachmentService(endpoint);

    const result = await prepareDocument(
      service,
      'broken.pdf',
      new TextEncoder().encode('corrupt PDF'),
    );
    expect(result.records[0].textExtracted).toBe(false);
    expect(result.records[0].extractionError).toMatch(/PDF|Invalid|parse/i);
    expect(result.text).toContain(result.records[0].extractionError!);
    await expect(service.readText(result.records[0].id)).resolves.toMatchObject({ content: '' });
  });

  it('keeps upstream HTTP failures visible for PDF attachments', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ error: 'extractor unavailable' }, 503),
    );
    const service = await attachmentService(endpoint);

    const result = await prepareDocument(service, 'requirements.pdf');
    expect(result.records[0]).toMatchObject({
      textExtracted: false,
      extractionError: 'Server text extraction failed (503): extractor unavailable',
    });
    expect(result.text).toContain('extractor unavailable');
  });

  it('reads retained PDF bytes when a server extractor is explicitly configured later', async () => {
    const db = createDatabase();
    const withoutExtractor = await attachmentService(false, db);
    const uploaded = await prepareDocument(withoutExtractor, 'requirements.pdf');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ text: 'Retained PDF material', extracted: true }));
    const withExtractor = await attachmentService(endpoint, db);

    await expect(withExtractor.readText(uploaded.records[0].id)).resolves.toMatchObject({
      content: 'Retained PDF material',
      record: expect.objectContaining({ textExtracted: true }),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

function createDatabase(): ClaudeWebDatabase {
  const db = new ClaudeWebDatabase(`research-attachments-${crypto.randomUUID()}`);
  databases.push(db);
  return db;
}

async function attachmentService(
  serverExtractionEndpoint: string | false | undefined,
  db = createDatabase(),
): Promise<RuntimeAttachmentService> {
  const workspace = createIndexedDbWorkspaceAdapter({ db });
  return createIndexedDbAttachmentServiceFactory({ db, serverExtractionEndpoint })({
    sessionId: 'research-session',
    cwd: workspace.cwd(),
    currentDirectory: workspace.cwd(),
    workspace,
  });
}

function prepareDocument(
  service: RuntimeAttachmentService,
  name: string,
  data = new Uint8Array([1, 2, 3]),
) {
  return service.prepare('Read material', [{ type: 'document', name, data }]);
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function pdfBytes(text: string): Uint8Array {
  const content = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
