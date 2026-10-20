import {
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_FILE_OPERATION_STAGE_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
} from '@local/claude-code-agent-locode-mcp/browser';
import type { RuntimeTool } from '@local/claude-code-agent-runtime/browser';
import type { LocodeRuntimeToolRegistryOptions } from './runtimeHost.js';

export function withUncertainArtifactWriteProtection(
  tool: RuntimeTool,
  options: LocodeRuntimeToolRegistryOptions,
): RuntimeTool {
  if (!options.locodeArtifactService) return tool;
  return {
    ...tool,
    async *execute(input, context) {
      if (tool.name !== 'TodoWrite' && tool.effects?.observationOnly?.(input) !== true) {
        try {
          await protectUncertainArtifactWrite(tool, input, context, options);
        } catch (error) {
          return { isError: true, content: error instanceof Error ? error.message : String(error) };
        }
      }
      return yield* tool.execute(input, context);
    },
  };
}

/** Match real file effects before inspecting the journal. No session/SOP metadata is read. */
export async function protectUncertainArtifactWrite(
  tool: RuntimeTool,
  input: unknown,
  context: Parameters<RuntimeTool['execute']>[1],
  options: LocodeRuntimeToolRegistryOptions,
): Promise<void> {
  const service = options.locodeArtifactService;
  if (!service) return;
  const value =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const paths = [...(tool.effects?.workspaceWriteTargets?.(input) ?? [])];
  const fileIds: string[] = [],
    nodeIds: string[] = [];
  let originalStageId: string | undefined;
  if (tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME) {
    for (const entry of Array.isArray(value.paths) ? value.paths : []) {
      if (typeof entry === 'string') paths.push(entry);
      else if (entry && typeof entry === 'object' && typeof entry.path === 'string')
        paths.push(entry.path);
    }
    for (const artifact of Array.isArray(value.artifacts) ? value.artifacts : [])
      if (artifact && typeof artifact === 'object' && typeof artifact.fileId === 'string')
        fileIds.push(artifact.fileId);
  }
  if (
    [LOCODE_ARTIFACT_COMMIT_TOOL_NAME, LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME].includes(tool.name)
  ) {
    if (typeof value.stageId !== 'string')
      throw new Error('Native stage identity is required before committing file targets.');
    const targets = await service.readStagedWriteTargets(value.stageId);
    fileIds.push(...targets.fileIds);
    paths.push(...targets.paths);
    nodeIds.push(...targets.nodeIds);
    originalStageId = value.stageId;
  }
  if (tool.name === LOCODE_FILE_OPERATION_STAGE_TOOL_NAME) {
    for (const operation of Array.isArray(value.operations) ? value.operations : []) {
      if (
        !operation ||
        typeof operation !== 'object' ||
        ['copy', 'mkdir'].includes(String(operation.action))
      )
        continue;
      if (typeof operation.path === 'string') paths.push(operation.path);
      if (typeof operation.nodeId === 'string') nodeIds.push(operation.nodeId);
    }
  }
  // Non-file business calls, chat and task registration never inspect native stages.
  if (!paths.length && !fileIds.length && !nodeIds.length) return;
  const workspace = options.writeWorkspace;
  const canonicalPaths: string[] = [];
  for (const path of new Set(paths)) {
    const canonical = await context.services.workspace.resolvePath(
      path,
      context.services.currentDirectory,
    );
    canonicalPaths.push(canonical);
    const nodeId = await workspace?.nodeIdForPath(canonical);
    if (nodeId) nodeIds.push(nodeId);
    if (options.resolveArtifactReference) {
      const source = await context.services.workspace.readTextWithMetadata(canonical);
      if (source.exists) {
        const reference = await options.resolveArtifactReference(canonical, source, false);
        if (reference?.fileId) fileIds.push(reference.fileId);
      }
    }
  }
  // Path operations include ancestor matching. Storage selects only unresolved
  // states in this application; completed stage history is never loaded.
  const scopes = await service.findUncertainFileWrites(paths.length ? {} : { fileIds, nodeIds });
  const normalize = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '');
  const overlaps = (a: string, b: string) => {
    a = normalize(a);
    b = normalize(b);
    return a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
  };
  for (const scope of scopes) {
    if (scope.stageId && scope.stageId === originalStageId) continue;
    let matched =
      scope.fileIds.some((id) => fileIds.includes(id)) ||
      scope.nodeIds.some((id) => nodeIds.includes(id));
    const scopePaths = [...scope.paths];
    if (workspace && canonicalPaths.length) {
      for (const id of scope.kind === 'file-operation' ? scope.nodeIds : []) {
        try {
          const path = await workspace.pathForFileId(id);
          if (path) scopePaths.push(path);
        } catch {
          /* Missing unrelated node mappings do not authorize or block other targets. */
        }
      }
      for (const id of scope.fileIds) {
        // An unavailable/foreign lookup cannot block an independent file.
        // Direct native identities above still protect the matching target.
        try {
          const path = await workspace.pathForArtifactId(id);
          if (path) scopePaths.push(path);
        } catch {
          /* No foreign-stage diagnostics or bodies are exposed. */
        }
      }
    }
    for (const path of scopePaths) {
      if (matched) break;
      const canonical = await context.services.workspace.resolvePath(
        path,
        context.services.workspace.cwd(),
      );
      matched = canonicalPaths.some((candidate) => overlaps(candidate, canonical));
    }
    if (matched)
      throw new Error(
        'NATIVE_WRITE_UNCERTAIN: A retained native write affects this target. Inspect its original receipt before overwriting it.',
      );
  }
}
