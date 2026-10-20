import {
  DEFAULT_RESEARCH_PAGE_CHARS,
  MAX_RESEARCH_PAGE_CHARS,
  ResearchSourceCatalog,
  ResearchSourceError,
  parseResearchPublicUrl as publicUrl,
  type ResearchDocumentInput,
  type ResearchSearchInput,
  type ResearchSearchProviderResult,
  type ResearchSearchResult,
  type ResearchSourceReadInput,
  type ResearchSourceReceipt,
  type ResearchSourceScope,
  type ResearchSourceService,
  type ResearchSourceStorage,
  type RuntimeAttachmentService,
  type RuntimeWebFetchService,
  type WebFetchResult,
} from '@local/claude-code-agent-runtime/browser';

export interface LocodeResearchDocumentBytes {
  bytes: Uint8Array;
  name: string;
  mimeType?: string;
}

export interface LocodeBrowserResearchSourceOptions {
  /** Trusted host identity; never populated from model tool arguments. */
  scope: ResearchSourceScope;
  storage?: ResearchSourceStorage;
  /** Reuses the host's session attachment service and configured server extractor. */
  attachmentService?: RuntimeAttachmentService;
  /** Reads the existing session's trusted owner metadata. Missing/unowned sessions are not claimed. */
  getSessionOwnerFingerprint?: () => Promise<string | undefined>;
  /** Reuses the configured host proxy. Network/DNS policy belongs to its server. */
  fetchService?: Pick<RuntimeWebFetchService, 'fetch'>;
  platformFileReader?: (input: {
    fileId: string;
    scope: Readonly<ResearchSourceScope>;
    maxBytes: number;
    signal?: AbortSignal;
  }) => Promise<LocodeResearchDocumentBytes>;
  /** Only fetcher-owned bytes; the existing markdown-only proxy cannot provide this. */
  readFetchedDocument?: (input: {
    result: Extract<WebFetchResult, { type: 'content' }>;
    scope: Readonly<ResearchSourceScope>;
    maxBytes: number;
    signal?: AbortSignal;
  }) => Promise<LocodeResearchDocumentBytes>;
  searchProvider?: (input: {
    query: string;
    maxResults: number;
    domains?: string[];
    scope: Readonly<ResearchSourceScope>;
    signal?: AbortSignal;
  }) => Promise<ResearchSearchProviderResult>;
  maxInputBytes?: number;
  maxStoredChars?: number;
  maxSources?: number;
  maxPageChars?: number;
}

export function createLocodeBrowserResearchSourceService(
  options: LocodeBrowserResearchSourceOptions,
): ResearchSourceService {
  return new LocodeBrowserResearchSourceService(options);
}

class LocodeBrowserResearchSourceService implements ResearchSourceService {
  private readonly scope: Readonly<ResearchSourceScope>;
  private readonly catalog: ResearchSourceCatalog;
  private readonly maxInputBytes: number;

  constructor(private readonly options: LocodeBrowserResearchSourceOptions) {
    this.scope = Object.freeze({ ...options.scope });
    this.maxInputBytes = budget(options.maxInputBytes, 50 * 1024 * 1024);
    const maxPageChars = budget(options.maxPageChars, DEFAULT_RESEARCH_PAGE_CHARS);
    if (maxPageChars > MAX_RESEARCH_PAGE_CHARS)
      throw invalid('Research page budget exceeds its maximum.');
    this.catalog = new ResearchSourceCatalog({
      scope: this.scope,
      ...(options.storage ? { storage: options.storage } : {}),
      hashText: sha256Text,
      createId: () => `research_${crypto.randomUUID()}`,
      maxSources: budget(options.maxSources, 100),
      maxStoredChars: budget(options.maxStoredChars, 5_000_000),
      maxPageChars,
    });
  }

  async extract(
    input: ResearchDocumentInput,
    signal?: AbortSignal,
  ): Promise<ResearchSourceReceipt> {
    signal?.throwIfAborted();
    if (input.kind === 'text') {
      if (typeof input.text !== 'string') throw invalid('Research text is required.');
      this.assertBytes(new TextEncoder().encode(input.text).byteLength);
      return this.catalog.store(
        input.text,
        { kind: 'text', origin: 'input', title: input.title?.trim() || 'User material' },
        signal,
      );
    }
    if (input.kind === 'local')
      throw new ResearchSourceError(
        'RESEARCH_LOCAL_DISABLED',
        'Browser research cannot read local filesystem paths. Select a session attachment or authorized platform file.',
      );
    if (input.kind === 'attachment') {
      if (typeof input.attachmentId !== 'string' || !input.attachmentId.trim())
        throw invalid('Attachment identity is required.');
      const attachment = await this.readAttachment(input.attachmentId, signal);
      return this.catalog.store(
        attachment.text,
        {
          kind: 'document',
          origin: 'attachment',
          title: attachment.name,
          uri: `locode-attachment://attachment/${encodeURIComponent(input.attachmentId)}`,
          ...(attachment.mimeType ? { mimeType: attachment.mimeType } : {}),
        },
        signal,
      );
    }
    let material: LocodeResearchDocumentBytes;
    if (input.kind === 'upload') material = input;
    else if (input.kind === 'platform-file') {
      if (typeof input.fileId !== 'string' || !input.fileId.trim())
        throw invalid('Platform file ID is required.');
      if (!this.options.platformFileReader)
        throw new ResearchSourceError(
          'RESEARCH_FILE_UNAVAILABLE',
          'No authorized platform file reader is configured.',
        );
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
          'Authorized platform file read failed.',
        );
      }
    } else throw invalid('Unsupported browser research input.');
    const text = await this.extractMaterial(material, signal);
    return this.catalog.store(
      text,
      {
        kind: 'document',
        origin: input.kind,
        title: material.name,
        ...(input.kind === 'platform-file'
          ? { uri: `locode-file://file/${encodeURIComponent(input.fileId)}` }
          : {}),
        ...(material.mimeType ? { mimeType: material.mimeType } : {}),
      },
      signal,
    );
  }

  read(input: ResearchSourceReadInput, signal?: AbortSignal) {
    return this.catalog.read(input, signal);
  }

  async fetch(input: { url: string }, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const service = this.options.fetchService;
    if (!service)
      throw new ResearchSourceError(
        'RESEARCH_FETCH_UNAVAILABLE',
        'No configured browser research fetch service is available.',
      );
    const url = publicUrl(input.url);
    let result: WebFetchResult;
    try {
      result = await service.fetch(url.toString(), signal);
    } catch {
      signal?.throwIfAborted();
      throw new ResearchSourceError(
        'RESEARCH_FETCH_FAILED',
        'Configured research fetch service failed.',
        true,
      );
    }
    signal?.throwIfAborted();
    if (result.type === 'redirect') {
      if (result.originalUrl !== url.toString())
        throw invalid('Fetcher returned a different requested URL.');
      return {
        type: 'redirect' as const,
        originalUrl: url.toString(),
        redirectUrl: publicUrl(result.redirectUrl).toString(),
        status: result.status,
        requiresExplicitFollow: true as const,
      };
    }
    const finalUrl = publicUrl(result.finalUrl);
    if (result.url !== url.toString() || finalUrl.hostname !== url.hostname)
      throw new ResearchSourceError(
        'RESEARCH_FETCH_BLOCKED',
        'Fetcher must report cross-host redirects before following them.',
      );
    if (!Number.isInteger(result.status) || result.status < 200 || result.status >= 300)
      throw new ResearchSourceError(
        'RESEARCH_FETCH_FAILED',
        'Research fetch did not return a successful HTTP status.',
      );
    this.assertBytes(result.bytes);
    const mimeType = result.contentType.split(';')[0]!.trim().toLowerCase();
    const name = finalUrl.pathname.split('/').at(-1) || 'web-material';
    let text: string;
    if (/\.(pdf|doc|docx)$/i.test(name) || /pdf|msword|wordprocessingml/.test(mimeType)) {
      if (!this.options.readFetchedDocument)
        throw new ResearchSourceError(
          'RESEARCH_FETCH_UNSUPPORTED',
          'The configured browser fetch proxy does not expose fetcher-owned document bytes.',
        );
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
      if (mimeType && !mimeType.startsWith('text/') && !/json|xml|html|markdown/.test(mimeType))
        throw new ResearchSourceError(
          'RESEARCH_FETCH_UNSUPPORTED',
          'Fetched binary material is not a supported document.',
        );
      text = result.markdown;
    }
    return this.catalog.store(
      text,
      {
        kind: 'web',
        origin: 'web',
        title: name,
        uri: finalUrl.toString(),
        originalUrl: url.toString(),
        finalUrl: finalUrl.toString(),
        ...(mimeType ? { mimeType } : {}),
      },
      signal,
    );
  }

  async search(input: ResearchSearchInput, signal?: AbortSignal): Promise<ResearchSearchResult> {
    signal?.throwIfAborted();
    const query = typeof input.query === 'string' ? input.query.trim() : '';
    if (!query || query.length > 4_000)
      throw invalid('Research query must contain 1 to 4000 characters.');
    const maxResults = Math.min(budget(input.maxResults, 10), 25);
    if (
      input.domains !== undefined &&
      (!Array.isArray(input.domains) || !input.domains.length || input.domains.length > 10)
    )
      throw invalid('Research domains must contain 1 to 10 hostnames.');
    const domains = input.domains?.map((value) => {
      if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/i.test(value))
        throw invalid('Research domain must be a hostname.');
      return value.toLowerCase();
    });
    if (!this.options.searchProvider)
      return {
        status: 'not_configured',
        query,
        sources: [],
        reason: 'No configured research search provider is available.',
      };
    try {
      const result = await this.options.searchProvider({
        query,
        maxResults,
        scope: this.scope,
        ...(domains ? { domains } : {}),
        ...(signal ? { signal } : {}),
      });
      signal?.throwIfAborted();
      if (result.status === 'unsupported' || result.status === 'not_configured')
        return { status: result.status, query, sources: [], reason: result.reason };
      if (result.status !== 'ok' || !Array.isArray(result.sources))
        throw new Error('Invalid provider result');
      const seen = new Set<string>();
      const sources = result.sources
        .flatMap((source) => {
          try {
            const url = publicUrl(source.url);
            if (
              seen.has(url.toString()) ||
              (domains &&
                !domains.some(
                  (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
                ))
            )
              return [];
            seen.add(url.toString());
            return [
              {
                url: url.toString(),
                ...(typeof source.title === 'string' ? { title: source.title.slice(0, 512) } : {}),
                ...(typeof source.snippet === 'string'
                  ? { snippet: source.snippet.slice(0, 2_000) }
                  : {}),
                ...(typeof source.siteName === 'string'
                  ? { siteName: source.siteName.slice(0, 128) }
                  : {}),
                ...(Number.isSafeInteger(source.index) ? { index: source.index } : {}),
              },
            ];
          } catch {
            return [];
          }
        })
        .slice(0, maxResults);
      return { status: sources.length ? 'ok' : 'empty', query, sources };
    } catch (error) {
      signal?.throwIfAborted();
      return {
        status: 'failed',
        query,
        sources: [],
        error: {
          code: 'RESEARCH_SEARCH_FAILED',
          message: 'Configured research search service failed.',
          retryable: error instanceof ResearchSourceError ? error.retryable : true,
        },
      };
    }
  }

  private async extractMaterial(
    material: LocodeResearchDocumentBytes,
    signal?: AbortSignal,
  ): Promise<string> {
    signal?.throwIfAborted();
    await this.assertAttachmentOwner(signal);
    if (
      !(material.bytes instanceof Uint8Array) ||
      typeof material.name !== 'string' ||
      !material.name.trim()
    )
      throw invalid('Research material requires bytes and a file name.');
    this.assertBytes(material.bytes.byteLength);
    const service = this.options.attachmentService;
    if (!service)
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        'No configured browser attachment extractor is available.',
      );
    const prepared = await service.prepare('', [
      {
        type: 'document',
        name: material.name,
        data: material.bytes,
        ...(material.mimeType ? { mimeType: material.mimeType } : {}),
      },
    ]);
    signal?.throwIfAborted();
    if (prepared.records.length !== 1)
      throw new ResearchSourceError(
        'RESEARCH_EXTRACTION_FAILED',
        'Attachment extractor did not return the selected material.',
      );
    return (await this.readAttachment(prepared.records[0]!.id, signal)).text;
  }

  private async readAttachment(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ text: string; name: string; mimeType?: string }> {
    await this.assertAttachmentOwner(signal);
    const service = this.options.attachmentService;
    if (!service)
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        'No configured browser attachment reader is available.',
      );
    let read: Awaited<ReturnType<RuntimeAttachmentService['readText']>>;
    try {
      read = await service.readText(id);
    } catch {
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        'Attachment is not available in this session.',
      );
    }
    signal?.throwIfAborted();
    if (!read.record.sessions.includes(this.scope.sessionId))
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        'Attachment reader does not belong to this research session.',
      );
    this.assertBytes(read.record.size);
    if (!read.record.textExtracted)
      throw new ResearchSourceError(
        'RESEARCH_EXTRACTION_FAILED',
        read.record.extractionError || 'Research material extraction failed.',
      );
    if (!read.content.trim())
      throw new ResearchSourceError(
        'RESEARCH_EXTRACTION_EMPTY',
        'No text was extracted from the research material.',
      );
    if (read.startLine !== 1 || read.content.length !== read.record.textChars)
      throw new ResearchSourceError(
        'RESEARCH_EXTRACTION_FAILED',
        'Attachment reader returned incomplete research material.',
      );
    return {
      text: read.content,
      name: read.record.name,
      ...(read.record.mimeType ? { mimeType: read.record.mimeType } : {}),
    };
  }

  private assertBytes(size: number): void {
    if (!Number.isSafeInteger(size) || size < 0)
      throw invalid('Invalid research material byte count.');
    if (size > this.maxInputBytes)
      throw new ResearchSourceError(
        'RESEARCH_SOURCE_LIMIT',
        'Research material exceeds the configured byte limit.',
      );
  }

  private async assertAttachmentOwner(signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    if (
      !this.options.getSessionOwnerFingerprint ||
      (await this.options.getSessionOwnerFingerprint()) !== this.scope.ownerFingerprint
    )
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        'Research attachments require the current native owner of this session.',
      );
    signal?.throwIfAborted();
  }
}

async function sha256Text(text: string): Promise<string> {
  if (!globalThis.crypto?.subtle)
    throw invalid('Research SHA-256 requires a secure browser context.');
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return `sha256:${[...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

function budget(value: number | undefined, fallback: number): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < 1)
    throw invalid('Research budgets must be positive integers.');
  return result;
}
function invalid(message: string): ResearchSourceError {
  return new ResearchSourceError('RESEARCH_INPUT_INVALID', message);
}
