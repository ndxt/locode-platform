const encoder = new TextEncoder()

export function byteLength(input: string): number {
  return encoder.encode(input).length
}

export async function sha256Text(input: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(input))
    return `sha256:${hex(new Uint8Array(digest))}`
  }
  return stableTextHash(input)
}

export async function sha256Bytes(input: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytesToArrayBuffer(input))
    return `sha256:${hex(new Uint8Array(digest))}`
  }
  return stableBytesHash(input)
}

export function stableTextHash(input: string): string {
  return stableBytesHash(encoder.encode(input))
}

function stableBytesHash(input: Uint8Array): string {
  let hash = 0x811c9dc5
  for (const byte of input) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193)
  }
  return `fnv1a:${(hash >>> 0).toString(16).padStart(8, '0')}`
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return buffer
}
