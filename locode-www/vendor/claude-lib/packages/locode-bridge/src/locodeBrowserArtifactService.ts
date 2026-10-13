import {
  LocodeArtifactService,
  type LocodeArtifactServiceOptions,
  type StageRepository,
} from '@local/claude-code-agent-locode-mcp/browser';
import type { LocodeAgentContext } from './plugin.js';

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
    ...(researchSourceFactory ? { researchSourceFactory } : {}),
  });
}
