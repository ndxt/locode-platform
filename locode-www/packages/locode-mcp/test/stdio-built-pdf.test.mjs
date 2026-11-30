import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const sourcePackageRoot = fileURLToPath(new URL('..', import.meta.url));
const cliPath = process.env.LOCODE_MCP_TEST_CLI
  ? resolve(process.env.LOCODE_MCP_TEST_CLI)
  : join(sourcePackageRoot, 'dist/cli.cjs');
const packageRoot = dirname(dirname(cliPath));
const pdfPath = resolve(
  sourcePackageRoot,
  '../../test/fixtures/documents/low-code-engine-whitepaper.pdf',
);
const originalPDFSHA256 = '15e2e9da04b165e952ab9eaec8f431d684d1ecfe8133be187812bb4fa18a5990';
const app = 'app-built-pdf';
const tenant = 'tenant-built-pdf';
const extractTool = 'mcp__locode_research__extract';
const readTool = 'mcp__locode_research__read';
const budgets = {
  overallMs: 600_000,
  rpcMs: 90_000,
  calls: 400,
  pageChars: 4000,
  pages: 128,
  sourceChars: 512000,
  responseBytes: 8_000_000,
};

test(
  'actual built CLI parses the real PDF, reads it completely and recovers after malformed PDF',
  { timeout: budgets.overallMs },
  async (t) => {
    const deadline = Date.now() + budgets.overallMs;
    const packageMetadata = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
    assert.equal(
      typeof packageMetadata.dependencies?.['pdf-parse'],
      'string',
      'PDF parser must be a production dependency.',
    );
    const original = await readFile(pdfPath);
    assert.equal(original.byteLength, 11_370_302);
    assert.equal(createHash('sha256').update(original).digest('hex'), originalPDFSHA256);
    const workspace = await mkdtemp(join(tmpdir(), 'locode-public-cli-pdf-'));
    assert.equal(dirname(workspace), resolve(tmpdir()));
    const requests = [];
    const unexpected = [];
    let child;
    const backend = createServer((request, response) => {
      const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
      requests.push({ method: request.method, path });
      const application = {
        applicationId: app,
        appName: 'Local compiled PDF test',
        topUnit: tenant,
        generation: '1',
      };
      const fixtures = {
        '/api/sys/auth/userTenants': [{ topUnit: tenant }],
        '/api/sys/auth/currentUser': { userCode: 'local-fixture-owner' },
        '/api/specialty/capabilities': { channel: 'mcp', actions: ['search', 'read'] },
        '/api/app/info': { list: [application], pageDesc: { totalRows: 1 } },
        [`/api/app/info/${app}`]: application,
      };
      response.setHeader('Content-Type', 'application/json');
      if (request.method !== 'GET' || !Object.hasOwn(fixtures, path)) {
        unexpected.push({ method: request.method, path });
        response
          .writeHead(404)
          .end(JSON.stringify({ code: 404, message: 'Unexpected local fixture request' }));
        return;
      }
      response.end(JSON.stringify({ code: 0, data: fixtures[path] }));
    });
    t.after(async () => {
      if (child && child.exitCode === null && child.signalCode === null) {
        const stopped = new Promise((done) => child.once('exit', done));
        child.kill();
        await stopped;
      }
      backend.closeAllConnections();
      await new Promise((done) => backend.close(done));
      assert.equal(dirname(resolve(workspace)), resolve(tmpdir()));
      await rm(workspace, { recursive: true, force: true });
    });
    await new Promise((done) => backend.listen(0, '127.0.0.1', done));
    const address = backend.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await copyFile(pdfPath, join(workspace, 'sample.pdf'));
    await writeFile(join(workspace, 'invalid.pdf'), '%PDF-1.7\nThis is an invalid PDF.\n%%EOF');
    const guardPath = join(workspace, 'network-guard.mjs');
    await writeFile(
      guardPath,
      [
        'const allowed = new URL(process.env.LOCODE_BASE_URL);',
        "if (allowed.hostname !== '127.0.0.1') throw new Error('Only the local fixture origin is allowed.');",
        'const originalFetch = globalThis.fetch;',
        'globalThis.fetch = async (input, init) => {',
        "  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);",
        "  if (url.origin !== allowed.origin) throw new Error('External requests are forbidden by the built PDF regression.');",
        '  return originalFetch(input, init);',
        '};',
        '',
      ].join('\n'),
    );
    const env = {};
    for (const key of [
      'PATH',
      'Path',
      'SystemRoot',
      'SYSTEMROOT',
      'WINDIR',
      'TEMP',
      'TMP',
      'USERPROFILE',
      'APPDATA',
      'LOCALAPPDATA',
    ]) {
      if (process.env[key] !== undefined) env[key] = process.env[key];
    }
    Object.assign(env, {
      LOCODE_BASE_URL: baseUrl,
      LOCODE_API_PREFIX: '/api',
      LOCODE_AUTH_MODE: 'bearer',
      LOCODE_AUTH_TOKEN: 'loc_pat_test.only-local-pdf-fixture',
      LOCODE_MCP_RESEARCH_ROOT: workspace,
      LOCODE_MCP_STATE_DIR: join(workspace, 'state'),
    });
    // The preload only fences fetch; it installs no DOMMatrix/PDF/parser substitute.
    child = spawn(process.execPath, ['--import', pathToFileURL(guardPath).href, cliPath, 'serve'], {
      cwd: workspace,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const rpc = lineRPC(child, deadline);
    const initialized = await rpc.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'actual-public-cli-pdf-regression', version: '1.0' },
    });
    assert.equal(initialized.serverInfo?.name, 'locode');
    assert.equal(initialized.serverInfo?.version, packageMetadata.version);
    rpc.notify('notifications/initialized', {});
    const listed = await rpc.request('tools/list', {});
    assert.ok(listed.tools.some((entry) => entry.name === extractTool));
    assert.ok(listed.tools.some((entry) => entry.name === readTool));
    assert.ok(listed.tools.some((entry) => entry.name === 'mcp__locode_domain_knowledge__search'));
    const call = (name, args) =>
      rpc.request('tools/call', { name, arguments: { applicationId: app, ...args } });
    async function readComplete() {
      const extracted = await call(extractTool, {
        document: { kind: 'local', path: 'sample.pdf' },
      });
      assert.notEqual(
        extracted.isError,
        true,
        extracted.content?.find((entry) => entry.type === 'text')?.text,
      );
      const receipt = extracted.structuredContent?.result;
      assert.equal(receipt.applicationId, app);
      assert.equal(receipt.origin, 'local');
      assert.match(receipt.sourceId, /^research_[A-Za-z0-9_-]+$/u);
      assert.match(receipt.contentHash, /^sha256:[a-f0-9]{64}$/u);
      assert.ok(
        Number.isInteger(receipt.totalChars) &&
          receipt.totalChars > 1000 &&
          receipt.totalChars <= budgets.sourceChars,
      );
      let text = '',
        cursor;
      const seen = new Set();
      for (let index = 0; index < budgets.pages; index += 1) {
        const result = await call(readTool, {
          sourceId: receipt.sourceId,
          expectedHash: receipt.contentHash,
          limit: budgets.pageChars,
          ...(cursor ? { cursor } : {}),
        });
        assert.notEqual(result.isError, true);
        const page = result.structuredContent?.result;
        assert.equal(page.sourceId, receipt.sourceId);
        assert.equal(page.contentHash, receipt.contentHash);
        assert.equal(page.startOffset, text.length);
        assert.equal(typeof page.content, 'string');
        assert.ok(page.content.length > 0 && page.content.length <= budgets.pageChars);
        assert.equal(page.endOffset, text.length + page.content.length);
        assert.ok(page.endOffset <= receipt.totalChars);
        assert.equal(page.hasMore, page.endOffset < receipt.totalChars);
        text += page.content;
        if (!page.hasMore) break;
        assert.equal(typeof page.nextCursor, 'string');
        assert.ok(page.nextCursor.length > 0 && !seen.has(page.nextCursor));
        seen.add(page.nextCursor);
        cursor = page.nextCursor;
      }
      assert.equal(
        text.length,
        receipt.totalChars,
        'Read every UTF16 character through the actual public tool.',
      );
      assert.equal(
        `sha256:${createHash('sha256').update(text).digest('hex')}`,
        receipt.contentHash,
      );
      assert.ok(text.includes('\u76ee\u5f55'));
      assert.ok(text.includes('\u4f4e\u4ee3\u7801'));
      assert.ok(text.includes('-- 220 of 220 --'), 'The final page must be extracted.');
      return { contentHash: receipt.contentHash, totalChars: receipt.totalChars };
    }
    const first = await readComplete();
    const invalid = await call(extractTool, { document: { kind: 'local', path: 'invalid.pdf' } });
    assert.equal(invalid.isError, true);
    const error = invalid.content
      ?.filter((entry) => entry.type === 'text')
      .map((entry) => entry.text)
      .join('\n');
    assert.match(
      error,
      /invalid pdf/iu,
      'Malformed bytes must fail in the real parser, not auth/framing/DOMMatrix.',
    );
    assert.equal(invalid.structuredContent, undefined);
    assert.deepEqual(
      await readComplete(),
      first,
      'An invalid PDF must not poison subsequent parser/worker state.',
    );
    assert.deepEqual(unexpected, []);
    assert.ok(requests.some((request) => request.path === '/api/specialty/capabilities'));
    assert.ok(requests.some((request) => request.path.endsWith('/sys/auth/currentUser')));
    assert.ok(requests.every((request) => request.method === 'GET'));
  },
);

function lineRPC(child, deadline) {
  let id = 0,
    stdout = '';
  const pending = new Map();
  function rejectAll(error) {
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    pending.clear();
  }
  child.stderr.on('data', () => {}); // Drain; do not log credential/config/raw diagnostic content.
  child.on('error', () => rejectAll(new Error('The actual compiled CLI could not start.')));
  child.once('exit', (code) =>
    rejectAll(new Error(`The actual compiled CLI exited before reply (code=${code}).`)),
  );
  child.stdout.on('data', (chunk) => {
    stdout += String(chunk);
    if (Buffer.byteLength(stdout, 'utf8') > budgets.responseBytes) {
      rejectAll(new Error('Compiled CLI response exceeds the existing finite bound.'));
      return;
    }
    for (;;) {
      const newline = stdout.indexOf('\n');
      if (newline < 0) break;
      const line = stdout.slice(0, newline).replace(/\r$/u, '');
      stdout = stdout.slice(newline + 1);
      if (!line) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        rejectAll(new Error('The compiled CLI emitted a non-JSON stdio frame.'));
        return;
      }
      if (message.id === undefined) continue;
      const waiter = pending.get(message.id);
      if (!waiter || message.jsonrpc !== '2.0') {
        rejectAll(new Error('The compiled CLI replied with an unexpected original request id.'));
        return;
      }
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error)
        waiter.reject(new Error('Original compiled CLI protocol error; no retry.'));
      else waiter.resolve(message.result);
    }
  });
  return {
    request(method, params) {
      assert.ok(
        id < budgets.calls && Date.now() < deadline,
        'Keep the original request/count/time budget.',
      );
      const requestId = ++id;
      return new Promise((resolveRequest, rejectRequest) => {
        const timer = setTimeout(
          () => {
            pending.delete(requestId);
            rejectRequest(new Error('Original compiled CLI request unconfirmed; no retry.'));
          },
          Math.min(budgets.rpcMs, deadline - Date.now()),
        );
        pending.set(requestId, { resolve: resolveRequest, reject: rejectRequest, timer });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params })}\n`);
      });
    },
    notify(method, params) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    },
  };
}
