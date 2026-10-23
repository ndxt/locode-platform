import {
  validateOntologySources,
  validateOntologyArtifacts,
  type OntologyArtifactFile,
  type OntologyValidationSource,
} from '@shenbi/schema/ontology';
import { canonicalJson, isRecord } from './utils.js';
import { sha256Hex } from './sha256.js';

/** Read the existing workspace. This adapter owns no manifest, cache or synchronization. */
export interface OntologyWorkspaceAccess {
  snapshot(): Promise<{
    generation: string;
    revision?: string | undefined;
    files: OntologyArtifactFile[];
  }>;
  readFile(fileId: string): Promise<{ content: unknown; moduleId?: string | undefined }>;
  /** Node can reuse the platform batch endpoint; embedded VFS already coalesces lazy reads. */
  readFiles?(
    fileIds: readonly string[],
  ): Promise<Array<{ fileId: string; content: unknown; moduleId?: string | undefined }>>;
}

function parsed(value: unknown): unknown {
  try {
    return typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return value;
  }
}

export async function readOntologyWorkspaceReport(
  workspace: OntologyWorkspaceAccess,
  applicationId: string,
  moduleId: string,
  options: {
    artifacts?: boolean;
    locale?: 'zh-CN' | 'en-US' | undefined;
    signal?: AbortSignal | undefined;
  } = {},
) {
  options.signal?.throwIfAborted();
  const before = await workspace.snapshot();
  const loaded = new Map<string, ReturnType<OntologyWorkspaceAccess['readFile']>>();
  const readOnce = (fileId: string) => {
    let read = loaded.get(fileId);
    if (!read) {
      read = workspace.readFile(fileId);
      loaded.set(fileId, read);
    }
    return read;
  };
  const ontologyFiles = before.files.filter(
    (file) =>
      file.fileType === 'ontology' && (!file.remoteModuleId || file.remoteModuleId === moduleId),
  );
  if (workspace.readFiles && ontologyFiles.length) {
    const batch = await workspace.readFiles(ontologyFiles.map((file) => file.fileId));
    for (const file of ontologyFiles) {
      const matches = batch.filter((item) => item.fileId === file.fileId);
      if (matches.length !== 1)
        throw new Error('Ontology source batch identities are incomplete or ambiguous.');
      loaded.set(file.fileId, Promise.resolve(matches[0]!));
    }
  }
  const reads = await Promise.all(
    ontologyFiles.map(async (file) => {
      const read = await readOnce(file.fileId);
      const content = parsed(read.content);
      const scope = isRecord(content) && isRecord(content.scope) ? content.scope : undefined;
      const nativeModule = file.remoteModuleId ?? read.moduleId ?? scope?.moduleId;
      if (file.remoteModuleId && read.moduleId && file.remoteModuleId !== read.moduleId)
        throw new Error(`Ontology native module changed for ${file.fileId}.`);
      if (typeof nativeModule !== 'string' || !nativeModule)
        throw new Error(`Ontology module identity is unavailable for ${file.fileId}.`);
      if (nativeModule !== moduleId) return undefined;
      if (scope && scope.applicationId !== applicationId)
        throw new Error(`Ontology application identity differs for ${file.fileId}.`);
      if (scope && typeof scope.moduleId === 'string' && scope.moduleId !== nativeModule)
        throw new Error(
          `Ontology declared scope differs from its native module for ${file.fileId}.`,
        );
      return {
        fileId: file.fileId,
        name: file.name,
        group:
          isRecord(content) && typeof content['x-ontology-group'] === 'string'
            ? content['x-ontology-group']
            : '',
        definition: content,
      } satisfies OntologyValidationSource;
    }),
  );
  const sources = reads.filter((source): source is NonNullable<typeof source> => Boolean(source));
  if (!sources.length)
    throw new Error('No complete ontology sources are available in this module.');
  const report = validateOntologySources(sources, { locale: options.locale });
  const external = options.artifacts
    ? await validateOntologyArtifacts(sources, {
        files: before.files,
        readFile: async (fileId) => (await readOnce(fileId)).content,
        locale: options.locale,
      })
    : undefined;
  options.signal?.throwIfAborted();
  const after = await workspace.snapshot();
  const selected = new Set([
    ...ontologyFiles.map((file) => file.fileId),
    ...(external?.checkedFileIds ?? []),
  ]);
  const signature = (files: OntologyArtifactFile[]) =>
    canonicalJson(
      files
        .map((file) => ({
          fileId: file.fileId,
          fileType: file.fileType,
          remoteId: file.remoteId,
          runtimeId: file.runtimeId,
          remoteModuleId: file.remoteModuleId,
          remoteContentRevision: selected.has(file.fileId) ? file.remoteContentRevision : undefined,
          // Downloading a clean baseline changes cache state, not the document being checked.
          localRevision:
            !selected.has(file.fileId) ||
            (file.remoteContentRevision &&
              ['clean', 'metadata-only'].includes(file.syncStatus ?? ''))
              ? undefined
              : file.localRevision,
        }))
        .sort((a, b) => a.fileId.localeCompare(b.fileId)),
    );
  if (
    before.generation !== after.generation ||
    before.revision !== after.revision ||
    signature(before.files) !== signature(after.files)
  )
    throw new Error('Workspace identity or source versions changed during ontology checking.');
  const draftRevisions: Record<string, number> = {};
  for (const source of sources) {
    const definition = source.definition;
    if (
      isRecord(definition) &&
      isRecord(definition.version) &&
      Number.isSafeInteger(definition.version.number) &&
      Number(definition.version.number) >= 0
    )
      draftRevisions[source.group] = Number(definition.version.number);
  }
  const diagnostics = [...report.diagnostics, ...(external?.diagnostics ?? [])];
  return {
    ...report,
    generation: before.generation,
    draftRevisions,
    inputHash: sha256Hex(
      canonicalJson({
        rulesVersion: report.rulesVersion,
        generation: before.generation,
        sources,
        ...(external ? { artifactVersions: signature(before.files) } : {}),
      }),
    ),
    diagnostics,
    artifactCheck: external ? ('workspace' as const) : ('not-requested' as const),
  };
}
