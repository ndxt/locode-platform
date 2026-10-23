import type { LocodeArtifactService } from './artifactService.js';
import { canonicalJson, isRecord } from './utils.js';
import { sha256Hex } from './sha256.js';

/** Only fields rewritten by OntologyDocumentWriteGuard are excluded from frozen write intent. */
export function ontologyWriteIntent(definition: Record<string, unknown>) {
  const expected = structuredClone(definition);
  if (isRecord(expected.version))
    for (const key of ['number', 'baseVersion', 'state']) delete expected.version[key];
  delete expected['x-design-review'];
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
  applicationId: string,
  readFile: LocodeArtifactService['readFile'],
  readReport: (moduleId: string) => Promise<unknown>,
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
  signal?.throwIfAborted();
  const report = await readReport(ref.moduleId);
  if (
    !isRecord(report) ||
    !['rulesVersion', 'inputHash', 'generation'].every(
      (key) => typeof report[key] === 'string' && report[key].length > 0,
    ) ||
    !isRecord(report.definition) ||
    !isRecord(report.draftRevisions) ||
    !Array.isArray(report.sources) ||
    !Array.isArray(report.diagnostics) ||
    !report.diagnostics.every(
      (value) =>
        isRecord(value) &&
        ['error', 'warning', 'info'].includes(String(value.severity)) &&
        typeof value.code === 'string' &&
        value.code.trim().length > 0 &&
        typeof value.message === 'string' &&
        value.message.trim().length > 0,
    )
  )
    throw new Error('Ontology diagnostic report is incomplete or malformed.');
  const diagnostics = report.diagnostics;
  const group = definition['x-ontology-group'] ?? '';
  const selected = report.sources.filter(
    (source) => isRecord(source) && source.fileId === ref.fileId,
  );
  if (
    typeof group !== 'string' ||
    !isRecord(definition.version) ||
    !Object.hasOwn(report.draftRevisions, group) ||
    report.draftRevisions[group] !== definition.version.number ||
    selected.length !== 1 ||
    !isRecord(selected[0]) ||
    canonicalJson(selected[0].definition) !== canonicalJson(definition)
  )
    throw new Error('Ontology workspace report differs from the selected saved input or revision.');
  const reread = await readFile({ fileId: ref.fileId, fileType: 'ontology' });
  const after = await readReport(ref.moduleId);
  signal?.throwIfAborted();
  if (
    canonicalJson(definition) !== canonicalJson(reread.content) ||
    reread.ref?.fileId !== ref.fileId ||
    reread.ref.fileType !== ref.fileType ||
    reread.ref.moduleId !== ref.moduleId ||
    !isRecord(after) ||
    ['generation', 'inputHash', 'draftRevisions', 'definition', 'sources'].some(
      (key) => canonicalJson(report[key]) !== canonicalJson(after[key]),
    )
  )
    throw new Error(
      'Ontology identity, content or revision changed during diagnostic collection; fresh verification is required.',
    );
  return {
    actual: {
      definition,
      revisions: report.draftRevisions,
      mergedContentSha256: sha256Hex(canonicalJson(report.definition)),
      rulesVersion: report.rulesVersion,
      inputHash: report.inputHash,
      generation: report.generation,
      artifactCheck: report.artifactCheck,
      diagnostics,
    },
    identity: { fileId: ref.fileId, fileType: ref.fileType, moduleId: ref.moduleId },
    valid: !diagnostics.some((value) => value.severity === 'error'),
    details: [
      ...diagnostics.map(
        (value) => `${value.severity}: ${value.code} ${value.path ?? ''} ${value.message}`,
      ),
      'Native draft readback and shared TypeScript document checks only; artifact associations were not requested. Approval, publication and runtime behavior remain separately unverified.',
      'Reads checked for observed version changes; this is not a cross-resource atomic snapshot.',
    ],
  };
}
