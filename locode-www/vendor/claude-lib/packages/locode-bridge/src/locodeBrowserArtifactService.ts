import {
  LocodeArtifactService,
  type LocodeArtifactServiceOptions,
  type StageRepository,
} from '@local/claude-code-agent-locode-mcp/browser';
import type { LocodeAgentContext } from './plugin.js';
import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';

interface NativeBrowserScope {
  signal: AbortSignal;
  assertActive(): void;
}

export function readLocodeAccessToken(): string | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  try {
    const cache = JSON.parse(localStorage.getItem('locode2_store') || '{}') as {
      accessToken?: unknown;
    };
    return typeof cache.accessToken === 'string' && cache.accessToken.trim()
      ? cache.accessToken.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

export function resolveBrowserLocodeApiPrefix(): string {
  const configured = (
    import.meta as ImportMeta & {
      env?: { VITE_LOCODE_API_PREFIX?: string };
    }
  ).env?.VITE_LOCODE_API_PREFIX;
  if (configured?.trim()) return configured.trim();
  if (typeof window === 'undefined') return '/apis/locode';
  const hostname = window.location.hostname;
  return ['localhost', '127.0.0.1', '::1'].includes(hostname) ? '/apis/locode' : '/locode2/api';
}

/** The same authenticated native service is used by chat and the model-free workbench. */
export function createLocodeBrowserArtifactService(
  context: LocodeAgentContext,
  stageRepository: StageRepository,
  researchSourceFactory?: LocodeArtifactServiceOptions['researchSourceFactory'],
  scope?: NativeBrowserScope,
  workspace?: { projectId: string; vfs: VirtualFileSystemAdapter },
): LocodeArtifactService {
  if (!context.applicationId) throw new Error('Select an application before reading its plan.');
  const nativeFetch =
    typeof window !== 'undefined' && typeof window.fetch === 'function'
      ? window.fetch.bind(window)
      : undefined;
  if (scope && !nativeFetch) throw new Error('The scoped browser transport is unavailable.');
  const fetchImpl: typeof fetch | undefined =
    scope && nativeFetch
      ? (input, init) => {
          // Shared commitStage awaits its repository before dispatch. Fence at the real transport
          // boundary as well as in the controller, so a retired owner cannot dispatch later.
          scope.signal.throwIfAborted();
          scope.assertActive();
          return nativeFetch(input, {
            ...init,
            signal: init?.signal ? AbortSignal.any([scope.signal, init.signal]) : scope.signal,
          });
        }
      : nativeFetch;
  return new LocodeArtifactService({
    applicationId: context.applicationId,
    ...(context.moduleId ? { moduleId: context.moduleId } : {}),
    baseUrl:
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : undefined,
    apiPrefix: resolveBrowserLocodeApiPrefix(),
    authToken: readLocodeAccessToken(),
    fetchImpl,
    credentials: 'include',
    stageRepository,
    ...(workspace ? { ontologyWorkspace: ontologyWorkspaceAccess(workspace, scope) } : {}),
    ...(researchSourceFactory ? { researchSourceFactory } : {}),
  });
}

/** Share the host's synchronized index and lazy content cache; never fetch a second manifest. */
function ontologyWorkspaceAccess(
  {
    projectId,
    vfs,
  }: {
    projectId: string;
    vfs: VirtualFileSystemAdapter;
  },
  scope?: NativeBrowserScope,
): NonNullable<LocodeArtifactServiceOptions['ontologyWorkspace']> {
  const assertActive = () => {
    scope?.signal.throwIfAborted();
    scope?.assertActive();
  };
  const nodes = async () => {
    assertActive();
    await vfs.initialize(projectId);
    const result = vfs.getSnapshot
      ? (await vfs.getSnapshot(projectId)).nodes
      : await vfs.listTree(projectId);
    assertActive();
    return result;
  };
  return {
    snapshot: async () => {
      assertActive();
      const generation = vfs.captureReadyProjectGeneration
        ? await vfs.captureReadyProjectGeneration(projectId)
        : vfs.captureProjectGeneration?.(projectId);
      if (!generation) throw new Error('The workspace project generation is unavailable.');
      assertActive();
      return {
        generation,
        files: (await nodes())
          .filter((node) => node.type === 'file' && node.syncStatus !== 'recovery')
          .map((node) => ({
            fileId: node.remoteId ?? node.id,
            fileType: node.fileType ?? '',
            name: node.displayName ?? node.name,
            ...(node.remoteId ? { remoteId: node.remoteId, runtimeId: node.remoteId } : {}),
            ...(node.remoteModuleId ? { remoteModuleId: node.remoteModuleId } : {}),
            ...(node.syncStatus ? { syncStatus: node.syncStatus } : {}),
            ...(node.localRevision !== undefined ? { localRevision: node.localRevision } : {}),
            ...(node.remoteContentRevision
              ? { remoteContentRevision: node.remoteContentRevision }
              : {}),
          })),
      };
    },
    readFile: async (fileId) => {
      assertActive();
      const matches = (await nodes()).filter(
        (node) => node.type === 'file' && (node.remoteId ?? node.id) === fileId,
      );
      if (matches.length !== 1)
        throw new Error('The workspace artifact identity is unavailable or ambiguous.');
      const content = vfs.readFileVersioned
        ? (await vfs.readFileVersioned(projectId, matches[0]!.id)).content
        : await vfs.readFile(projectId, matches[0]!.id);
      assertActive();
      let definition: unknown = content;
      if (typeof content === 'string') {
        try {
          definition = JSON.parse(content);
        } catch {
          /* Markdown and malformed drafts remain original text. */
        }
      }
      const scope =
        definition && typeof definition === 'object' && 'scope' in definition
          ? definition.scope
          : undefined;
      const declaredModule =
        scope &&
        typeof scope === 'object' &&
        'moduleId' in scope &&
        typeof scope.moduleId === 'string'
          ? scope.moduleId
          : undefined;
      const moduleId = matches[0]!.remoteModuleId ?? declaredModule;
      if (declaredModule && moduleId !== declaredModule)
        throw new Error('The ontology declared scope differs from its native workspace module.');
      return { content, ...(moduleId ? { moduleId } : {}) };
    },
  };
}
