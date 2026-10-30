/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseTablePublishReceipt } from '@shenbi/editor-plugin-database-er';
import { LocodeApiError, LocodeApiClient } from './client';
import { publishLocodeDatabaseTable } from './database-resources';

const input = { databaseId: 'target-db', tableId: 'draft-table', fingerprint: 'reviewed' };
const statement = 'create table TEST_TABLE (CREATED_AT timestamp default sysdate)';
const sqlError = `Column "SYSDATE" not found; SQL statement:\n${statement}`;
afterEach(() => vi.unstubAllGlobals());
function receipt(
  overrides: Partial<DatabaseTablePublishReceipt> = {},
): DatabaseTablePublishReceipt {
  return {
    status: 'failed',
    resourceId: input.databaseId,
    draftTableId: input.tableId,
    attemptId: 'publish-attempt',
    errors: [sqlError],
    executed: [],
    remaining: [statement],
    ...overrides,
  };
}
function rejectedClient(error: unknown) {
  const request = vi.fn().mockRejectedValue(error);
  return { client: { request } as unknown as LocodeApiClient, request };
}
function apiError(data: unknown) {
  return new LocodeApiError(
    '发布失败！',
    400,
    { code: 1, message: '发布失败！', data },
    {
      httpStatus: 200,
      businessCode: 1,
    },
  );
}

async function responseClient(payload: unknown, httpStatus = 200) {
  const fetcher = vi.fn(async (url: string) => {
    const path = new URL(url).pathname;
    if (path.endsWith(`/res/service/${input.databaseId}/write-state`))
      return new Response(
        JSON.stringify({
          code: 0,
          data: { serviceId: input.databaseId, expectedGenerations: { target: '1' } },
        }),
      );
    if (path.endsWith(`/res/table/list/${input.databaseId}`))
      return new Response(
        JSON.stringify({
          code: 0,
          data: [{ tableId: input.tableId, serviceId: input.databaseId }],
        }),
      );
    expect(path).toContain(`/res/table/publish/${input.tableId}`);
    return new Response(JSON.stringify(payload), { status: httpStatus });
  });
  vi.stubGlobal('fetch', fetcher);
  const client = new LocodeApiClient();
  await client.request(`/res/table/list/${input.databaseId}`, {
    captureDatabaseGeneration: input.databaseId,
  });
  fetcher.mockClear();
  return { client, fetcher };
}

describe('database publication receipts', () => {
  it('includes the concrete status verification failure in the publication receipt', async () => {
    const data = {
      ...receipt({ status: 'unverified', errors: [] }),
      publishStatusCheckError: 'Unable to read the primary key sequence for TEST_TABLE',
    };
    const error = apiError(data);
    const { client } = rejectedClient(error);
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toMatchObject({
      message: `发布失败！\n${data.publishStatusCheckError}`,
      publicationReceipt: { status: 'unverified', errors: [data.publishStatusCheckError] },
    });
  });
  it('preserves a code=1 receipt through the real HTTP response unwrapping path', async () => {
    const data = receipt();
    const payload = { code: 1, message: '发布失败！', data };
    const { client, fetcher } = await responseClient(payload);
    const failure = await publishLocodeDatabaseTable(client, input).catch(
      (cause: unknown) => cause,
    );
    expect(failure).toBeInstanceOf(LocodeApiError);
    expect(failure).toMatchObject({
      status: 400,
      httpStatus: 200,
      businessCode: 1,
      message: `发布失败！\n${sqlError}`,
      payload,
      publicationReceipt: data,
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it.each([200, 400])(
    'preserves an unknown receipt without errors through HTTP %s and exposes its single error',
    async (httpStatus) => {
      const initial = {
        status: 'unknown',
        resourceId: input.databaseId,
        draftTableId: input.tableId,
        attemptId: 'publish-attempt',
        executed: [],
        remaining: [statement],
      };
      const error = 'Connection closed while executing DDL; outcome is unknown';
      const data = { ...initial, error };
      const payload = { code: 1, message: '发布结果未核实', data };
      const { client, fetcher } = await responseClient(payload, httpStatus);
      const failure = await publishLocodeDatabaseTable(client, input).catch(
        (cause: unknown) => cause,
      );
      expect(failure).toBeInstanceOf(LocodeApiError);
      expect(failure).toMatchObject({
        status: 400,
        httpStatus,
        message: `发布结果未核实\n${error}`,
        payload,
        publicationReceipt: { ...initial, errors: [error] },
      });
      expect(fetcher).toHaveBeenCalledOnce();
    },
  );

  it('preserves unverified after DDL has completed through the HTTP business error path', async () => {
    const data = receipt({
      status: 'unverified',
      errors: [],
      executed: [statement],
      remaining: [],
    });
    const payload = { code: 1, message: '发布结果未核实', data };
    const { client } = await responseClient(payload);
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toMatchObject({
      businessCode: 1,
      publicationReceipt: data,
    });
  });

  it('keeps the minimal platform rollback response unknown without inventing SQL execution details', async () => {
    const data = { status: 'unknown', attemptId: 'rollback-attempt', automaticRetryAllowed: false };
    const { client } = await responseClient({ code: 1, message: '发布结果未核实', data });
    const failure = await publishLocodeDatabaseTable(client, input).catch(
      (cause: unknown) => cause,
    );
    expect(failure).toMatchObject({
      status: 400,
      publicationOutcomeUnknown: true,
      payload: { data },
    });
    expect(failure).not.toHaveProperty('publicationReceipt');
  });

  it('keeps both SQL errors and a later readback error without duplication', async () => {
    const data = { ...receipt({ status: 'unknown' }), error: 'Metadata readback unavailable' };
    const { client } = rejectedClient(apiError(data));
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toMatchObject({
      publicationReceipt: { errors: [sqlError, data.error] },
    });
  });

  it('preserves the original business error and exposes the actual SQL failure and receipt', async () => {
    const data = receipt();
    const error = apiError(data);
    const originalPayload = error.payload;
    const { client, request } = rejectedClient(error);
    const result = await publishLocodeDatabaseTable(client, input).catch((cause: unknown) => cause);

    expect(result).toBe(error);
    expect(result).toMatchObject({
      httpStatus: 200,
      businessCode: 1,
      status: 400,
      payload: originalPayload,
      publicationReceipt: data,
    });
    expect(error.message).toBe(`发布失败！\n${sqlError}`);
    expect(error.payload).toBe(originalPayload);
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith('/res/table/publish/draft-table', {
      method: 'POST',
      body: { fingerprint: input.fingerprint },
      timeoutMs: 180_000,
    });
    const normalized = (result as Error & { publicationReceipt: DatabaseTablePublishReceipt })
      .publicationReceipt;
    expect(normalized.executed).not.toBe(data.executed);
    expect(normalized.remaining).toEqual([statement]);
  });

  it('retains partially executed SQL instead of implying that the attempt wrote nothing', async () => {
    const data = receipt({ executed: ['alter table TEST_TABLE add DESCRIPTION varchar(20)'] });
    const { client } = rejectedClient(apiError(data));
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toMatchObject({
      publicationReceipt: { executed: data.executed, remaining: [statement], status: 'failed' },
    });
  });

  it('keeps an unknown server outcome distinct from a failed attempt', async () => {
    const data = receipt({
      status: 'unknown',
      errors: ['Connection closed before acknowledgement'],
    });
    const { client } = rejectedClient(apiError(data));
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toMatchObject({
      publicationReceipt: { status: 'unknown', errors: data.errors },
    });
  });

  it.each([
    { resourceId: 'another-db' },
    { draftTableId: 'another-draft' },
    { errors: 'not-an-array' },
    { status: 'unknown', errors: 'not-an-array', error: 'Readback failed' },
    { remaining: [42] },
    { status: 'running' },
  ])('does not attach an unmatched or incomplete receipt: %j', async (override) => {
    const error = apiError({ ...receipt(), ...override });
    const { client } = rejectedClient(error);
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toBe(error);
    expect(error).not.toHaveProperty('publicationReceipt');
    expect(error.message).toBe('发布失败！');
  });

  it('requires the requested database identity before attaching a receipt', async () => {
    const error = apiError(receipt());
    const { client } = rejectedClient(error);
    await expect(
      publishLocodeDatabaseTable(client, {
        tableId: input.tableId,
        fingerprint: input.fingerprint,
      }),
    ).rejects.toBe(error);
    expect(error).not.toHaveProperty('publicationReceipt');
  });

  it('leaves timeouts unchanged and does not synthesize a failed receipt or retry', async () => {
    const error = new DOMException('Request timed out', 'TimeoutError');
    const { client, request } = rejectedClient(error);
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toBe(error);
    expect(error).not.toHaveProperty('publicationReceipt');
    expect(request).toHaveBeenCalledOnce();
  });

  it('also retains a failed receipt returned in a successful HTTP body', async () => {
    const data = receipt();
    const client = { request: vi.fn().mockResolvedValue(data) } as unknown as LocodeApiClient;
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toMatchObject({
      publicationReceipt: data,
    });
    await expect(publishLocodeDatabaseTable(client, input)).rejects.toThrow('SYSDATE');
  });

  it('accepts publication success without manufacturing a failure', async () => {
    const client = {
      request: vi
        .fn()
        .mockResolvedValue(receipt({ status: 'published', errors: [], remaining: [] })),
    } as unknown as LocodeApiClient;
    await expect(publishLocodeDatabaseTable(client, input)).resolves.toBeUndefined();
  });
});
