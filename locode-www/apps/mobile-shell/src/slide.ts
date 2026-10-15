import { encodeBase64 } from './http';

/** `encode:` plus Base64, the same prefix the platform login client sends when AES is off. */
export function encodeSlideTimestamp(date: Date): string {
  const text = formatSlideTimestamp(date);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index);
  }
  return `encode:${encodeBase64(bytes)}`;
}

export function readSlideCode(data: unknown): string | undefined {
  return typeof data === 'string' && data.trim() ? data.trim() : undefined;
}

function formatSlideTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
