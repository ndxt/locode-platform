import type { StorageAdapter } from '../adapters/types.js';
import {
  ResearchSourceError,
  paginateResearchSource,
  sameResearchSourceScope,
  type ResearchSourcePage,
  type ResearchSourceReadInput,
  type ResearchSourceReceipt,
  type ResearchSourceScope,
  type ResearchSourceSnapshot,
} from './researchSources.js';

export type ResearchSourceStorage = Pick<
  StorageAdapter,
  'readAgentMetadata' | 'writeAgentMetadata'
>;
export type ResearchSourceMetadata = Omit<
  ResearchSourceReceipt,
  'sourceId' | 'contentHash' | 'totalChars' | 'createdAt' | 'uri'
> & { uri?: string };

export interface ResearchSourceCatalogOptions {
  scope: ResearchSourceScope;
  storage?: ResearchSourceStorage;
  hashText(text: string): string | Promise<string>;
  createId(): string;
  maxSources: number;
  maxStoredChars: number;
  maxPageChars: number;
}

const storageLeases = new WeakMap<ResearchSourceStorage, Map<string, Promise<unknown>>>();

/** Uses existing host metadata storage; no additional database or transcript rows. */
export class ResearchSourceCatalog {
  private readonly scope: Readonly<ResearchSourceScope>;
  private key?: Promise<string>;
  private memory: ResearchSourceSnapshot[] = [];
  private memoryLease: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: ResearchSourceCatalogOptions) {
    const scope = options.scope;
    if (
      !scope ||
      [scope.applicationId, scope.topUnit, scope.sessionId].some(
        (value) => typeof value !== 'string' || !value.trim(),
      ) ||
      typeof scope.ownerFingerprint !== 'string' ||
      !/^[a-f0-9]{64}$/.test(scope.ownerFingerprint)
    ) {
      throw new ResearchSourceError(
        'RESEARCH_SCOPE_INVALID',
        'Research requires a trusted application, tenant and session scope.',
      );
    }
    this.scope = Object.freeze({
      applicationId: scope.applicationId,
      topUnit: scope.topUnit,
      sessionId: scope.sessionId,
      ownerFingerprint: scope.ownerFingerprint,
    });
    for (const budget of [options.maxSources, options.maxStoredChars, options.maxPageChars]) {
      if (!Number.isSafeInteger(budget) || budget < 1)
        throw new ResearchSourceError('RESEARCH_INPUT_INVALID', 'Invalid research catalog budget.');
    }
  }

  async store(
    rawText: string,
    metadata: ResearchSourceMetadata,
    signal?: AbortSignal,
  ): Promise<ResearchSourceReceipt> {
    signal?.throwIfAborted();
    if (typeof metadata.title !== 'string' || metadata.title.length > 512)
      throw new ResearchSourceError(
        'RESEARCH_INPUT_INVALID',
        'Research source title must contain at most 512 characters.',
      );
    if (typeof rawText !== 'string' || !rawText.trim())
      throw new ResearchSourceError(
        'RESEARCH_EXTRACTION_EMPTY',
        'Research material has no readable text.',
      );
    const content = rawText.replace(/\r\n/g, '\n');
    this.assertBudget([{ content }]);
    const contentHash = await this.options.hashText(content);
    assertHash(contentHash);
    return this.withLease(async () => {
      signal?.throwIfAborted();
      const sources = await this.load();
      this.assertBudget([...sources, { content }]);
      const sourceId = this.options.createId();
      if (
        !/^research_[a-zA-Z0-9_-]+$/.test(sourceId) ||
        sources.some((source) => source.receipt.sourceId === sourceId)
      ) {
        throw new ResearchSourceError(
          'RESEARCH_INPUT_INVALID',
          'Research source identity must be unique.',
        );
      }
      const receipt: ResearchSourceReceipt = {
        ...metadata,
        sourceId,
        uri: metadata.uri ?? `locode-research://${sourceId}`,
        contentHash,
        totalChars: content.length,
        createdAt: new Date().toISOString(),
      };
      const snapshot = { receipt, scope: { ...this.scope }, content };
      await this.persist([...sources, snapshot]);
      return { ...receipt };
    });
  }

  async read(input: ResearchSourceReadInput, signal?: AbortSignal): Promise<ResearchSourcePage> {
    signal?.throwIfAborted();
    return this.withLease(async () => {
      const sources = await this.load();
      signal?.throwIfAborted();
      const source = sources.find((snapshot) => snapshot.receipt.sourceId === input.sourceId);
      if (!source)
        throw new ResearchSourceError(
          'RESEARCH_SOURCE_NOT_FOUND',
          'Research source is not available in this scope.',
        );
      return paginateResearchSource(source, input, this.options.maxPageChars);
    });
  }

  private async load(): Promise<ResearchSourceSnapshot[]> {
    if (!this.options.storage) return this.memory;
    let value: Record<string, unknown> | undefined;
    try {
      value = await this.options.storage.readAgentMetadata(await this.storageKey());
    } catch {
      throw new ResearchSourceError(
        'RESEARCH_STORAGE_FAILED',
        'Research source storage could not be read.',
        true,
      );
    }
    if (value === undefined) return [];
    if (
      value.kind !== 'locode-research-sources' ||
      !isScope(value.scope) ||
      !sameResearchSourceScope(value.scope, this.scope)
    ) {
      throw new ResearchSourceError(
        'RESEARCH_SOURCE_NOT_FOUND',
        'Research source is not available in this scope.',
      );
    }
    if (!Array.isArray(value.sources)) throw changed();
    if (value.sources.length > this.options.maxSources)
      throw new ResearchSourceError(
        'RESEARCH_SOURCE_LIMIT',
        'Research source storage budget exceeded.',
      );
    const seen = new Set<string>();
    const sources: ResearchSourceSnapshot[] = [];
    for (const raw of value.sources) {
      if (
        !isRecord(raw) ||
        !isScope(raw.scope) ||
        !sameResearchSourceScope(raw.scope, this.scope) ||
        typeof raw.content !== 'string' ||
        !isReceipt(raw.receipt)
      )
        throw changed();
      const receipt = raw.receipt;
      this.assertBudget([...sources, { content: raw.content }]);
      if (
        seen.has(receipt.sourceId) ||
        receipt.totalChars !== raw.content.length ||
        receipt.contentHash !== (await this.options.hashText(raw.content))
      )
        throw changed();
      seen.add(receipt.sourceId);
      sources.push({ receipt: { ...receipt }, scope: { ...this.scope }, content: raw.content });
    }
    this.assertBudget(sources);
    return sources;
  }

  private async persist(sources: ResearchSourceSnapshot[]): Promise<void> {
    if (!this.options.storage) {
      this.memory = sources;
      return;
    }
    try {
      await this.options.storage.writeAgentMetadata(
        await this.storageKey(),
        { kind: 'locode-research-sources', scope: { ...this.scope }, sources },
        this.scope.sessionId,
      );
    } catch {
      throw new ResearchSourceError(
        'RESEARCH_STORAGE_FAILED',
        'Research source storage could not be saved.',
        true,
      );
    }
  }

  private assertBudget(sources: Array<{ content: string }>): void {
    if (
      sources.length > this.options.maxSources ||
      sources.reduce((sum, source) => sum + source.content.length, 0) > this.options.maxStoredChars
    ) {
      throw new ResearchSourceError(
        'RESEARCH_SOURCE_LIMIT',
        'Research source storage budget exceeded.',
      );
    }
  }

  private async withLease<T>(work: () => Promise<T>): Promise<T> {
    const key = await this.storageKey();
    const storage = this.options.storage;
    let leases: Map<string, Promise<unknown>> | undefined;
    if (storage) {
      leases = storageLeases.get(storage);
      if (!leases) {
        leases = new Map();
        storageLeases.set(storage, leases);
      }
    }
    const previous = leases?.get(key) ?? this.memoryLease;
    const next = previous.catch(() => undefined).then(work);
    if (leases) leases.set(key, next);
    else this.memoryLease = next;
    try {
      return await next;
    } finally {
      if (leases?.get(key) === next) leases.delete(key);
    }
  }

  private storageKey(): Promise<string> {
    this.key ??= Promise.resolve(this.options.hashText(JSON.stringify(this.scope))).then((hash) => {
      assertHash(hash);
      return `locode-research-sources-${hash.slice(7)}`;
    });
    return this.key;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function isScope(value: unknown): value is ResearchSourceScope {
  return (
    isRecord(value) &&
    ['applicationId', 'topUnit', 'sessionId'].every(
      (key) => typeof value[key] === 'string' && !!value[key],
    ) &&
    typeof value.ownerFingerprint === 'string' &&
    /^[a-f0-9]{64}$/.test(value.ownerFingerprint)
  );
}
function isReceipt(value: unknown): value is ResearchSourceReceipt {
  return (
    isRecord(value) &&
    typeof value.sourceId === 'string' &&
    /^research_[a-zA-Z0-9_-]+$/.test(value.sourceId) &&
    ['text', 'document', 'web'].includes(String(value.kind)) &&
    ['input', 'upload', 'attachment', 'local', 'platform-file', 'web'].includes(
      String(value.origin),
    ) &&
    typeof value.uri === 'string' &&
    typeof value.title === 'string' &&
    value.title.length <= 512 &&
    typeof value.contentHash === 'string' &&
    /^sha256:[0-9a-f]{64}$/.test(value.contentHash) &&
    Number.isSafeInteger(value.totalChars) &&
    (value.totalChars as number) > 0 &&
    typeof value.createdAt === 'string' &&
    Number.isFinite(Date.parse(value.createdAt)) &&
    ['mimeType', 'originalUrl', 'finalUrl'].every(
      (key) => value[key] === undefined || typeof value[key] === 'string',
    ) &&
    Object.keys(value).every((key) =>
      [
        'sourceId',
        'kind',
        'uri',
        'title',
        'contentHash',
        'totalChars',
        'createdAt',
        'origin',
        'mimeType',
        'originalUrl',
        'finalUrl',
      ].includes(key),
    )
  );
}
function assertHash(hash: string): void {
  if (!/^sha256:[0-9a-f]{64}$/.test(hash))
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Research requires SHA-256 content identity.',
    );
}
function changed(): ResearchSourceError {
  return new ResearchSourceError(
    'RESEARCH_SOURCE_CHANGED',
    'Persisted research source content or metadata does not match its snapshot.',
  );
}
