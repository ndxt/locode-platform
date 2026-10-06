import { applicationsText } from '../../i18n';
export interface CapabilityScope {
  userCode: string;
  topUnit: string;
  applicationId: string;
  loginEpoch: string;
}

export interface ApiCapability {
  optApiId: string;
  definitionDigest: string;
  title: string;
  description: string;
  effect: 'read' | 'write' | 'unknown';
}

export type ApiCandidate = Pick<ApiCapability, 'optApiId' | 'definitionDigest'>;
export interface NavigationCandidate {
  source: 'page' | 'menu' | 'task';
  id: string;
}
interface NavigationEntry extends NavigationCandidate {
  title: string;
  description: string;
}

/** Rank authorized metadata by both business words and the requested operation, never by IDs. */
function capabilityScore(question: string, entry: { title: string; description: string }): number {
  const text = question.toLocaleLowerCase();
  const title = entry.title.toLocaleLowerCase();
  const description = entry.description.toLocaleLowerCase();
  const terms = [...new Set(text.match(/[a-z0-9_]+|[\u3400-\u9fff]/g) ?? [])].filter(
    (term) => !['我', '你', '您', '的', '了', '帮', '和', '要', '想', '台', '个'].includes(term),
  );
  let score = terms.reduce(
    (sum, term) => sum + (title.includes(term) ? 3 : description.includes(term) ? 1 : 0),
    0,
  );
  // Whole words keep a specific requested capability ahead of incidental character overlap.
  const words = new Set(
    [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)]
      .filter((part) => part.isWordLike && part.segment.length >= 2)
      .map((part) => part.segment),
  );
  for (const word of words) if (title.includes(word)) score += 6;
  if (!score) return 0;
  // "申请" in a title is a noun; only an explicit request to apply implies creation.
  // Prefer the request clause over incidental operation words in later parameter values.
  // Within a query clause, approval status is a filter, not an approval command.
  const classify = (clause: string) =>
    /查询|查一下|查一查|查查|查看|查我的|查出|统计|列表/.test(clause)
      ? 'read'
      : /审批|审核|批准|驳回|通过/.test(clause)
        ? 'review'
        : /新建|新增|创建|录入|保存|(?:想|要|需要|希望|准备|打算)\s*(?:申请|申领|领用)|^(?:请帮我|帮我|请为我|为我|请)?\s*(?:申请|申领|领用)/.test(
              clause,
            )
          ? 'create'
          : undefined;
  const intentText = text.replace(/(?:审批|审核)状态/g, '状态');
  const intent =
    classify(intentText.split(/[，。；;\n]/, 1)[0] ?? intentText) ?? classify(intentText);
  const matches =
    intent === 'create'
      ? /新建|新增|创建|录入|保存/.test(title)
      : intent === 'review'
        ? /审批|审核|批准|驳回|通过/.test(title)
        : intent === 'read'
          ? /查询|详情|列表|统计|分布/.test(title)
          : false;
  if (matches) score += 24;
  return score;
}

async function readCapabilityResponse(response: Response, label: string): Promise<any> {
  if (response.status === 401 || response.status === 403)
    throw new Error(applicationsText('catalogAccessDenied', { value0: label }));
  if (!response.ok)
    throw new Error(
      applicationsText('catalogUnavailable', { value0: label, value1: response.status }),
    );
  let payload: any;
  try {
    payload = await response.json();
  } catch {
    throw new Error(applicationsText('catalogInvalidJson', { value0: label }));
  }
  if (payload?.code === 401 || payload?.code === 403)
    throw new Error(applicationsText('catalogAccessDenied', { value0: label }));
  if (typeof payload?.code === 'number' && payload.code !== 0)
    throw new Error(applicationsText('catalogLoadFailed', { value0: label, value1: payload.code }));
  if (payload?.code !== 0 || !payload.data)
    throw new Error(applicationsText('catalogIncomplete', { value0: label }));
  return payload.data;
}

/** Application-shell memory only. A failed or interrupted load never publishes a partial catalog. */
export class CapabilityStore {
  private searchOnlyUntil = 0;
  private searches = new Map<string, { expiresAt: number; pending: Promise<ApiCapability[]> }>();
  private generation = 0;
  private expiresAt = 0;
  private entries: ApiCapability[] | undefined;
  private pending: Promise<ApiCapability[]> | undefined;
  private controller: AbortController | undefined;
  private navigation: { entries: NavigationEntry[]; expiresAt: number } | undefined;
  private navigationSearchOnlyUntil = 0;
  private navigationSearches = new Map<
    string,
    { expiresAt: number; pending: Promise<NavigationEntry[]> }
  >();
  private navigationPending: Promise<NavigationEntry[]> | undefined;

  constructor(
    readonly scope: CapabilityScope,
    private readonly fetcher: typeof fetch,
    private readonly now: () => number = Date.now,
  ) {}

  invalidate(): void {
    this.generation++;
    this.controller?.abort();
    this.controller = undefined;
    this.entries = undefined;
    this.pending = undefined;
    this.expiresAt = 0;
    this.navigation = undefined;
    this.navigationPending = undefined;
    this.navigationSearchOnlyUntil = 0;
    this.navigationSearches.clear();
    this.searchOnlyUntil = 0;
    this.searches.clear();
  }

  async navigationCandidates(question: string): Promise<NavigationCandidate[]> {
    let entries: NavigationEntry[];
    try {
      if (this.now() < this.navigationSearchOnlyUntil) throw new RangeError();
      if (!this.navigation || this.now() >= this.navigation.expiresAt) {
        if (!this.navigationPending) {
          const generation = this.generation;
          this.navigationPending = this.readNavigation()
            .then((entries) => {
              if (generation !== this.generation)
                throw new Error(applicationsText('signInOrApplicationStateHasChanged'));
              this.navigation = { entries, expiresAt: this.now() + 60_000 };
              return entries;
            })
            .finally(() => {
              if (generation === this.generation) this.navigationPending = undefined;
            });
        }
        await this.navigationPending;
      }
      entries = this.navigation?.entries ?? [];
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      this.navigationSearchOnlyUntil = this.now() + 60_000;
      entries = await this.searchNavigation(question);
    }
    return [...entries]
      .sort((a, b) => capabilityScore(question, b) - capabilityScore(question, a))
      .slice(0, 5)
      .map(({ source, id }) => ({ source, id }));
  }

  private async searchNavigation(question: string): Promise<NavigationEntry[]> {
    const terms = [
      ...new Set(
        [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(question)]
          .filter(
            (part) =>
              part.isWordLike &&
              part.segment.length >= 2 &&
              /\p{L}/u.test(part.segment) &&
              !['打开', '进入', '帮我', '一下', '我要', '页面', '菜单'].includes(part.segment),
          )
          .map((part) => part.segment),
      ),
    ].slice(0, 6);
    if (!terms.length) throw new Error(applicationsText('thePageCatalogIsLargeProvideA'));
    const generation = this.generation;
    const entries = new Map<string, NavigationEntry>();
    for (const term of terms) {
      let cache = this.navigationSearches.get(term);
      if (!cache || this.now() >= cache.expiresAt) {
        if (this.navigationSearches.size >= 8)
          this.navigationSearches.delete(this.navigationSearches.keys().next().value!);
        const pending = this.readNavigation(term, 5);
        cache = { pending, expiresAt: this.now() + 60_000 };
        this.navigationSearches.set(term, cache);
        void pending.catch(() => {
          if (this.navigationSearches.get(term)?.pending === pending)
            this.navigationSearches.delete(term);
        });
      }
      let rows: NavigationEntry[];
      try {
        rows = await cache.pending;
      } catch (error) {
        if (error instanceof RangeError)
          throw new Error(applicationsText('tooManyPagesMatchTheKeywordNarrow'));
        throw error;
      }
      if (generation !== this.generation)
        throw new Error(applicationsText('signInOrApplicationStateHasChanged'));
      for (const row of rows) entries.set(`${row.source}:${row.id}`, row);
    }
    return [...entries.values()];
  }

  private async readNavigation(keyword?: string, maxPages = 20): Promise<NavigationEntry[]> {
    const read = async (path: string) => {
      const response = await this.fetcher(path, {
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      });
      return readCapabilityResponse(response, applicationsText('capability.navigationCandidates'));
    };
    const entries: NavigationEntry[] = [];
    const seen = new Set<string>();
    const add = (
      source: 'page' | 'menu' | 'task',
      id: unknown,
      title: unknown,
      description?: unknown,
    ) => {
      if (
        typeof id !== 'string' ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
        seen.has(`${source}:${id}`)
      )
        return;
      seen.add(`${source}:${id}`);
      entries.push({
        source,
        id,
        title: typeof title === 'string' ? title : id,
        description: typeof description === 'string' ? description.slice(0, 2000) : '',
      });
    };
    // Menu navigation and direct published-page opening are separate capabilities.
    const visit = (value: any, depth = 0): void => {
      if (!value || typeof value !== 'object' || depth > 30) return;
      if (
        value.moduleType === 'O' &&
        (value.isInToolbar === true || value.isInToolbar === 'T') &&
        value.pageCode
      )
        add('menu', value.moduleId, value.moduleName, value.moduleDesc);
      for (const child of Object.values(value)) visit(child, depth + 1);
    };
    visit(await read(`/sys/auth/modules/${encodeURIComponent(this.scope.applicationId)}`));
    for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
      const query = new URLSearchParams({
        applicationId: this.scope.applicationId,
        pageNo: String(pageNo),
        pageSize: '50',
      });
      if (keyword) query.set('keyword', keyword);
      const data = await read(`/page/meta/entries?${query}`);
      if (
        data?.applicationId !== this.scope.applicationId ||
        data?.topUnit !== this.scope.topUnit ||
        !Array.isArray(data.entries) ||
        typeof data.hasMore !== 'boolean'
      )
        throw new Error(applicationsText('thePageCatalogResponseIsIncomplete'));
      for (const page of data.entries) {
        if (
          page?.applicationId !== this.scope.applicationId ||
          page?.topUnit !== this.scope.topUnit ||
          typeof page.pageId !== 'string' ||
          !/^[A-Za-z0-9_-]{1,128}$/.test(page.pageId) ||
          seen.has(`page:${page.pageId}`) ||
          !/^[a-f0-9]{64}$/.test(page.definitionDigest)
        )
          throw new Error(applicationsText('thePageCatalogIdentifierIsInvalidRefresh'));
        add(
          'page',
          page.pageId,
          page.title,
          [
            page.description,
            ...(Array.isArray(page.aliases)
              ? page.aliases.filter((v: unknown) => typeof v === 'string')
              : []),
          ]
            .filter(Boolean)
            .join(' '),
        );
      }
      if (!data.hasMore) break;
      if (data.nextPage !== pageNo + 1)
        throw new Error(applicationsText('thePageCatalogPaginationIsInvalid'));
      if (pageNo === maxPages)
        throw new RangeError(applicationsText('thePageCatalogExceedsTheLoadingLimit'));
    }
    for (let pageNo = 1; pageNo <= 20; pageNo++) {
      const query = new URLSearchParams({
        applicationId: this.scope.applicationId,
        userCode: this.scope.userCode,
        pageNo: String(pageNo),
        pageSize: '50',
      });
      const data = await read(`/flow/task/userTasks?${query}`);
      if (!Array.isArray(data?.objList))
        throw new Error(applicationsText('theTaskCandidateResponseIsIncomplete'));
      for (const task of data.objList)
        if (
          task.userCode === this.scope.userCode &&
          task.applicationId === this.scope.applicationId &&
          task.nodeType === 'C' &&
          task.optApiId
        )
          add(
            'task',
            task.nodeInstId,
            [task.flowOptName || task.flowName, task.nodeName].filter(Boolean).join(' / '),
          );
      if (data.objList.length < 50) return entries;
    }
    throw new Error(applicationsText('theTaskCandidatesExceedTheLoadingLimit'));
  }

  async candidates(
    question: string,
    effect: 'read' | 'write' | 'all' = 'read',
  ): Promise<ApiCandidate[]> {
    let entries: ApiCapability[];
    try {
      if (this.now() < this.searchOnlyUntil) throw new RangeError('Search required');
      entries = await this.load();
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      this.searchOnlyUntil = this.now() + 60_000;
      entries = await this.search(question);
    }
    return entries
      .filter(
        (entry) =>
          effect === 'all' ||
          (effect === 'read' ? entry.effect === 'read' : entry.effect !== 'read'),
      )
      .map((entry) => ({
        entry,
        score: capabilityScore(question, entry),
      }))
      .sort((a, b) => b.score - a.score || a.entry.optApiId.localeCompare(b.entry.optApiId))
      .slice(0, 10)
      .map(({ entry }) => ({ optApiId: entry.optApiId, definitionDigest: entry.definitionDigest }));
  }

  private async search(question: string): Promise<ApiCapability[]> {
    const ignored = new Set([
      '我要',
      '帮我',
      '请帮',
      '打开',
      '一下',
      '查询',
      '包含',
      '所有',
      '使用',
      '接口',
      '其他',
      '日期',
      '请问',
    ]);
    const terms = [
      ...new Set(
        [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(question)]
          .filter(
            (part) =>
              part.isWordLike &&
              part.segment.length >= 2 &&
              /\p{L}/u.test(part.segment) &&
              !ignored.has(part.segment),
          )
          .map((part) => part.segment),
      ),
    ].slice(0, 6);
    if (!terms.length) throw new Error(applicationsText('theCapabilityCatalogIsLargeProvideA'));
    const generation = this.generation;
    const found = new Map<string, ApiCapability>();
    for (const term of terms) {
      let cached = this.searches.get(term);
      if (!cached || this.now() >= cached.expiresAt) {
        if (this.searches.size >= 8) this.searches.delete(this.searches.keys().next().value!);
        const pending = this.readPages(new AbortController().signal, term, 5);
        cached = { expiresAt: this.now() + 60_000, pending };
        this.searches.set(term, cached);
        void pending.catch(() => {
          if (this.searches.get(term)?.pending === pending) this.searches.delete(term);
        });
      }
      let rows: ApiCapability[];
      try {
        rows = await cached.pending;
      } catch (error) {
        if (error instanceof RangeError)
          throw new Error(applicationsText('tooManyBusinessOperationsMatchTheKeyword'));
        throw error;
      }
      if (generation !== this.generation)
        throw new Error(applicationsText('signInOrApplicationStateHasChanged'));
      for (const row of rows) {
        const prior = found.get(row.optApiId);
        if (prior && prior.definitionDigest !== row.definitionDigest)
          throw new Error(applicationsText('theBusinessDefinitionHasChangedSearchAgain'));
        found.set(row.optApiId, row);
      }
    }
    return [...found.values()];
  }

  load(): Promise<ApiCapability[]> {
    if (this.entries && this.now() < this.expiresAt) return Promise.resolve(this.entries);
    if (this.pending) return this.pending;
    this.entries = undefined;
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    const pending = this.readPages(controller.signal)
      .then((entries) => {
        if (generation !== this.generation)
          throw new Error(applicationsText('signInOrApplicationStateHasChanged'));
        this.entries = entries;
        this.expiresAt = this.now() + 60_000;
        return entries;
      })
      .finally(() => {
        if (generation === this.generation) {
          this.pending = undefined;
          this.controller = undefined;
        }
      });
    this.pending = pending;
    return pending;
  }

  private async readPages(
    signal: AbortSignal,
    keyword?: string,
    maxPages = 20,
  ): Promise<ApiCapability[]> {
    const entries: ApiCapability[] = [];
    const ids = new Set<string>();
    const cursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const query = new URLSearchParams({
        topUnit: this.scope.topUnit,
        applicationId: this.scope.applicationId,
        detail: 'summary',
        limit: '50',
      });
      if (cursor) query.set('cursor', cursor);
      if (keyword) query.set('keyword', keyword);
      const response = await this.fetcher(`/dde/meta/mcp-tools?${query}`, {
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      const data = await readCapabilityResponse(
        response,
        applicationsText('capability.businessCatalog'),
      );
      if (!Array.isArray(data.tools)) {
        throw new Error(applicationsText('theBusinessCapabilityCatalogResponseIsIncomplete'));
      }
      for (const tool of data.tools) {
        const meta = tool?._meta;
        if (
          !meta ||
          meta.applicationId !== this.scope.applicationId ||
          meta.topUnit !== this.scope.topUnit ||
          typeof meta.optApiId !== 'string' ||
          !/^[A-Za-z0-9_-]{1,128}$/.test(meta.optApiId) ||
          typeof meta.definitionDigest !== 'string' ||
          !/^[a-f0-9]{64}$/.test(meta.definitionDigest) ||
          ids.has(meta.optApiId)
        )
          throw new Error(applicationsText('theBusinessCapabilityCatalogIdentifierIsInvalid'));
        ids.add(meta.optApiId);
        entries.push({
          optApiId: meta.optApiId,
          definitionDigest: meta.definitionDigest,
          title: typeof tool.title === 'string' ? tool.title : '',
          description: typeof tool.description === 'string' ? tool.description : '',
          effect: ['read', 'write'].includes(meta.execution?.effect)
            ? meta.execution.effect
            : 'unknown',
        });
      }
      if (data.nextCursor === undefined || data.nextCursor === null || data.nextCursor === '')
        return entries;
      if (
        typeof data.nextCursor !== 'string' ||
        cursors.has(data.nextCursor) ||
        !data.tools.length
      ) {
        throw new Error(applicationsText('theBusinessCapabilityCatalogPaginationIsInvalid'));
      }
      cursor = data.nextCursor;
      cursors.add(data.nextCursor);
    }
    throw new RangeError(applicationsText('theBusinessCapabilityCatalogExceedsTheLoading'));
  }
}
