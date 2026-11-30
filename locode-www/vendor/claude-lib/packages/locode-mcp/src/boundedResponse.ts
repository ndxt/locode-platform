export class ResponseByteLimitError extends Error {
  constructor(
    readonly maxBytes: number,
    readonly receivedBytesAtLeast: number,
    readonly declaredByteLength?: number,
  ) {
    super('Response exceeds the configured byte limit.');
  }
}

/** Shared by authorized material downloads and Gateway attachments; never returns partial bytes. */
export async function readBoundedResponse(
  response: Response,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const length = response.headers.get('content-length');
  const parsed = length && /^\d+$/.test(length.trim()) ? Number(length) : undefined;
  const declared = parsed !== undefined && Number.isSafeInteger(parsed) ? parsed : undefined;
  if (declared !== undefined && declared > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new ResponseByteLimitError(maxBytes, 0, declared);
  }
  signal?.throwIfAborted();
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const cancel = () => {
    void reader.cancel(signal?.reason).catch(() => undefined);
  };
  signal?.addEventListener('abort', cancel, { once: true });
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new ResponseByteLimitError(maxBytes, size, declared);
      parts.push(value);
    }
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}
