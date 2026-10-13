import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { lstat, open, realpath } from 'node:fs/promises';
import { isIP } from 'node:net';
import { basename, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import {
  DEFAULT_RESEARCH_PAGE_CHARS,
  MAX_RESEARCH_PAGE_CHARS,
  ResearchSourceError,
  ResearchSourceCatalog,
  parseResearchPublicUrl as parsePublicUrl,
  isPublicResearchAddress as isPublicAddress,
  type ResearchDocumentInput,
  type ResearchSearchInput,
  type ResearchSearchProviderResult,
  type ResearchSearchResult,
  type ResearchSourcePage,
  type ResearchSourceReadInput,
  type ResearchSourceReceipt,
  type ResearchSourceRedirect,
  type ResearchSourceScope,
  type ResearchSourceService,
  type ResearchSourceStorage,
  type RuntimeWebFetchService,
  type WebFetchResult,
  type WebSearchSource,
} from '@local/claude-code-agent-core';
import { extractAttachmentText } from './attachmentExtractors.js';

type FetchedContent = Extract<WebFetchResult, { type: 'content' }>;

export interface ResearchDocumentBytes {
  bytes: Uint8Array;
  name: string;
  mimeType?: string;
}

export type ResearchPlatformFileReader = (input: {
  fileId: string;
  scope: Readonly<ResearchSourceScope>;
  maxBytes: number;
  signal?: AbortSignal;
}) => Promise<ResearchDocumentBytes>;

export type ResearchFetchedDocumentReader = (input: {
  result: FetchedContent;
  scope: Readonly<ResearchSourceScope>;
  maxBytes: number;
  signal?: AbortSignal;
}) => Promise<ResearchDocumentBytes>;

export type ResearchSearchProvider = (input: {
  query: string;
  maxResults: number;
  domains?: string[];
  scope: Readonly<ResearchSourceScope>;
  signal?: AbortSignal;
}) => Promise<ResearchSearchProviderResult>;

export interface NodeResearchSourceOptions {
  /** Trusted host identity; never populate it from a tool's argument object. */
  scope: ResearchSourceScope;
  /** Host metadata storage; receipts and full content survive reconstruction when supplied. */
  storage?: ResearchSourceStorage;
  /** Independent, explicitly authorized materials directory. No artifact-root fallback. */
  localRoot?: string;
  platformFileReader?: ResearchPlatformFileReader;
  fetchService?: Pick<RuntimeWebFetchService, 'fetch'>;
  /** Reads bytes owned by the fetcher, not a public path argument. */
  readFetchedDocument?: ResearchFetchedDocumentReader;
  /** Reuses the host's already configured search/model service. */
  searchProvider?: ResearchSearchProvider;
  network?: {
    allowedHosts?: string[];
    resolveHost?: (hostname: string) => Promise<string[]>;
  };
  maxInputBytes?: number;
  maxStoredChars?: number;
  maxSources?: number;
  maxPageChars?: number;
}

const MAX_INPUT_BYTES = 50 * 1024 * 1024;
const LOCAL_EXTENSIONS = new Set([
  '.doc',
  '.docx',
  '.pdf',
  '.txt',
  '.text',
  '.md',
  '.csv',
  '.json',
  '.xml',
  '.yaml',
  '.yml',
  '.html',
  '.htm',
]);

export function createNodeResearchSourceService(
  options: NodeResearchSourceOptions,
): ResearchSourceService {
  return new NodeResearchSourceService(options);
}

export class NodeResearchSourceService implements ResearchSourceService {
  private readonly scope: Readonly<ResearchSourceScope>;
  private readonly catalog: ResearchSourceCatalog;
  private readonly maxInputBytes: number;
  private readonly maxPageChars: number;
  private readonly options: NodeResearchSourceOptions;

  constructor(options: NodeResearchSourceOptions) {
    if (
      !options.scope ||
      Object.values(options.scope).some((value) => typeof value !== 'string' || !value.trim()) ||
      !options.scope.applicationId ||
      !options.scope.topUnit ||
      !options.scope.sessionId
    ) {
      throw new ResearchSourceError(
        'RESEARCH_SCOPE_INVALID',
        'Research requires a trusted application, tenant and session scope.',
      );
    }
    this.scope = Object.freeze({
      applicationId: options.scope.applicationId,
      topUnit: options.scope.topUnit,
      sessionId: options.scope.sessionId,
      ownerFingerprint: options.scope.ownerFingerprint,
    });
    this.options = {
      ...options,
      scope: this.scope,
      ...(options.network
        ? {
            network: {
              ...options.network,
              ...(options.network.allowedHosts
                ? { allowedHosts: [...options.network.allowedHosts] }
                : {}),
            },
          }
        : {}),
    };
    this.maxInputBytes = positiveBudget(options.maxInputBytes, MAX_INPUT_BYTES, 'input bytes');
    this.maxPageChars = positiveBudget(
      options.maxPageChars,
      DEFAULT_RESEARCH_PAGE_CHARS,
      'page characters',
    );
    if (this.maxPageChars > MAX_RESEARCH_PAGE_CHARS) {
      throw new ResearchSourceError(
        'RESEARCH_INPUT_INVALID',
        'Research page budget exceeds its maximum.',
      );
    }
    this.catalog = new ResearchSourceCatalog({
      scope: this.scope,
      ...(options.storage ? { storage: options.storage } : {}),
      hashText: (text) => `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`,
      createId: () => `research_${randomUUID()}`,
      maxSources: positiveBudget(options.maxSources, 100, 'source count'),
      maxStoredChars: positiveBudget(options.maxStoredChars, 5_000_000, 'stored characters'),
      maxPageChars: this.maxPageChars,
    });
  }

  async extract(
    input: ResearchDocumentInput,
    signal?: AbortSignal,
  ): Promise<ResearchSourceReceipt> {
    signal?.throwIfAborted();
    if (input.kind === 'text') {
      if (typeof input.text !== 'string') throw invalidInput('Research text is required.');
      this.assertBytes(Buffer.byteLength(input.text, 'utf8'));
      return this.storeSource(
        input.text,
        {
          kind: 'text',
          origin: 'input',
          title: input.title?.trim() || 'User material',
        },
        signal,
      );
    }
    if (input.kind === 'attachment') {
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        'This Node host has no configured browser session attachment reader.',
      );
    }
    let material: ResearchDocumentBytes;
    let uri: string | undefined;
    if (input.kind === 'upload') {
      material = input;
    } else if (input.kind === 'local') {
      material = await this.readLocalMaterial(input.path, signal);
      uri = `locode-research-local://material/${encodeURIComponent(input.path.replace(/\\/g, '/'))}`;
    } else if (input.kind === 'platform-file') {
      if (typeof input.fileId !== 'string' || !input.fileId.trim())
        throw invalidInput('Platform file ID is required.');
      if (!this.options.platformFileReader) {
        throw new ResearchSourceError(
          'RESEARCH_FILE_UNAVAILABLE',
          'No authorized platform file reader is configured.',
        );
      }
      try {
        material = await this.options.platformFileReader({
          fileId: input.fileId,
          scope: this.scope,
          maxBytes: this.maxInputBytes,
          ...(signal ? { signal } : {}),
        });
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof ResearchSourceError) throw error;
        throw new ResearchSourceError(
          'RESEARCH_FILE_UNAVAILABLE',
          `Authorized platform file read failed: ${errorMessage(error)}`,
        );
      }
      uri = `locode-file://file/${encodeURIComponent(input.fileId)}`;
    } else {
      throw invalidInput('Unsupported research document input.');
    }
    const text = await this.extractMaterial(material, signal);
    return this.storeSource(
      text,
      {
        kind: 'document',
        origin: input.kind,
        title: material.name,
        ...(uri ? { uri } : {}),
        ...(material.mimeType ? { mimeType: material.mimeType } : {}),
      },
      signal,
    );
  }

  async read(input: ResearchSourceReadInput, signal?: AbortSignal): Promise<ResearchSourcePage> {
    signal?.throwIfAborted();
    return this.catalog.read(input, signal);
  }

  async fetch(
    input: { url: string },
    signal?: AbortSignal,
  ): Promise<ResearchSourceReceipt | ResearchSourceRedirect> {
    signal?.throwIfAborted();
    if (!this.options.fetchService) {
      throw new ResearchSourceError(
        'RESEARCH_FETCH_UNAVAILABLE',
        'No configured research fetch service is available.',
      );
    }
    const url = await this.validateNetworkUrl(input.url, signal);
    let result: WebFetchResult;
    try {
      result = await this.options.fetchService.fetch(url.toString());
    } catch (error) {
      signal?.throwIfAborted();
      throw new ResearchSourceError(
        'RESEARCH_FETCH_FAILED',
        `Research fetch failed: ${errorMessage(error)}`,
        true,
      );
    }
    signal?.throwIfAborted();
    if (result.type === 'redirect') {
      const target = await this.validateNetworkUrl(result.redirectUrl, signal);
      if (result.originalUrl !== url.toString())
        throw invalidInput('Fetcher returned a different requested URL.');
      return {
        type: 'redirect',
        originalUrl: url.toString(),
        redirectUrl: target.toString(),
        status: result.status,
        requiresExplicitFollow: true,
      };
    }
    const finalUrl = await this.validateNetworkUrl(result.finalUrl, signal);
    if (result.url !== url.toString() || finalUrl.hostname !== url.hostname) {
      throw new ResearchSourceError(
        'RESEARCH_FETCH_BLOCKED',
        'Fetcher must return cross-host redirects before following them.',
      );
    }
    if (!Number.isInteger(result.status) || result.status < 200 || result.status >= 300) {
      throw new ResearchSourceError(
        'RESEARCH_FETCH_FAILED',
        'Research fetch did not return a successful HTTP status.',
        result.status >= 500,
      );
    }
    if (!Number.isFinite(result.bytes) || result.bytes < 0)
      throw invalidInput('Fetcher returned an invalid byte count.');
    this.assertBytes(result.bytes);
    let text: string;
    const contentType = result.contentType.split(';')[0]!.trim().toLowerCase();
    const filename = basename(finalUrl.pathname) || 'web-material';
    const document = isDocumentType(contentType, filename);
    if (document) {
      if (!this.options.readFetchedDocument) {
        throw new ResearchSourceError(
          'RESEARCH_FETCH_UNSUPPORTED',
          'Document fetch requires a trusted reader for the fetcher-owned bytes.',
        );
      }
      text = await this.extractMaterial(
        await this.options.readFetchedDocument({
          result,
          scope: this.scope,
          maxBytes: this.maxInputBytes,
          ...(signal ? { signal } : {}),
        }),
        signal,
      );
    } else {
      if (
        contentType &&
        !contentType.startsWith('text/') &&
        !/json|xml|html|markdown/.test(contentType)
      ) {
        throw new ResearchSourceError(
          'RESEARCH_FETCH_UNSUPPORTED',
          'Fetched binary material is not a supported document.',
        );
      }
      text = result.markdown;
    }
    return this.storeSource(
      text,
      {
        kind: 'web',
        origin: 'web',
        title: filename,
        uri: finalUrl.toString(),
        originalUrl: url.toString(),
        finalUrl: finalUrl.toString(),
        ...(contentType ? { mimeType: contentType } : {}),
      },
      signal,
    );
  }

  async search(input: ResearchSearchInput, signal?: AbortSignal): Promise<ResearchSearchResult> {
    signal?.throwIfAborted();
    const query = typeof input.query === 'string' ? input.query.trim() : '';
    if (!query || query.length > 4_000)
      throw invalidInput('Research query must contain 1 to 4000 characters.');
    const maxResults = Math.min(positiveBudget(input.maxResults, 10, 'search results'), 25);
    if (input.domains !== undefined && !Array.isArray(input.domains))
      throw invalidInput('Research domains must be an array of hostnames.');
    const domains = input.domains?.map((domain) => normalizeDomain(domain));
    if (domains && (domains.length === 0 || domains.length > 10))
      throw invalidInput('Research domains must contain 1 to 10 hostnames.');
    const provider = this.options.searchProvider;
    if (!provider) {
      return {
        status: 'not_configured',
        query,
        sources: [],
        reason: 'No configured research search provider is available.',
      };
    }
    try {
      const result = await provider({
        query,
        maxResults,
        scope: this.scope,
        ...(domains ? { domains } : {}),
        ...(signal ? { signal } : {}),
      });
      signal?.throwIfAborted();
      if (result.status === 'unsupported' || result.status === 'not_configured') {
        return { status: result.status, query, sources: [], reason: result.reason };
      }
      if (result.status !== 'ok' || !Array.isArray(result.sources))
        throw new Error('Search provider returned an invalid result.');
      const seen = new Set<string>();
      const sources = result.sources
        .filter((source) => {
          if (!source || typeof source.url !== 'string' || seen.has(source.url)) return false;
          let url: URL;
          try {
            url = parsePublicUrl(source.url);
          } catch {
            return false;
          }
          if (
            domains &&
            !domains.some(
              (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
            )
          )
            return false;
          seen.add(source.url);
          return true;
        })
        .slice(0, maxResults)
        .map(projectSearchSource);
      return { status: sources.length ? 'ok' : 'empty', query, sources };
    } catch (error) {
      signal?.throwIfAborted();
      return {
        status: 'failed',
        query,
        sources: [],
        error: {
          code: 'RESEARCH_SEARCH_FAILED',
          message: `Research search failed: ${errorMessage(error)}`,
          retryable: error instanceof ResearchSourceError ? error.retryable : true,
        },
      };
    }
  }

  private async extractMaterial(
    material: ResearchDocumentBytes,
    signal?: AbortSignal,
  ): Promise<string> {
    signal?.throwIfAborted();
    if (
      !(material.bytes instanceof Uint8Array) ||
      typeof material.name !== 'string' ||
      !material.name.trim()
    ) {
      throw invalidInput('Research material requires bytes and a file name.');
    }
    this.assertBytes(material.bytes.byteLength);
    const result = await extractAttachmentText(
      Buffer.from(material.bytes),
      material.name,
      material.mimeType,
    );
    signal?.throwIfAborted();
    if (!result.extracted) {
      throw new ResearchSourceError(
        'RESEARCH_EXTRACTION_FAILED',
        result.error || 'Research material extraction failed.',
      );
    }
    if (!result.text.trim())
      throw new ResearchSourceError(
        'RESEARCH_EXTRACTION_EMPTY',
        'No text was extracted from the research material.',
      );
    return result.text;
  }

  private storeSource(
    rawText: string,
    metadata: Omit<
      ResearchSourceReceipt,
      'sourceId' | 'contentHash' | 'totalChars' | 'createdAt' | 'uri'
    > & { uri?: string },
    signal?: AbortSignal,
  ): Promise<ResearchSourceReceipt> {
    return this.catalog.store(rawText, metadata, signal);
  }

  private assertBytes(size: number): void {
    if (size > this.maxInputBytes)
      throw new ResearchSourceError(
        'RESEARCH_SOURCE_LIMIT',
        'Research material exceeds the configured byte limit.',
      );
  }

  private async readLocalMaterial(
    path: string,
    signal?: AbortSignal,
  ): Promise<ResearchDocumentBytes> {
    const configured = this.options.localRoot?.trim();
    if (!configured)
      throw new ResearchSourceError(
        'RESEARCH_LOCAL_DISABLED',
        'Local research materials require an explicitly configured research root.',
      );
    if (!isAbsolute(configured)) throw localError('Research root must be absolute.');
    const rootInfo = await lstat(configured).catch(() => undefined);
    if (!rootInfo?.isDirectory() || rootInfo.isSymbolicLink())
      throw localError('Research root must be an existing non-symlink directory.');
    const root = await realpath(configured).catch(() => undefined);
    if (!root) throw localError('Research root cannot be resolved.');
    if (
      typeof path !== 'string' ||
      !path.trim() ||
      isAbsolute(path) ||
      path.includes('\0') ||
      path.split(/[\\/]+/).includes('..')
    )
      throw localError('Material path must stay relative to the research root.');
    if (!LOCAL_EXTENSIONS.has(extname(path).toLowerCase()))
      throw localError('Unsupported local research material extension.');
    const candidate = resolve(root, path);
    assertInsideRoot(root, candidate);
    let current = root;
    for (const segment of relative(root, candidate).split(sep).filter(Boolean)) {
      current = resolve(current, segment);
      const info = await lstat(current).catch(() => undefined);
      if (!info || info.isSymbolicLink())
        throw localError('Material path must exist without symlink segments.');
    }
    const canonical = await realpath(candidate).catch(() => undefined);
    if (!canonical) throw localError('Research material does not exist.');
    assertInsideRoot(root, canonical);
    signal?.throwIfAborted();
    const file = await open(canonical, 'r').catch(() => undefined);
    if (!file) throw localError('Research material cannot be read.');
    try {
      const info = await file.stat();
      if (!info.isFile()) throw localError('Research material must be a regular file.');
      this.assertBytes(info.size);
      const bytes = new Uint8Array(await file.readFile());
      this.assertBytes(bytes.byteLength);
      signal?.throwIfAborted();
      return { bytes, name: basename(canonical) };
    } finally {
      await file.close();
    }
  }

  /** DNS preflight only; the trusted fetch service must enforce its actual-connection policy. */
  private async validateNetworkUrl(value: string, signal?: AbortSignal): Promise<URL> {
    const url = parsePublicUrl(value);
    const allowed = this.options.network?.allowedHosts;
    if (allowed && !allowed.some((host) => normalizeDomain(host) === url.hostname)) {
      throw new ResearchSourceError(
        'RESEARCH_FETCH_BLOCKED',
        'Research URL host is outside the configured allowlist.',
      );
    }
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const resolveHost =
      this.options.network?.resolveHost ??
      (async (host: string) =>
        (await lookup(host, { all: true, verbatim: true })).map((entry) => entry.address));
    let addresses: string[];
    try {
      addresses = isIP(hostname) ? [hostname] : await resolveHost(hostname);
    } catch (error) {
      signal?.throwIfAborted();
      throw new ResearchSourceError(
        'RESEARCH_FETCH_FAILED',
        `Research host lookup failed: ${errorMessage(error)}`,
        true,
      );
    }
    signal?.throwIfAborted();
    if (!addresses.length || addresses.some((address) => !isPublicAddress(address))) {
      throw new ResearchSourceError(
        'RESEARCH_FETCH_BLOCKED',
        'Research fetch requires a public network address.',
      );
    }
    return url;
  }
}

function positiveBudget(value: number | undefined, fallback: number, name: string): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < 1)
    throw invalidInput(`Research ${name} must be a positive integer.`);
  return result;
}

function invalidInput(message: string): ResearchSourceError {
  return new ResearchSourceError('RESEARCH_INPUT_INVALID', message);
}

function localError(message: string): ResearchSourceError {
  return new ResearchSourceError('RESEARCH_LOCAL_INVALID', message);
}

function assertInsideRoot(root: string, target: string): void {
  const path = relative(root, target);
  if (!path || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path))
    throw localError('Research material is outside its configured root.');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeDomain(domain: string): string {
  if (typeof domain !== 'string' || !/^[A-Za-z0-9.-]+$/.test(domain) || domain.includes('..'))
    throw invalidInput('Research domains must be hostnames.');
  return domain.toLowerCase();
}

function projectSearchSource(source: WebSearchSource): WebSearchSource {
  return {
    url: source.url,
    ...(typeof source.title === 'string' ? { title: source.title.slice(0, 512) } : {}),
    ...(typeof source.snippet === 'string' ? { snippet: source.snippet.slice(0, 2_000) } : {}),
    ...(typeof source.siteName === 'string' ? { siteName: source.siteName.slice(0, 128) } : {}),
    ...(Number.isSafeInteger(source.index) ? { index: source.index } : {}),
  };
}

function isDocumentType(mimeType: string, filename: string): boolean {
  return (
    [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ].includes(mimeType) || ['.pdf', '.doc', '.docx'].includes(extname(filename).toLowerCase())
  );
}
