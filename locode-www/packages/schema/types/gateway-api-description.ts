/** OPT_DESC is a display summary stored in VARCHAR(256), measured in UTF-16 units. */
export function truncateGatewayApiDescription(description: string): string {
  if (description.length <= 256) return description;
  const end =
    description.charCodeAt(255) >= 0xd800 &&
    description.charCodeAt(255) <= 0xdbff &&
    description.charCodeAt(256) >= 0xdc00 &&
    description.charCodeAt(256) <= 0xdfff
      ? 255
      : 256;
  return description.slice(0, end);
}

/** Normalize only the API summary; executable nodes and detailed contracts stay intact. */
export function normalizeGatewayApiDescription<T extends object>(document: T): T {
  const meta = 'meta' in document ? document.meta : undefined;
  if (!meta || typeof meta !== 'object' || !('optDesc' in meta)) return document;
  if (typeof meta.optDesc !== 'string') return document;
  const optDesc = truncateGatewayApiDescription(meta.optDesc);
  return optDesc === meta.optDesc ? document : { ...document, meta: { ...meta, optDesc } };
}
