import 'fake-indexeddb/auto';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { exportAgentTraceBundle } from '../packages/web/src/agentTrace.js';

const databases: ClaudeWebDatabase[] = [];

afterEach(async () => {
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

async function exportError(value: unknown, level: 'metadata' | 'detailed' = 'detailed') {
  const db = new ClaudeWebDatabase(`cross-realm-error-fixture-${crypto.randomUUID()}`);
  databases.push(db);
  await db.agentTraceRuns.put({
    id: 'fixture-root',
    traceId: 'fixture-trace',
    runId: 'fixture-root',
    rootRunId: 'fixture-root',
    level,
    status: 'failed',
    eventCount: 0,
    startedAt: '2026-10-15T00:00:00.000Z',
    updatedAt: '2026-10-15T00:01:00.000Z',
  });
  const result = await exportAgentTraceBundle({
    db,
    traceId: 'fixture-trace',
    fetchImpl: async () => new Response(null, { status: 404 }),
    session: [
      { id: 'fixture-message', role: 'tool', content: 'Fixture', metadata: { data: value } },
    ],
  });
  const JSZip = (await import('../packages/web/node_modules/jszip/lib/index.js')).default;
  const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
  const text = await zip.file('session.json')!.async('string');
  return { text, data: JSON.parse(text)[0].metadata.data as Record<string, unknown> };
}

describe('browser Trace export native Error diagnostics', () => {
  for (const realm of ['same', 'foreign'] as const) {
    for (const level of ['metadata', 'detailed'] as const) {
      it(`preserves ${realm}-realm Error diagnostics with ${level} redaction`, async () => {
        const error: Error =
          realm === 'same'
            ? new Error('Fixture apiKey=message-secret')
            : runInNewContext('new Error("Fixture apiKey=message-secret")');
        expect(error instanceof Error).toBe(realm === 'same');
        const credentialUrl =
          'https://fixture-user:fixture-password@example.invalid/api?token=fixture-token#fragment-secret';
        error.message += ` ${credentialUrl}`;
        error.stack = `Fixture stack password=stack-secret Bearer fixture-bearer-secret ${credentialUrl}`;
        Object.assign(error, {
          code: 'FIXTURE_ERROR',
          source: 'fixture',
          retryable: false,
          details: { accessToken: 'nested-secret' },
        });
        const { data, text } = await exportError(error, level);
        expect(data.name).toBe('Error');
        expect(data.code).toBe('FIXTURE_ERROR');
        if (level === 'metadata') {
          expect(data.message).toBe('Fixture apiKey=[REDACTED] https://example.invalid/api');
          expect(data).not.toHaveProperty('stack');
          expect(data).not.toHaveProperty('details');
        } else {
          expect(data.message).toMatchObject({ redacted: true, kind: 'string' });
          expect(data.stack).toContain('password=[REDACTED]');
          expect(data.stack).toContain('Bearer [REDACTED]');
        }
        for (const secret of [
          'message-secret',
          'stack-secret',
          'fixture-bearer-secret',
          'nested-secret',
          'fixture-user',
          'fixture-password',
          'fixture-token',
          'fragment-secret',
        ])
          expect(text).not.toContain(secret);
      });
    }
  }

  it('leaves ordinary empty objects empty and rejects a manufactured toStringTag brand', async () => {
    const fake = Object.defineProperties(
      {},
      {
        [Symbol.toStringTag]: { value: 'Error' },
        name: { value: 'Error' },
        message: { value: 'Do not treat a plain object as a native Error.' },
        stack: { value: 'Not a native Error stack.' },
      },
    );
    expect(Object.prototype.toString.call(fake)).toBe('[object Error]');
    expect((await exportError({})).data).toEqual({});
    expect((await exportError(fake)).data).toEqual({});
    const prototypeOnly = Object.create(Error.prototype);
    expect(prototypeOnly instanceof Error).toBe(true);
    expect(Object.prototype.toString.call(prototypeOnly)).toBe('[object Object]');
    expect((await exportError(prototypeOnly)).data).toEqual({});
  });

  it.each(['same', 'foreign'] as const)(
    'does not let throwing %s-realm Error getters abort the export',
    async (realm) => {
      const error: Error =
        realm === 'same' ? new Error('Fixture') : runInNewContext('new Error("Fixture")');
      // V8 may materialize stack through name/message; define it first.
      Object.defineProperty(error, 'stack', {
        configurable: true,
        enumerable: true,
        get() {
          throw new Error('stack getter');
        },
      });
      for (const key of ['name', 'message', 'code', 'source', 'retryable', 'details'])
        Object.defineProperty(error, key, {
          configurable: true,
          enumerable: true,
          get() {
            throw new Error(`${key} getter`);
          },
        });
      const { data, text } = await exportError(error);
      expect(data.name).toBe('Error');
      expect(data.message).toMatchObject({ redacted: true });
      expect(data).not.toHaveProperty('stack');
      expect(data).not.toHaveProperty('details');
      expect(text).not.toContain('getter');
    },
  );

  it('bounds native Error text and terminates enumerable circular Error references', async () => {
    const error = new Error('x'.repeat(30_000));
    error.stack = `Fixture password=stack-secret ${'x'.repeat(30_000)}`;
    Object.assign(error, { cause: error });
    const { data, text } = await exportError(error);
    expect(data.message).toMatchObject({ redacted: true, chars: 16_384 });
    expect(typeof data.stack).toBe('string');
    expect((data.stack as string).length).toBeLessThan(20_000);
    expect(data.stack).toContain('[truncated]');
    expect(data.cause).toBe('[Circular]');
    expect(text).not.toContain('stack-secret');
  });

  it('keeps inaccessible Proxy diagnostics from replacing the original export', async () => {
    const inaccessible = new Proxy(new Error('Fixture'), {
      ownKeys() {
        throw new Error('ownKeys trap');
      },
    });
    expect((await exportError(inaccessible)).data).toEqual({});
    const revocable = Proxy.revocable(new Error('Fixture'), {});
    revocable.revoke();
    expect((await exportError(revocable.proxy)).data).toBe('[Unserializable]');
    const plain = Object.defineProperty({ code: 'FIXTURE_PLAIN' }, 'details', {
      enumerable: true,
      get() {
        throw new Error('plain getter');
      },
    });
    expect((await exportError(plain)).data).toEqual({ code: 'FIXTURE_PLAIN' });
  });
});
