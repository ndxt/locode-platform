import type { RuntimeParameterSelection } from './runtimeSelections.js';
import { preparePageParameters, type PageParameterOptions } from './runtimePageParameters.js';
import type { AgentFormObject } from '@shenbi/schema';
import { createHash } from 'node:crypto';
import { runtimeCredentialHeaders } from './runtimeIdentity.js';
import {
  createLocodeScopeAuthorizer,
  RuntimeScopeError,
  type RuntimeScope,
} from './runtimeScope.js';
import {
  publishedPageActions,
  type PublishedPageAction,
  type IssuedPageAction,
} from './runtimePageActions.js';
import { RuntimePolicyError } from './runtimePolicy.js';
import type {
  PersonalTaskQueryService,
  PersonalTaskSummary,
} from '@local/claude-code-agent-runtime/core';

export interface NavigationReference {
  source: 'page' | 'menu' | 'task';
  id: string;
}
export interface NavigationTarget extends NavigationReference {
  /** Included only for the assistant workspace's action-discovery request. */
  assistantActions?: Record<string, PublishedPageAction>;
  pageAction?: IssuedPageAction;
  navigationId?: string;
  parameterRevision?: string;
  applicationId: string;
  pageId: string;
  title: string;
  description?: string;
  params: Record<string, string>;
  inputSchema?: Record<string, unknown>;
  parameterValues?: AgentFormObject;
  parameterIssue?: string;
  selections?: RuntimeParameterSelection[];
  parameterOptions?: PageParameterOptions;
  definitionDigest: string;
}
const record = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function navigationReader(
  scope: RuntimeScope,
  sourceHeaders: Headers,
  options: { baseUrl: string; fetch: typeof fetch },
  signal?: AbortSignal,
) {
  const headers = runtimeCredentialHeaders(sourceHeaders);
  headers.set('X-Locode-Application-Id', scope.applicationId);
  headers.set('X-Locode-Reference-Kind', 'legacy');
  return async (path: string) => {
    signal?.throwIfAborted();
    const response = await options.fetch(`${options.baseUrl}${path}`, {
      headers,
      cache: 'no-store',
      redirect: 'manual',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
        : AbortSignal.timeout(5000),
    });
    signal?.throwIfAborted();
    if (response.status >= 500) throw new RuntimeScopeError(503);
    if (!response.ok) throw new RuntimeScopeError(403);
    const payload = await response.json();
    signal?.throwIfAborted();
    if (payload?.code !== 0) throw new RuntimeScopeError(403);
    return payload.data;
  };
}

const PERSONAL_TASK_PAGE_SIZE = 50;
const PERSONAL_TASK_MAX_PAGES = 20;
const PERSONAL_TASK_PREVIEW_LIMIT = 50;
const PERSONAL_TASK_TYPE_LIMIT = 50;

function personalTaskType(row: Record<string, any>): string {
  const value = row.flowOptName || row.flowName;
  return (typeof value === 'string' && value.trim() ? value.trim() : '未命名流程').slice(0, 128);
}

/** Build an application-scoped, current-person-only read service for Agent Bubble. */
export function createLocodePersonalTaskQueryService(options: {
  baseUrl: string;
  fetch: typeof fetch;
}): PersonalTaskQueryService {
  return {
    async list(input): Promise<PersonalTaskSummary> {
      input.signal?.throwIfAborted();
      if (
        !input.userId ||
        !input.applicationId ||
        !input.topUnit ||
        !/^[a-f0-9]{64}$/.test(input.policyDigest)
      )
        throw new RuntimeScopeError(403);
      const authorized = await createLocodeScopeAuthorizer({
        baseUrl: () => options.baseUrl,
        fetch: options.fetch,
      })({
        applicationId: input.applicationId,
        userId: input.userId,
        manage: false,
        headers: input.headers,
        signal: input.signal,
      });
      if (authorized.topUnit !== input.topUnit || authorized.policy?.digest !== input.policyDigest)
        throw new RuntimePolicyError(409, 'Assistant configuration changed; create a new session.');

      const read = navigationReader(
        { applicationId: input.applicationId, topUnit: input.topUnit },
        input.headers,
        options,
        input.signal,
      );
      const tasks = new Map<string, { type: string; node: string }>();
      let complete = false;
      let expectedTotalRows: number | undefined;
      for (let pageNo = 1; pageNo <= PERSONAL_TASK_MAX_PAGES; pageNo++) {
        const query = new URLSearchParams({
          applicationId: input.applicationId,
          userCode: input.userId,
          pageNo: String(pageNo),
          pageSize: String(PERSONAL_TASK_PAGE_SIZE),
          orderBy: 'createTime desc,nodeInstId asc',
        });
        const data = await read(`/flow/task/userTasks?${query}`);
        if (!Array.isArray(data?.objList)) throw new RuntimeScopeError(503);
        if (data.objList.length > PERSONAL_TASK_PAGE_SIZE) throw new RuntimeScopeError(503);
        for (const row of data.objList as Record<string, any>[]) {
          if (
            row?.userCode !== input.userId ||
            row.applicationId !== input.applicationId ||
            row.nodeType !== 'C' ||
            (row.instState !== undefined && row.instState !== 'N')
          )
            continue;
          if (typeof row.nodeInstId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(row.nodeInstId))
            throw new RuntimeScopeError(503);
          const type = personalTaskType(row);
          const node = typeof row.nodeName === 'string' ? row.nodeName.trim().slice(0, 128) : '';
          tasks.set(row.nodeInstId, { type, node });
        }
        const totalRows = data.pageDesc?.totalRows;
        const hasDeclaredTotal = totalRows !== undefined;
        if (
          hasDeclaredTotal &&
          (!Number.isSafeInteger(totalRows) ||
            totalRows < 0 ||
            totalRows < (pageNo - 1) * PERSONAL_TASK_PAGE_SIZE + data.objList.length ||
            (totalRows > (pageNo - 1) * PERSONAL_TASK_PAGE_SIZE + data.objList.length &&
              data.objList.length < PERSONAL_TASK_PAGE_SIZE))
        )
          throw new RuntimeScopeError(503);
        if (pageNo === 1) expectedTotalRows = totalRows;
        else if (totalRows !== expectedTotalRows) throw new RuntimeScopeError(503);
        const hasMore = hasDeclaredTotal
          ? pageNo * PERSONAL_TASK_PAGE_SIZE < totalRows
          : data.objList.length === PERSONAL_TASK_PAGE_SIZE;
        if (!hasMore) {
          complete = true;
          break;
        }
      }

      const counts = new Map<string, number>();
      for (const task of tasks.values()) counts.set(task.type, (counts.get(task.type) ?? 0) + 1);
      const observedTasks = tasks.size;
      const previews = [...tasks.values()].slice(0, PERSONAL_TASK_PREVIEW_LIMIT);
      const sortedCounts = [...counts.entries()].sort(
        ([leftType, leftCount], [rightType, rightCount]) =>
          rightCount - leftCount || leftType.localeCompare(rightType),
      );
      return {
        totalTasks: complete ? observedTasks : null,
        observedTasks,
        summaryComplete: complete,
        itemsTruncated: observedTasks > previews.length,
        typeSummaryTruncated: sortedCounts.length > PERSONAL_TASK_TYPE_LIMIT,
        byType: sortedCounts
          .slice(0, PERSONAL_TASK_TYPE_LIMIT)
          .map(([type, count]) => ({ type, count })),
        tasks: previews,
      };
    },
  };
}

/** Discover existing authorized entrances and current personal tasks, without opening
 * pages or accepting a caller-supplied person. Loading rechecks the instance binding.
 */
export async function listRuntimeBusinessNavigation(
  input: {
    scope: RuntimeScope;
    userId: string;
    headers: Headers;
    source: 'menu' | 'task';
    pageNo: number;
    keyword?: string;
    signal?: AbortSignal | undefined;
  },
  options: { baseUrl: string; fetch: typeof fetch },
): Promise<{
  entries: { source: 'menu' | 'task'; id: string; title: string; description?: string }[];
  nextPage: number | null;
  truncated?: boolean;
}> {
  const maxPages = 20;
  if (!Number.isSafeInteger(input.pageNo) || input.pageNo < 1 || input.pageNo > maxPages)
    throw new RuntimeScopeError(400);
  const pagination = (hasMore: boolean) => ({
    nextPage: hasMore && input.pageNo < maxPages ? input.pageNo + 1 : null,
    ...(hasMore && input.pageNo === maxPages ? { truncated: true } : {}),
  });
  const read = navigationReader(input.scope, input.headers, options, input.signal);
  const keyword = input.keyword?.trim().toLocaleLowerCase() ?? '';
  const matches = (entry: { title: string; description?: string }) =>
    !keyword || `${entry.title} ${entry.description ?? ''}`.toLocaleLowerCase().includes(keyword);
  if (input.source === 'task') {
    const data = await read(
      `/flow/task/userTasks?${new URLSearchParams({
        applicationId: input.scope.applicationId,
        userCode: input.userId,
        pageNo: String(input.pageNo),
        pageSize: '50',
        orderBy: 'createTime desc,nodeInstId asc',
      })}`,
    );
    if (!Array.isArray(data?.objList) || data.objList.length > PERSONAL_TASK_PAGE_SIZE)
      throw new RuntimeScopeError(503);
    const entries = data.objList
      .filter(
        (row: any) =>
          row?.userCode === input.userId &&
          row.applicationId === input.scope.applicationId &&
          row.nodeType === 'C' &&
          (row.instState === undefined || row.instState === 'N') &&
          typeof row.nodeInstId === 'string' &&
          /^[A-Za-z0-9_-]{1,128}$/.test(row.nodeInstId),
      )
      .map((row: any) => ({
        source: 'task' as const,
        id: row.nodeInstId,
        title: [row.flowOptName || row.flowName, row.nodeName]
          .filter(Boolean)
          .join(' / ')
          .slice(0, 256),
      }))
      .filter(matches);
    return { entries, ...pagination(data.objList.length === 50) };
  }
  const tree = await read(`/sys/auth/modules/${encodeURIComponent(input.scope.applicationId)}`);
  const found = new Map<
    string,
    { source: 'menu'; id: string; title: string; description: string }
  >();
  const visit = (value: unknown, depth = 0) => {
    if (!value || typeof value !== 'object' || depth > 30) return;
    if (
      record(value) &&
      value.moduleType === 'O' &&
      (value.isInToolbar === true || value.isInToolbar === 'T') &&
      typeof value.moduleId === 'string' &&
      /^[A-Za-z0-9_-]{1,128}$/.test(value.moduleId) &&
      typeof value.pageCode === 'string' &&
      value.pageCode &&
      (value.applicationId === undefined || value.applicationId === input.scope.applicationId)
    )
      found.set(value.moduleId, {
        source: 'menu',
        id: value.moduleId,
        title: String(value.moduleName ?? '').slice(0, 256),
        description: typeof value.moduleDesc === 'string' ? value.moduleDesc.slice(0, 2000) : '',
      });
    for (const child of Object.values(value)) visit(child, depth + 1);
  };
  visit(tree);
  const entries = [...found.values()].filter(matches);
  const offset = (input.pageNo - 1) * 20;
  return {
    entries: entries.slice(offset, offset + 20),
    ...pagination(offset + 20 < entries.length),
  };
}

export function parseNavigationReferences(value: unknown): NavigationReference[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10) throw new RuntimeScopeError(400);
  const seen = new Set<string>();
  return value.map((item) => {
    if (
      !record(item) ||
      !['page', 'menu', 'task'].includes(item.source) ||
      typeof item.id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(item.id) ||
      Object.keys(item).some((key) => !['source', 'id'].includes(key)) ||
      seen.has(`${item.source}:${item.id}`)
    )
      throw new RuntimeScopeError(400);
    seen.add(`${item.source}:${item.id}`);
    return { source: item.source, id: item.id };
  });
}

/** Request-local adapter over existing menus, own tasks and published page definitions. */
export async function resolveRuntimeNavigation(
  input: {
    reference: NavigationReference;
    scope: RuntimeScope;
    userId: string;
    headers: Headers;
    expectedDigest?: string | undefined;
    params?: unknown;
    requireComplete?: boolean;
    includePageActions?: boolean;
  },
  options: { baseUrl: string; fetch: typeof fetch },
): Promise<NavigationTarget> {
  const { scope, reference } = input;
  const read = navigationReader(scope, input.headers, options);
  if (reference.source === 'page') {
    const query = new URLSearchParams({ applicationId: scope.applicationId });
    const page = await read(`/page/meta/entries/${encodeURIComponent(reference.id)}?${query}`);
    if (
      page?.applicationId !== scope.applicationId ||
      page?.topUnit !== scope.topUnit ||
      page?.pageId !== reference.id ||
      !/^[a-f0-9]{64}$/.test(page?.definitionDigest)
    )
      throw new RuntimeScopeError(403);
    if (input.expectedDigest && input.expectedDigest !== page.definitionDigest)
      throw new RuntimePolicyError(409, '页面已重新发布，请刷新后打开。');
    return {
      ...reference,
      applicationId: scope.applicationId,
      pageId: page.pageId,
      title: typeof page.title === 'string' ? page.title : page.pageId,
      description: typeof page.description === 'string' ? page.description : '',
      definitionDigest: page.definitionDigest,
      ...preparePageParameters(page, input.params, input.requireComplete),
      ...(input.includePageActions
        ? { assistantActions: publishedPageActions(page.assistantActions) }
        : {}),
    };
  }
  let pageId: string | undefined;
  let title = '';
  let description = '';
  const params: Record<string, string> = {};
  let binding: Record<string, any> = {};
  if (reference.source === 'menu') {
    const tree = await read(`/sys/auth/modules/${encodeURIComponent(scope.applicationId)}`);
    const visit = (value: unknown, depth = 0): void => {
      if (!value || typeof value !== 'object' || depth > 30) return;
      if (
        record(value) &&
        value.moduleId === reference.id &&
        value.moduleType === 'O' &&
        (value.applicationId === undefined || value.applicationId === scope.applicationId) &&
        (value.isInToolbar === true || value.isInToolbar === 'T')
      ) {
        pageId = typeof value.pageCode === 'string' ? value.pageCode : undefined;
        title = String(value.moduleName ?? '');
        description = typeof value.moduleDesc === 'string' ? value.moduleDesc.slice(0, 2000) : '';
      }
      for (const child of Object.values(value)) visit(child, depth + 1);
    };
    visit(tree);
  } else {
    let task: Record<string, any> | undefined;
    for (let pageNo = 1; pageNo <= 20; pageNo++) {
      const query = new URLSearchParams({
        applicationId: scope.applicationId,
        userCode: input.userId,
        pageNo: String(pageNo),
        pageSize: '50',
        orderBy: 'createTime desc,nodeInstId asc',
      });
      const data = await read(`/flow/task/userTasks?${query}`);
      if (!Array.isArray(data?.objList)) throw new RuntimeScopeError(503);
      task = data.objList.find(
        (row: any) =>
          row.nodeInstId === reference.id &&
          row.userCode === input.userId &&
          row.applicationId === scope.applicationId &&
          row.nodeType === 'C' &&
          (row.instState === undefined || row.instState === 'N'),
      );
      if (task || data.objList.length < 50) break;
      if (pageNo === 20) throw new RuntimeScopeError(503);
    }
    if (!task) throw new RuntimeScopeError(403);
    pageId = task.optApiId;
    title = [task.flowOptName || task.flowName, task.nodeName].filter(Boolean).join(' / ');
    // Read binding from this instance's node, never the latest workflow definition.
    const nodes = await read(
      `/flow/manager/instance/${encodeURIComponent(task.flowInstId)}/nodeList`,
    );
    const rows = Array.isArray(nodes) ? nodes : nodes?.objList;
    if (!Array.isArray(rows)) throw new RuntimeScopeError(503);
    const node = rows.find((row: any) => row.nodeInstId === reference.id);
    if (!node) throw new RuntimeScopeError(403);
    binding = record(node.optParamsJson) ? node.optParamsJson : {};
    if (binding.pageId) pageId = binding.pageId;
    params.nodeInstId = task.nodeInstId;
    params.flowInstId = task.flowInstId;
    const mappings = Array.isArray(binding.params)
      ? binding.params
      : Object.entries(binding.params ?? {}).map(([name, expr]) => ({ name, from: 'const', expr }));
    const flowResponse = mappings.some((m: any) => m.from === 'flow')
      ? await read(`/flow/manager/instance/${encodeURIComponent(task.flowInstId)}`)
      : {};
    const flow = flowResponse?.flowInst;
    if (
      mappings.some((m: any) => m.from === 'flow') &&
      (!record(flow) ||
        flow.flowInstId !== task.flowInstId ||
        flow.applicationId !== scope.applicationId)
    )
      throw new RuntimeScopeError(403);
    const flowFields = new Set([
      'flowInstId',
      'flowCode',
      'flowOptId',
      'flowOptName',
      'flowOptTag',
      'instState',
      'unitCode',
      'userCode',
      'moduleId',
      'applicationId',
    ]);
    const taskFields = new Set(['nodeInstId', 'flowInstId', 'userCode', 'grantor', 'taskId']);
    for (const mapping of mappings) {
      if (
        !record(mapping) ||
        !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(mapping.name) ||
        [
          'nodeInstId',
          'flowInstId',
          'userCode',
          'grantor',
          'token',
          'unit',
          'applicationId',
          'pageId',
          'fileId',
        ].includes(mapping.name)
      )
        throw new RuntimeScopeError(403);
      const from = mapping.from ?? 'const';
      const value =
        from === 'const'
          ? mapping.expr
          : from === 'task' && taskFields.has(mapping.expr)
            ? task[mapping.expr]
            : from === 'flow' && flowFields.has(mapping.expr)
              ? flow?.[mapping.expr]
              : undefined;
      if (typeof value !== 'string' && typeof value !== 'number') throw new RuntimeScopeError(403);
      params[mapping.name] = String(value);
    }
  }
  if (!pageId || !/^[A-Za-z0-9_-]{1,128}$/.test(pageId)) throw new RuntimeScopeError(403);
  const page = await read(`/page/info/definition/${encodeURIComponent(pageId)}`);
  if (
    page?.applicationId !== scope.applicationId ||
    // Older published pages omit topUnit. Application ownership has already been
    // authenticated; still reject an explicit conflicting tenant in newer payloads.
    (page?.topUnit !== undefined && page.topUnit !== scope.topUnit) ||
    typeof page?.pageId !== 'string' ||
    !page.page
  )
    throw new RuntimeScopeError(403);
  const definitionDigest = createHash('sha256')
    .update(JSON.stringify({ page, binding, params, title, description }))
    .digest('hex');
  if (input.expectedDigest && input.expectedDigest !== definitionDigest)
    throw new RuntimePolicyError(409, 'Page or task changed; refresh navigation candidates.');
  return {
    ...reference,
    applicationId: scope.applicationId,
    pageId: page.pageId,
    title: title || page.page.name || page.pageId,
    ...(description ? { description } : {}),
    params,
    definitionDigest,
  };
}
