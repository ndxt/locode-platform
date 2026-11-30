import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeGatewayRuntimeService } from '../src/gatewayRuntimeService.js';
import { GATEWAY_BINARY_MAX_BYTES } from '../src/gatewayBinaryResponse.js';
import { createLocodeMcpServer } from '../src/server.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LOCODE_GATEWAY_RUN_TOOL_NAME } from '../src/toolDefinitions.js';
import type { LocodeGatewayRunInput, LocodeGatewayRunResult } from '../src/types.js';

const bytes = new Uint8Array([0x50, 0x4b, 0, 0xff, 0xc3, 0x28]);
const binaryHeaders = { 'content-type': 'application/octet-stream' };
function runtime(response: () => Response, timeoutMs = 120_000) {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const logs: unknown[] = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://binary-response.invalid',
    auth: { kind: 'bearer', token: 'fixture-credential' },
    requestTimeoutMs: timeoutMs,
    fetchImpl: async (url, init) => {
      requests.push({ url: String(url), init });
      return response();
    },
  });
  (client as unknown as { logger: { log: (event: string, value: unknown) => void } }).logger.log = (
    event,
    value,
  ) => logs.push({ event, value });
  return { client, service: new LocodeGatewayRuntimeService(client, 'app'), requests, logs };
}
function assertBytes(result: LocodeGatewayRunResult, expected: Uint8Array) {
  assert.equal(result.error, undefined);
  assert.equal(result.data, undefined);
  assert.equal(result.file?.encoding, 'base64');
  assert.deepEqual(Buffer.from(result.file!.base64, 'base64'), Buffer.from(expected));
  assert.equal(result.file!.byteLength, expected.byteLength);
  assert.equal(result.file!.sha256, createHash('sha256').update(expected).digest('hex'));
}

test('a real XLSX round-trips once with its filename, MIME, byte length, hash and workbook', async () => {
  // Reuse the repository's existing workbook library, without adding a runtime MCP dependency.
  const ExcelJS = createRequire(
    new URL('../../../../../packages/engine/package.json', import.meta.url),
  )('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Export').addRow(['Code', 'Label']);
  const original = new Uint8Array(await workbook.xlsx.writeBuffer());
  const f = runtime(
    () =>
      new Response(original, {
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': "attachment; filename*=UTF-8''..%2F%E6%8A%A5%E8%A1%A8.xlsx",
        },
      }),
  );
  const result = await f.service.run({ fileId: 'export', mode: 'published', method: 'GET' });
  assertBytes(result, original);
  assert.equal(result.file!.fileName, '报表.xlsx');
  assert.equal(
    result.file!.mimeType,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  const readback = new ExcelJS.Workbook();
  await readback.xlsx.load(Buffer.from(result.file!.base64, 'base64'));
  assert.equal(readback.getWorksheet('Export').getCell('B1').value, 'Label');
  assert.equal(f.requests.length, 1);
  assert.match(f.requests[0]!.url, /\/dde\/run\/export$/);
  const headers = new Headers(f.requests[0]!.init?.headers);
  assert.equal(headers.get('X-Locode-Application-Id'), 'app');
  assert.equal(headers.get('X-Locode-Reference-Kind'), 'resource');
  assert.equal(headers.get('Authorization'), 'Bearer fixture-credential');
  assert.equal(JSON.stringify(f.logs).includes('base64'), false);
  assert.equal(JSON.stringify(f.logs).includes(result.file!.base64), false);
});

test('invalid UTF-8 stays bytes and missing or unsafe filenames have safe basenames', async () => {
  for (const [disposition, fileName] of [
    [undefined, 'download.bin'],
    ['attachment; filename="..\\folder\\report?.bin"', 'report_.bin'],
    ["attachment; filename*=UTF-8''bad%00.xlsx", 'bad_.xlsx'],
    ['attachment; filename="CON.txt"', 'download.bin'],
    ["attachment; filename*=UTF-8''%ZZ; filename=valid.bin", 'valid.bin'],
  ] as const) {
    const f = runtime(
      () =>
        new Response(bytes, {
          headers: {
            ...binaryHeaders,
            ...(disposition ? { 'content-disposition': disposition } : {}),
          },
        }),
    );
    const result = await f.service.run({ fileId: 'export', method: 'GET' });
    assertBytes(result, bytes);
    assert.equal(result.file!.fileName, fileName);
    assert.equal(f.requests.length, 1);
    assert.match(f.requests[0]!.url, /\/dde\/runDraft\/export$/);
  }
});

test('JSON errors under export headers retain the existing HTTP/business/protocol diagnostics', async () => {
  for (const [status, code, failureKind] of [
    [200, 701, 'business'],
    [403, 701, 'http'],
    [200, 'invalid', 'protocol'],
    [200, 200, 'business'],
  ] as const) {
    const payload = { code, message: 'Denied', data: { originMessage: 'Original diagnostic' } };
    const f = runtime(
      () =>
        new Response(JSON.stringify(payload), {
          status,
          headers: { ...binaryHeaders, 'content-disposition': 'attachment; filename=export.xlsx' },
        }),
    );
    const result = await f.service.run({ fileId: 'export', method: 'GET' });
    assert.equal(result.status, status);
    assert.equal(result.failureKind, failureKind);
    assert.equal(result.error, 'Original diagnostic');
    assert.equal(result.file, undefined);
    assert.deepEqual(result.data, payload);
    assert.equal(f.requests.length, 1);
  }
  const jsonFile = new TextEncoder().encode('{"rows":[{"code":"A"}]}');
  const attachment = runtime(
    () =>
      new Response(jsonFile, {
        headers: {
          'content-type': 'application/json',
          'content-disposition': 'attachment; filename=data.json',
        },
      }),
  );
  assertBytes(await attachment.service.run({ fileId: 'export', method: 'GET' }), jsonFile);
  const binaryError = runtime(() => new Response(bytes, { status: 500, headers: binaryHeaders }));
  const error = await binaryError.service.run({ fileId: 'export', method: 'GET' });
  assert.equal(error.status, 500);
  assert.equal(error.failureKind, 'http');
  assert.equal(error.file, undefined);
  assert.equal(error.data, undefined);
});

test('untyped JSON, ordinary text and empty responses keep their original data contract', async () => {
  for (const [text, status, expected] of [
    ['{"code":0,"data":{"id":1}}', 200, { code: 0, data: { id: 1 } }],
    ['ordinary text', 200, 'ordinary text'],
    ['', 200, undefined],
    [null, 204, undefined],
  ] as const) {
    const f = runtime(() => {
      const response = new Response(text, { status });
      response.headers.delete('content-type');
      return response;
    });
    const result = await f.service.run({ fileId: 'api', method: 'GET' });
    assert.deepEqual(result.data, expected);
    assert.equal(result.file, undefined);
    assert.equal(result.error, undefined);
    assert.equal(f.requests.length, 1);
  }
});

test('declared and actual streamed byte limits fail without a truncated file or replay', async () => {
  for (const declared of [true, false]) {
    let cancelled = 0;
    const f = runtime(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new Uint8Array(declared ? 1 : GATEWAY_BINARY_MAX_BYTES));
              controller.enqueue(new Uint8Array([1]));
            },
            cancel() {
              cancelled++;
            },
          }),
          {
            headers: {
              ...binaryHeaders,
              ...(declared ? { 'content-length': String(GATEWAY_BINARY_MAX_BYTES + 1) } : {}),
            },
          },
        ),
    );
    const result = await f.service.run({ fileId: 'export', method: 'POST' });
    assert.equal(result.status, 200);
    assert.equal(result.executionAttempted, true);
    assert.equal(result.failureKind, 'protocol');
    assert.match(String(result.error), /do not retry/);
    assert.equal(result.file, undefined);
    assert.deepEqual(result.data, {
      code: 'GATEWAY_RESPONSE_TOO_LARGE',
      maxBytes: GATEWAY_BINARY_MAX_BYTES,
      receivedBytesAtLeast: declared ? 0 : GATEWAY_BINARY_MAX_BYTES + 1,
      ...(declared ? { declaredByteLength: GATEWAY_BINARY_MAX_BYTES + 1 } : {}),
    });
    assert.equal(cancelled, 1);
    assert.equal(f.requests.length, 1);
  }
  const exact = new Uint8Array(GATEWAY_BINARY_MAX_BYTES);
  assertBytes(
    await runtime(() => new Response(exact, { headers: binaryHeaders })).service.run({
      fileId: 'export',
      method: 'GET',
    }),
    exact,
  );
});

test('body cancellation and timeout cancel the binary reader and never re-execute', async () => {
  for (const stop of ['cancel', 'timeout']) {
    let cancelled = 0;
    const f = runtime(
      () =>
        new Response(
          new ReadableStream({
            cancel() {
              cancelled++;
            },
          }),
          { headers: binaryHeaders },
        ),
      stop === 'timeout' ? 20 : 500,
    );
    const owner = new AbortController();
    const pending = new LocodeGatewayRuntimeService(f.client.withRequestSignal(owner.signal)).run({
      fileId: 'export',
      method: 'GET',
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (stop === 'cancel') owner.abort(new DOMException('Stopped', 'AbortError'));
    const result = await pending;
    assert.equal(result.executionAttempted, true);
    assert.equal(result.failureKind, 'transport');
    assert.equal(result.file, undefined);
    assert.equal(cancelled, 1);
    assert.equal(f.requests.length, 1);
  }
});

test('stdio and embedded transports deliver bytes once while ordinary tool text carries metadata only', async () => {
  for (const mode of ['stdio', 'embedded']) {
    const f = runtime(() => new Response(bytes, { headers: binaryHeaders }));
    const service = {
      applicationId: 'app',
      withRequestSignal() {
        return this;
      },
      recordMcpHeartbeat: async () => undefined,
      recordMcpActivity: async () => undefined,
      runGateway: (input: LocodeGatewayRunInput) => f.service.run(input),
    };
    let result: LocodeGatewayRunResult;
    let text: string;
    const input = { fileId: 'export', method: 'GET' };
    if (mode === 'stdio') {
      const server = createLocodeMcpServer(service as never);
      const client = new Client({ name: 'binary-client', version: '1' }, { capabilities: {} });
      const [ct, st] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(st), client.connect(ct)]);
      try {
        const response = await client.callTool({
          name: LOCODE_GATEWAY_RUN_TOOL_NAME,
          arguments: input,
        });
        assert.notEqual(response.isError, true);
        result = (response.structuredContent as { result: LocodeGatewayRunResult }).result;
        text = JSON.stringify(response.content);
      } finally {
        await client.close();
        await server.close();
      }
    } else {
      const tool = createLocodeArtifactRuntimeTools(service as never).find(
        (item) => item.name === LOCODE_GATEWAY_RUN_TOOL_NAME,
      )!;
      const iterator = tool.execute(input, {
        toolUseId: 'binary-call',
        services: {
          sessionId: 'binary-session',
          abortSignal: new AbortController().signal,
          currentDirectory: '',
          permissionChannel: {
            async *request() {
              yield* [];
              return { behavior: 'allow' };
            },
          },
        },
      } as never);
      let step = await iterator.next();
      while (!step.done) step = await iterator.next();
      assert.notEqual(step.value.isError, true);
      result = step.value.data as LocodeGatewayRunResult;
      text = step.value.content;
    }
    assertBytes(result, bytes);
    assert.equal(text.includes(result.file!.base64), false);
    assert.match(text, /base64Location/);
    assert.equal(f.requests.length, 1);
  }
});
