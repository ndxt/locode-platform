import {
  ResearchSourceError,
  type ResearchSourceScope,
  type ResearchSourceService,
} from '@local/claude-code-agent-runtime/core';
import {
  createNodeResearchSourceService,
  RuntimeWebFetchClient,
  type NodeResearchSourceOptions,
} from '@local/claude-code-agent-runtime/node';
import { resolveLocodeAuthFromEnv } from './client.js';
import { createLocodeResearchRuntimeSearchProvider } from './researchRuntimeClient.js';
import {
  createLocodeResearchPlatformFileReader,
  type LocodeResearchPlatformBackendOptions,
} from './researchPlatformFiles.js';

export interface LocodeResearchSourceServiceOptions extends NodeResearchSourceOptions {
  /** Uses native file metadata/download ACLs with the host's existing platform credential. */
  platformBackend?: LocodeResearchPlatformBackendOptions;
}

/** Node-only stdio assembly. It never creates a model adapter or infers an artifact root. */
export function createLocodeResearchSourceService(
  options: LocodeResearchSourceServiceOptions,
): ResearchSourceService {
  if (options.platformBackend && options.platformFileReader) {
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Configure one authorized platform file reader.',
    );
  }
  const { platformBackend, ...serviceOptions } = options;
  return createNodeResearchSourceService({
    ...serviceOptions,
    ...(platformBackend
      ? { platformFileReader: createLocodeResearchPlatformFileReader(platformBackend) }
      : {}),
  });
}

/** Reuses existing fetch budgets and platform credentials, never model or artifact-root settings. */
export function createLocodeResearchSourceServiceFromEnv(
  scope: ResearchSourceScope,
  providers: Omit<LocodeResearchSourceServiceOptions, 'scope'> = {},
  env: Record<string, string | undefined> = process.env,
): ResearchSourceService {
  const auth =
    !providers.platformBackend && !providers.platformFileReader
      ? resolveLocodeAuthFromEnv(env)
      : undefined;
  const baseUrl = env.LOCODE_BASE_URL?.trim();
  const apiPrefix = env.LOCODE_API_PREFIX?.trim();
  const localRoot = providers.localRoot ?? env.LOCODE_MCP_RESEARCH_ROOT?.trim();
  const platformBackend =
    providers.platformBackend ??
    (!providers.platformFileReader && auth && baseUrl
      ? { baseUrl, auth, ...(apiPrefix ? { apiPrefix } : {}) }
      : undefined);
  const webFetch = !providers.fetchService
    ? new RuntimeWebFetchClient({
        persistBinaryContent: false,
        options: {
          enabled: true,
          timeoutMs: researchBudgetFromEnv(env, 'WEB_FETCH_TIMEOUT_MS'),
          maxContentBytes: researchBudgetFromEnv(env, 'WEB_FETCH_MAX_BYTES'),
          maxMarkdownChars: researchBudgetFromEnv(env, 'WEB_FETCH_MAX_MARKDOWN_CHARS'),
        },
      })
    : undefined;
  const runtimeEndpoint = env.LOCODE_RESEARCH_RUNTIME_URL?.trim();
  const searchProvider =
    providers.searchProvider ??
    (runtimeEndpoint
      ? createLocodeResearchRuntimeSearchProvider({
          endpoint: runtimeEndpoint,
          auth: platformBackend?.auth ?? auth ?? resolveLocodeAuthFromEnv(env),
        })
      : undefined);
  return createLocodeResearchSourceService({
    ...providers,
    scope,
    ...(localRoot ? { localRoot } : {}),
    ...(platformBackend ? { platformBackend } : {}),
    ...(searchProvider ? { searchProvider } : {}),
    ...(webFetch
      ? {
          fetchService: webFetch,
          readFetchedDocument:
            providers.readFetchedDocument ??
            (async ({ result, maxBytes, signal }) => {
              signal?.throwIfAborted();
              return {
                bytes: webFetch.readFetchedBytes(result, maxBytes),
                name: new URL(result.finalUrl).pathname.split('/').at(-1) || 'web-material',
                mimeType: result.contentType.split(';')[0]?.trim(),
              };
            }),
        }
      : {}),
  });
}

function researchBudgetFromEnv(
  env: Record<string, string | undefined>,
  key: string,
): number | undefined {
  const value = env[key]?.trim();
  if (!value) return undefined;
  const budget = Number(value);
  if (!Number.isSafeInteger(budget) || budget < 1) {
    throw new ResearchSourceError('RESEARCH_INPUT_INVALID', `${key} must be a positive integer.`);
  }
  return budget;
}
