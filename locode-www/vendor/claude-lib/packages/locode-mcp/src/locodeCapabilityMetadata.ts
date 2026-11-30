import type { RuntimeTool } from '@local/claude-code-agent-runtime/browser';
import { SAVED_ARTIFACT_PUBLICATION_DOC_TYPES } from './artifactPublication.js';
import {
  isProjectVersionWriteTool,
  LOCODE_FILE_VERSION_RESTORE_TOOL_NAME,
} from './projectVersionTools.js';
import {
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_FLOW_LAYOUT_TOOL_NAME,
  LOCODE_FLOW_BUILD_APPROVAL_FRAGMENT_TOOL_NAME,
  LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  LOCODE_INTERNAL_TOOLS,
  LOCODE_TOOL_NAME_REGISTRY,
  resolveLegacyLocodeToolName,
} from './toolDefinitions.js';

type LocodeToolEffects = NonNullable<RuntimeTool['effects']>;

export interface LocodeCapabilityMetadata {
  readonly logicalId: string;
  /** Application selection contract only; it does not grant access to any application. */
  readonly scope: 'application' | 'application-independent';
  /** Conservative possible effects; input-dependent previews are classified at execution time. */
  readonly effects: Readonly<{
    workspace: LocodeToolEffects['workspace'];
    external: NonNullable<LocodeToolEffects['external']>;
    observationMode: 'always' | 'input-dependent' | 'never';
  }>;
}

const definitionsByName = new Map(LOCODE_INTERNAL_TOOLS.map((tool) => [tool.name, tool]));
const logicalIdsByName = new Map(
  LOCODE_TOOL_NAME_REGISTRY.map((tool) => [tool.legacyName, tool.logicalId]),
);

/** Metadata for the existing canonical definitions, not a second tool registration mechanism. */
export const LOCODE_CAPABILITY_METADATA: readonly LocodeCapabilityMetadata[] = Object.freeze(
  LOCODE_INTERNAL_TOOLS.map((definition) => {
    const effects = locodeToolEffects(definition.name);
    return Object.freeze({
      logicalId: logicalIdsByName.get(definition.name)!,
      scope: Object.hasOwn(definition.inputSchema.properties ?? {}, 'applicationId')
        ? ('application' as const)
        : ('application-independent' as const),
      effects: Object.freeze({
        workspace: effects.workspace,
        external: effects.external ?? 'none',
        observationMode: effects.observationOnly
          ? ('input-dependent' as const)
          : effects.workspace === 'write' || effects.external === 'write'
            ? ('never' as const)
            : ('always' as const),
      }),
    });
  }),
);

const metadataByLogicalId = new Map(
  LOCODE_CAPABILITY_METADATA.map((metadata) => [metadata.logicalId, metadata]),
);

/** Accept either registered internal names or their existing stdio wire names. */
export function getLocodeCapabilityMetadata(name: string): LocodeCapabilityMetadata | undefined {
  const logicalId = logicalIdsByName.get(resolveLegacyLocodeToolName(name));
  return logicalId ? metadataByLogicalId.get(logicalId) : undefined;
}

/** Shared execution classification. Metadata and discovery never replace input/auth checks. */
export function locodeToolEffects(name: string): LocodeToolEffects {
  name = resolveLegacyLocodeToolName(name);
  if (!definitionsByName.has(name)) throw new Error(`Unknown Locode capability: ${name}`);
  if (isProjectVersionWriteTool(name))
    return {
      workspace: 'none',
      external: 'write',
      observationOnly: (input) =>
        isRecord(input) && (input.confirmWrite === undefined || input.confirmWrite === false),
    };
  if (name === LOCODE_FILE_VERSION_RESTORE_TOOL_NAME)
    return { workspace: 'none', external: 'write' };
  if (
    name === LOCODE_FLOW_LAYOUT_TOOL_NAME ||
    name === LOCODE_FLOW_BUILD_APPROVAL_FRAGMENT_TOOL_NAME
  )
    return { workspace: 'none', external: 'none' };
  if (name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME)
    return {
      workspace: 'none',
      external: 'write',
      observationOnly: (input) =>
        isRecord(input) &&
        typeof input.stageId === 'string' &&
        !!input.stageId.trim() &&
        (input.confirmResolve === undefined || input.confirmResolve === false),
    };

  if (name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)
    return {
      workspace: 'none',
      external: 'write',
      observationOnly: (input) =>
        isRecord(input) &&
        typeof input.fileId === 'string' &&
        !!input.fileId.trim() &&
        SAVED_ARTIFACT_PUBLICATION_DOC_TYPES.some((docType) => docType === input.docType) &&
        (input.confirmPublish === undefined || input.confirmPublish === false),
    };
  const pathRead = supportsWorkspaceArtifactPaths(name);
  const externalWrite =
    name === LOCODE_ARTIFACT_STAGE_TOOL_NAME ||
    name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
    name === LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME ||
    name === LOCODE_DB_REVERT_TABLE_TOOL_NAME ||
    name === LOCODE_DB_SYNC_METADATA_TOOL_NAME ||
    /__(stage|commit|save|delete|insert|update|publish|run|execute|create|revoke)(?:_|$)/.test(
      name,
    );
  return {
    workspace: pathRead ? 'read' : 'none',
    external: externalWrite ? 'write' : 'read',
  };
}

export function supportsWorkspaceArtifactPaths(name: string): boolean {
  name = resolveLegacyLocodeToolName(name);
  return [
    LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    LOCODE_ARTIFACT_DIFF_TOOL_NAME,
    LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  ].includes(name);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
