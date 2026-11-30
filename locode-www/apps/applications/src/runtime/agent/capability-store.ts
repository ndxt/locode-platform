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
  flowOptName?: string;
}

function addNavigationEntry(
  entries: Map<string, NavigationEntry>,
  source: NavigationEntry['source'],
  id: unknown,
  title: unknown,
  description?: unknown,
  flowOptName?: unknown,
): void {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || entries.has(id)) return;
  entries.set(id, {
    source,
    id,
    title: typeof title === 'string' ? title : id,
    description: typeof description === 'string' ? description.slice(0, 2000) : '',
    ...(typeof flowOptName === 'string' ? { flowOptName } : {}),
  });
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

const DIRECTORY_TTL_MS = 15 * 60_000;
const TASK_TTL_MS = 60_000;
const MAX_CACHED_KEYWORDS = 8;

interface CachedCatalog<T> {
  pending: Promise<T[]>;
  expiresAt: number;
}

function checkScope(signal: AbortSignal): void {
  if (signal.aborted) throw new Error(applicationsText('signInOrApplicationStateHasChanged'));
}

/** Application-shell memory only. A failed or interrupted load never publishes a partial catalog. */
export class CapabilityStore {
  private controller = new AbortController();
  private searchOnlyUntil = 0;
  private navigationSearchOnlyUntil = 0;
  private apiCatalog = new Map<string, CachedCatalog<ApiCapability>>();
  private pageCatalog = new Map<string, CachedCatalog<NavigationEntry>>();
  private navigationSources = new Map<string, CachedCatalog<NavigationEntry>>();

  constructor(
    readonly scope: CapabilityScope,
    private readonly fetcher: typeof fetch,
    private readonly now: () => number = Date.now,
  ) {}

  invalidate(): void {
    this.controller.abort();
    this.controller = new AbortController();
    this.apiCatalog.clear();
    this.pageCatalog.clear();
    this.navigationSources.clear();
    this.searchOnlyUntil = 0;
    this.navigationSearchOnlyUntil = 0;
  }

  private cached<T>(
    cache: Map<string, CachedCatalog<T>>,
    key: string,
    ttl: number,
    load: (signal: AbortSignal) => Promise<T[]>,
  ): Promise<T[]> {
    const previous = cache.get(key);
    if (previous && this.now() < previous.expiresAt) return previous.pending;
    const signal = this.controller.signal;
    const entry: CachedCatalog<T> = {
      // Coalesce even a slow paginated read. Its TTL starts once the last page succeeds.
      expiresAt: Infinity,
      pending: load(signal)
        .then((rows) => {
          checkScope(signal);
          entry.expiresAt = this.now() + ttl;
          if (cache.size > MAX_CACHED_KEYWORDS) {
            // Keep in-flight reads and the full directory (empty key).
            for (const [oldKey, older] of cache) {
              if (oldKey && older.expiresAt !== Infinity) {
                cache.delete(oldKey);
                break;
              }
            }
          }
          return rows;
        })
        .catch((error) => {
          if (cache.get(key) === entry) cache.delete(key);
          checkScope(signal);
          throw error;
        }),
    };
    cache.set(key, entry);
    return entry.pending;
  }

  /** Optional first-turn hints for a named source, e.g. 查找菜单“项目登记”. */
  async explicitLookup(question: string): Promise<{
    candidates?: ApiCandidate[];
    formCandidates?: ApiCandidate[];
    navigationCandidates?: NavigationCandidate[];
  }> {
    const match =
      /^(?:请帮我|请|帮我)?(?:查找|搜索|定位|打开)\s*(API|接口|业务菜单|菜单|正式页面|本人待办入口|我的待办入口)\s*(?:[：:\s]+([^，。！？；\n]{1,120})|[“「《"]([^”」》"\n]{1,120})[”」》"])[。！？]?$/iu.exec(
        question,
      );
    if (!match) return {};
    const name = (match[2] ?? match[3] ?? '').trim();
    if (!name) return {};
    const source = match[1]!.toLowerCase();
    if (source === 'api' || source === '接口') {
      const [read, write] = await Promise.all([
        this.candidates(name, 'read', true),
        this.candidates(name, 'write', true),
      ]);
      return { candidates: read.slice(0, 5), formCandidates: write.slice(0, 5) };
    }
    const kind = source === '正式页面' ? 'page' : source.endsWith('菜单') ? 'menu' : 'task';
    return { navigationCandidates: await this.navigationCandidates(name, kind) };
  }

  async navigationCandidates(
    question: string,
    source?: NavigationCandidate['source'],
  ): Promise<NavigationCandidate[]> {
    const signal = this.controller.signal;
    const [menus, pages, tasks] = await Promise.all([
      !source || source === 'menu'
        ? this.cached(this.navigationSources, 'menu', DIRECTORY_TTL_MS, (signal) =>
            this.readMenus(signal),
          )
        : [],
      !source || source === 'page' ? this.pagesForQuestion(question) : [],
      !source || source === 'task'
        ? this.cached(this.navigationSources, 'task', TASK_TTL_MS, (signal) =>
            this.readTasks(signal),
          )
        : [],
    ]);
    checkScope(signal);
    // An explicitly named work item must retain its instance, even when a generic
    // page title also matches the requested action. Compare the public business
    // reference as a whole token so two documents with a common prefix stay distinct.
    const references =
      source === 'task' || /待办|待处理|\b(?:tasks?|to[- ]?dos?)\b/i.test(question)
        ? new Set(question.toLowerCase().match(/[a-z0-9]+(?:[._/-][a-z0-9]+)*/g))
        : undefined;
    const namedTask = (entry: NavigationEntry) =>
      Number(Boolean(entry.flowOptName && references?.has(entry.flowOptName.toLowerCase())));
    return [...menus, ...pages, ...tasks]
      .map((entry) => ({ entry, exactTask: namedTask(entry), score: capabilityScore(question, entry) }))
      .filter((item) => !source || item.exactTask || item.score > 0)
      .sort((a, b) => b.exactTask - a.exactTask || b.score - a.score)
      .slice(0, 5)
      .map(({ entry }) => ({ source: entry.source, id: entry.id }));
  }

  private async pagesForQuestion(question: string): Promise<NavigationEntry[]> {
    if (this.now() >= this.navigationSearchOnlyUntil) {
      try {
        return await this.cached(this.pageCatalog, '', DIRECTORY_TTL_MS, (signal) =>
          this.readPublishedPages(signal),
        );
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        this.navigationSearchOnlyUntil = this.now() + DIRECTORY_TTL_MS;
      }
    }
    return this.searchNavigation(question);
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
    const signal = this.controller.signal;
    const entries = new Map<string, NavigationEntry>();
    for (const term of terms) {
      let rows: NavigationEntry[];
      try {
        rows = await this.cached(this.pageCatalog, term, DIRECTORY_TTL_MS, (signal) =>
          this.readPublishedPages(signal, term, 5),
        );
      } catch (error) {
        if (error instanceof RangeError)
          throw new Error(applicationsText('tooManyPagesMatchTheKeywordNarrow'));
        throw error;
      }
      checkScope(signal);
      for (const row of rows) entries.set(`${row.source}:${row.id}`, row);
    }
    return [...entries.values()];
  }

  private async readNavigationSource(path: string, signal: AbortSignal) {
    const response = await this.fetcher(path, {
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    return readCapabilityResponse(response, applicationsText('capability.navigationCandidates'));
  }

  private async readMenus(signal: AbortSignal): Promise<NavigationEntry[]> {
    const entries = new Map<string, NavigationEntry>();
    // Menu navigation and direct published-page opening are separate capabilities.
    const visit = (value: any, depth = 0): void => {
      if (!value || typeof value !== 'object' || depth > 30) return;
      if (
        value.moduleType === 'O' &&
        (value.isInToolbar === true || value.isInToolbar === 'T') &&
        value.pageCode
      )
        addNavigationEntry(entries, 'menu', value.moduleId, value.moduleName, value.moduleDesc);
      for (const child of Object.values(value)) visit(child, depth + 1);
    };
    visit(
      await this.readNavigationSource(
        `/sys/auth/modules/${encodeURIComponent(this.scope.applicationId)}`,
        signal,
      ),
    );
    return [...entries.values()];
  }

  private async readPublishedPages(
    signal: AbortSignal,
    keyword?: string,
    maxPages = 20,
  ): Promise<NavigationEntry[]> {
    const entries = new Map<string, NavigationEntry>();
    for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
      const query = new URLSearchParams({
        applicationId: this.scope.applicationId,
        pageNo: String(pageNo),
        pageSize: '50',
      });
      if (keyword) query.set('keyword', keyword);
      const data = await this.readNavigationSource(`/page/meta/entries?${query}`, signal);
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
          entries.has(page.pageId) ||
          !/^[a-f0-9]{64}$/.test(page.definitionDigest)
        )
          throw new Error(applicationsText('thePageCatalogIdentifierIsInvalidRefresh'));
        addNavigationEntry(
          entries,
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
    return [...entries.values()];
  }

  private async readTasks(signal: AbortSignal): Promise<NavigationEntry[]> {
    const entries = new Map<string, NavigationEntry>();
    for (let pageNo = 1; pageNo <= 20; pageNo++) {
      const query = new URLSearchParams({
        applicationId: this.scope.applicationId,
        userCode: this.scope.userCode,
        pageNo: String(pageNo),
        pageSize: '50',
      });
      const data = await this.readNavigationSource(`/flow/task/userTasks?${query}`, signal);
      if (!Array.isArray(data?.objList))
        throw new Error(applicationsText('theTaskCandidateResponseIsIncomplete'));
      for (const task of data.objList)
        if (
          task.userCode === this.scope.userCode &&
          task.applicationId === this.scope.applicationId &&
          task.nodeType === 'C' &&
          task.optApiId
        )
          addNavigationEntry(
            entries,
            'task',
            task.nodeInstId,
            [task.flowOptName || task.flowName, task.nodeName].filter(Boolean).join(' / '),
            undefined,
            task.flowOptName,
          );
      if (data.objList.length < 50) return [...entries.values()];
    }
    throw new Error(applicationsText('theTaskCandidatesExceedTheLoadingLimit'));
  }

  async candidates(
    question: string,
    effect: 'read' | 'write' | 'all' = 'read',
    requireMatch = false,
  ): Promise<ApiCandidate[]> {
    const signal = this.controller.signal;
    let entries: ApiCapability[];
    if (this.now() < this.searchOnlyUntil) {
      entries = await this.search(question);
    } else {
      try {
        entries = await this.load();
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        this.searchOnlyUntil = this.now() + DIRECTORY_TTL_MS;
        entries = await this.search(question);
      }
    }
    checkScope(signal);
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
      .filter(({ score }) => !requireMatch || score > 0)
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
    const signal = this.controller.signal;
    const found = new Map<string, ApiCapability>();
    for (const term of terms) {
      let rows: ApiCapability[];
      try {
        rows = await this.cached(this.apiCatalog, term, DIRECTORY_TTL_MS, (signal) =>
          this.readPages(signal, term, 5),
        );
      } catch (error) {
        if (error instanceof RangeError)
          throw new Error(applicationsText('tooManyBusinessOperationsMatchTheKeyword'));
        throw error;
      }
      checkScope(signal);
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
    return this.cached(this.apiCatalog, '', DIRECTORY_TTL_MS, (signal) => this.readPages(signal));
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
