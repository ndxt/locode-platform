import type { LocodeBackendClient } from './client.js';
import type { LocodeArtifactService } from './artifactService.js';
import { canonicalJson, isRecord } from './utils.js';
import { sha256Hex } from './sha256.js';

/** Only fields rewritten by OntologyDocumentWriteGuard are excluded from frozen write intent. */
export function ontologyWriteIntent(definition: Record<string, unknown>) {
  const expected = structuredClone(definition);
  if (isRecord(expected.version))
    for (const key of ['number', 'baseVersion', 'state']) delete expected.version[key];
  delete expected['x-design-review'];
  delete expected['x-publish-review'];
  return { definition: expected };
}

/** Project only the supplied frozen/write intent, never current backend content. */
export const ontologyIntentNormalizer = {
  id: 'locode-ontology-write-intent-v1',
  normalize(intent: unknown) {
    if (!isRecord(intent)) throw new Error('Ontology intended content must be an object.');
    const definition = Object.hasOwn(intent, 'definition') ? intent.definition : intent;
    if (
      !isRecord(definition) ||
      (Object.hasOwn(intent, 'definition') && Object.keys(intent).length !== 1)
    )
      throw new Error('Ontology frozen intent must contain only its intended definition.');
    return ontologyWriteIntent(definition);
  },
};

export async function readOntologyVerification(
  client: Pick<LocodeBackendClient, 'request'>,
  applicationId: string,
  readFile: LocodeArtifactService['readFile'],
  input: { fileId?: string; path?: string },
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const saved = await readFile({ ...input, fileType: 'ontology' });
  const { ref, content: definition } = saved;
  if (
    !ref?.fileId?.trim() ||
    ref.fileType !== 'ontology' ||
    !ref.moduleId?.trim() ||
    !isRecord(definition) ||
    (input.fileId && input.fileId !== ref.fileId)
  )
    throw new Error('Ontology document identity, module or content is unavailable.');
  const scope = definition.scope;
  if (isRecord(scope) && (scope.applicationId !== applicationId || scope.moduleId !== ref.moduleId))
    throw new Error('Ontology document scope differs from its native identity.');
  const suffix = `${encodeURIComponent(applicationId)}/${encodeURIComponent(ref.moduleId)}`;
  const readContext = async () => {
    signal?.throwIfAborted();
    const [revisions, merged] = await Promise.all([
      client.request(`/app/ontology/draft/revisions/${suffix}`),
      client.request(`/app/ontology/draft/${suffix}`),
    ]);
    if (
      !isRecord(revisions) ||
      !Object.keys(revisions).length ||
      !Object.values(revisions).every(
        (value) => Number.isSafeInteger(value) && Number(value) >= 0,
      ) ||
      !isRecord(merged)
    )
      throw new Error('Ontology merged content or complete revision map is unavailable.');
    return { revisions, merged };
  };
  const before = await readContext();
  const group = definition['x-ontology-group'] ?? '';
  if (
    typeof group !== 'string' ||
    !isRecord(definition.version) ||
    !Object.hasOwn(before.revisions, group) ||
    before.revisions[group] !== definition.version.number
  )
    throw new Error(
      'Selected ontology document revision is absent or differs from merged revisions.',
    );
  signal?.throwIfAborted();
  const diagnostics = await client.request(`/app/ontology/draft/validate/${suffix}`, {
    method: 'POST',
  });
  if (
    !Array.isArray(diagnostics) ||
    !diagnostics.every(
      (value) =>
        isRecord(value) &&
        ['error', 'warning', 'info'].includes(String(value.severity)) &&
        typeof value.code === 'string' &&
        value.code.trim().length > 0 &&
        typeof value.message === 'string' &&
        value.message.trim().length > 0,
    )
  )
    throw new Error('Ontology diagnostics are incomplete or malformed.');
  const [after, reread] = await Promise.all([
    readContext(),
    readFile({ fileId: ref.fileId, fileType: 'ontology' }),
  ]);
  signal?.throwIfAborted();
  if (
    canonicalJson(before) !== canonicalJson(after) ||
    canonicalJson(definition) !== canonicalJson(reread.content) ||
    reread.ref?.fileId !== ref.fileId ||
    reread.ref.fileType !== ref.fileType ||
    reread.ref.moduleId !== ref.moduleId
  )
    throw new Error(
      'Ontology identity, content or revision changed during diagnostic collection; fresh verification is required.',
    );
  return {
    actual: {
      definition,
      revisions: after.revisions,
      mergedContentSha256: sha256Hex(canonicalJson(after.merged)),
      diagnostics,
    },
    identity: { fileId: ref.fileId, fileType: ref.fileType, moduleId: ref.moduleId },
    valid: !diagnostics.some((value) => value.severity === 'error'),
    details: [
      ...diagnostics.map(
        (value) => `${value.severity}: ${value.code} ${value.path ?? ''} ${value.message}`,
      ),
      'Draft readback and merged diagnostics only; approval, publication, implementation and runtime behavior remain separately unverified.',
      'Reads checked for observed version changes; this is not a cross-resource atomic snapshot.',
    ],
  };
}
