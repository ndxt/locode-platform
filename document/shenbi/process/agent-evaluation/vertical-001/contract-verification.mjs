import { isDeepStrictEqual } from 'node:util';

export const canonicalJson = (value) =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );

export function missingSchemaDescriptions(schema, path = '$') {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return [path];
  const missing = [];
  for (const [name, field] of Object.entries(schema.properties ?? {})) {
    const current = `${path}.properties.${name}`;
    if (!field || typeof field.description !== 'string' || !field.description.trim())
      missing.push(current);
    missing.push(...missingNestedDescriptions(field, current));
  }
  if (schema.items) missing.push(...missingSchemaDescriptions(schema.items, `${path}.items`));
  for (const kind of ['allOf', 'anyOf', 'oneOf']) {
    for (const [i, child] of (schema[kind] ?? []).entries()) {
      missing.push(...missingSchemaDescriptions(child, `${path}.${kind}[${i}]`));
    }
  }
  return missing;
}

function missingNestedDescriptions(field, path) {
  return field && typeof field === 'object' ? missingSchemaDescriptions(field, path) : [];
}

function normalizeExample(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

// Equality proves delivery of the saved contract, never its business correctness.
export function comparePublishedContract(metadata, document, publicationBefore, publicationAfter) {
  const stable = Boolean(
    publicationBefore &&
    publicationAfter &&
    canonicalJson(publicationBefore) === canonicalJson(publicationAfter),
  );
  const currentPublished = Boolean(
    stable &&
    publicationAfter.status === 'published' &&
    publicationAfter.hasPublishedVersion === true &&
    publicationAfter.draftDigest &&
    publicationAfter.draftDigest === publicationAfter.publishedDigest,
  );
  const comparable = Boolean(
    currentPublished && document && document.optApiId === publicationAfter.optApiId,
  );
  const fields = {
    params: 'parameters',
    requestBody: 'requestBody',
    responses: 'responses',
    optDesc: 'optDesc',
    fakeData: 'fakeData',
  };
  return {
    stablePublication: stable,
    currentPublished,
    dynamicDocumentIdentity: document ? document.optApiId === publicationAfter?.optApiId : null,
    metadataAgreement: Object.fromEntries(
      Object.entries(fields).map(([key, docKey]) => [
        key,
        comparable && Object.hasOwn(metadata, key)
          ? key === 'fakeData'
            ? isDeepStrictEqual(normalizeExample(metadata[key]), normalizeExample(document[docKey]))
            : canonicalJson(metadata[key]) === canonicalJson(document[docKey])
          : null,
      ]),
    ),
    semanticAcceptance: null,
    runtimeAcceptance: null,
  };
}
