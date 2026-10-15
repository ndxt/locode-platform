import { describe, expect, it } from 'vitest';
import { encodeBase64 } from './http';
import { encodeSlideTimestamp, readSlideCode } from './slide';

describe('encodeSlideTimestamp', () => {
  it('prefixes a base64 local timestamp with encode:', () => {
    const encoded = encodeSlideTimestamp(new Date(2026, 9, 15, 8, 5, 9));
    const plain = '2026-10-15 08:05:09';
    const bytes = new Uint8Array(plain.length);
    for (let index = 0; index < plain.length; index += 1) bytes[index] = plain.charCodeAt(index);
    expect(encoded).toBe(`encode:${encodeBase64(bytes)}`);
  });

  it('reads the random code returned by beginSlide', () => {
    expect(readSlideCode('  abc123  ')).toBe('abc123');
    expect(readSlideCode({ code: 'abc' })).toBeUndefined();
  });
});
