import { sha256Hex } from './sha256.js';
import type { LocodeGatewayFile } from './types.js';
import { isRecord } from './utils.js';
import { readBoundedResponse } from './boundedResponse.js';

/** Raw bytes, before base64 expansion. This is a delivery bound, never permission to rerun. */
export const GATEWAY_BINARY_MAX_BYTES = 1_048_576;

export function isGatewayBinaryResponse(response: Response): boolean {
  const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
  return (
    isAttachment(response) ||
    (Boolean(type) &&
      !(
        type.startsWith('text/') ||
        /^(?:application\/(?:json|xml|javascript|x-www-form-urlencoded)|[^/]+\/[^;]+\+(?:json|xml))$/.test(
          type,
        )
      ))
  );
}

function isAttachment(response: Response): boolean {
  return /^\s*attachment(?:\s*;|\s*$)/i.test(response.headers.get('content-disposition') ?? '');
}

export async function readGatewayBinaryResponse(
  response: Response,
  signal: AbortSignal,
  isErrorEnvelope: (value: unknown) => boolean,
): Promise<{ payload: unknown; file?: LocodeGatewayFile }> {
  if (response.status === 204 || response.status === 205) return { payload: undefined };
  const bytes = await readBoundedResponse(response, GATEWAY_BINARY_MAX_BYTES, signal);
  const json = readJsonBytes(bytes);
  // Export handlers can retain their attachment headers when returning an error envelope.
  if (json !== undefined && (!isAttachment(response) || isErrorEnvelope(json)))
    return { payload: json };
  // An HTTP rejection never delivers binary error bytes as a usable business attachment.
  if (!response.ok) return { payload: undefined };
  const rawType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  const mimeType =
    rawType && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(rawType)
      ? rawType
      : 'application/octet-stream';
  return {
    payload: undefined,
    file: {
      fileName: safeAttachmentName(response.headers.get('content-disposition')),
      mimeType,
      byteLength: bytes.byteLength,
      sha256: sha256Hex(bytes),
      encoding: 'base64',
      base64: bytesToBase64(bytes),
    },
  };
}

function readJsonBytes(bytes: Uint8Array): unknown {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trimStart();
    if (text.startsWith('{') || text.startsWith('[')) return JSON.parse(text) as unknown;
  } catch {
    // A binary body need not contain UTF-8 or JSON.
  }
  return undefined;
}

function safeAttachmentName(disposition: string | null): string {
  let name = '';
  const extended = disposition?.match(/(?:^|;)\s*filename\*\s*=\s*(?:"([^"]*)"|([^;]*))/i);
  const encoded = (extended?.[1] ?? extended?.[2] ?? '').trim().match(/^utf-8'[^']*'(.*)$/i);
  if (encoded) {
    try {
      name = decodeURIComponent(encoded[1]!);
    } catch {
      /* Try the ordinary filename. */
    }
  }
  if (!name) {
    const ordinary = disposition?.match(/(?:^|;)\s*filename\s*=\s*(?:"((?:\\.|[^"])*)"|([^;]*))/i);
    name = (ordinary?.[1] ?? ordinary?.[2] ?? '').replace(/\\"/g, '"');
  }
  name = name.split(/[\\/]/).at(-1)?.normalize('NFC') ?? '';
  name = name
    .replace(/[\p{Cc}<>:"|?*\u202a-\u202e\u2066-\u2069]/gu, '_')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  name = Array.from(name).slice(0, 180).join('');
  if (!name || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) return 'download.bin';
  return name;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 0x8000)
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
  return btoa(chunks.join(''));
}

/** Ordinary model text/logs carry metadata only; the machine result owns the complete bytes. */
export function gatewayFileDisplayResult(result: unknown, base64Location: string): unknown {
  if (!isRecord(result) || !isRecord(result.file) || result.file.encoding !== 'base64')
    return result;
  return { ...result, file: { ...result.file, base64: undefined, base64Location } };
}
