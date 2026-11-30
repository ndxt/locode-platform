import type { RuntimeTool } from '@local/claude-code-agent-runtime/browser';
import {
  publicReadProperties,
  publicSearchProperties,
  proposalPublicFields,
} from '@local/claude-code-agent-locode-mcp/browser';

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : {};
const nonblank = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const stringField = { type: 'string', minLength: 1 };
const entryRef = /^[a-z0-9][a-z0-9._-]{0,95}@(0|[1-9][0-9]{0,8})(\.(0|[1-9][0-9]{0,8})){2}$/;
const contentHash = /^[a-f0-9]{64}$/;
const prefix = 'mcp__locode_domain_knowledge__';
export const SPECIALTY_READ_TOOL_NAMES = [prefix + 'search', prefix + 'read'];
const knowledge =
  '(?:领域(?:中心|知识(?:中心|库)?)|domain knowledge(?: center| base)?|specialty catalog)';
const verb =
  '(?:检索|查询|搜索|查找|查阅|参考|使用|读取|精读|比对|查重|搜|查|search|look up|consult|compare|read|use)';
const requestPattern = new RegExp(
  `${verb}.{0,48}?${knowledge}|${knowledge}.{0,18}?${verb}` +
    '|(?:整理|生成|提取|修订|起草|curate|generate|extract|revise|draft).{0,32}?(?:领域知识|domain knowledge)',
  'i',
);

const declinesSearch =
  /(?:不(?:用|必|要|需|想|再)|不希望|不要再|没必要|无需|别|暂缓|暂不|跳过|取消|do not|don't|without|skip|never).{0,28}(?:检索|搜索|查|比对|参考|用|领域|search|consult|compar|domain knowledge)/i;

export function requestsSpecialty(
  text: string,
  previousAssistant = '',
  alreadyRequested = false,
): boolean {
  // Quoted instructions are often the material to translate, explain, or compare.
  const user = text
    .replace(/“[^”]*”|「[^」]*」|‘[^’]*’|"[^"\n]*"|`[^`\n]*`/gu, (quote) =>
      requestPattern.test(quote) || declinesSearch.test(quote) ? ' ' : quote,
    )
    .trim();
  if (declinesSearch.test(user)) return false;
  if (alreadyRequested) return true;
  if (
    /^(?:请\s*|please\s+)?(?:解释|描述|讨论|说明|演示|翻译|分析是否|explain|describe|translate|discuss)\s*/i.test(
      user,
    )
  )
    return false;
  if (
    new RegExp(
      '(?:是否|要不要|如果|何时|为什么|如何|how (?:to|do)|whether|if you)\\s*.{0,12}' +
        '(?:' +
        verb +
        '|' +
        knowledge +
        ')',
      'i',
    ).test(user)
  )
    return false;
  if (requestPattern.test(user)) return true;
  const accepted =
    /^(?:好的?|可以|同意|是的?|需要|请检索|确认|行|yes(?: please)?|ok(?:ay)?|please do)(?:[，,\s]*(?:请)?(?:先)?(?:帮我)?(?:查一下|查查|检索一下|搜索一下))?[。！!，,.\s]*$/i;
  const lastSentence = previousAssistant.trim().match(/[^。！？.!?\n]+[？?]$/)?.[0] ?? '';
  return (
    accepted.test(user) &&
    requestPattern.test(lastSentence) &&
    /是否|要不要|需要|愿意|可以|shall I|should I|would you like/i.test(lastSentence)
  );
}

/** The host supplies its project ID. The model only supplies the draft changes. */
export type SpecialtyPreview = {
  applicationId: string;
  items: Fields[];
  removeItemIds?: string[];
  noKnowledgeReason?: string;
};
type Request = (action: 'search' | 'read', body: Fields, signal: AbortSignal) => Promise<unknown>;
type Turn = {
  sessionId: string;
  catalog: boolean;
};

const itemSchema = {
  type: 'object',
  properties: {
    ...proposalPublicFields,
    itemId: stringField,
    artifactRef: stringField,
    anchor: stringField,
    permission: stringField,
    excerpt: stringField,
    proposal: { enum: ['add', 'revise', 'reuse'] },
    rationale: stringField,
    targetRef: { type: 'string', pattern: entryRef.source },
    baseHash: { type: 'string', pattern: contentHash.source },
  },
  required: [
    'itemId',
    'artifactRef',
    'anchor',
    'permission',
    'excerpt',
    'proposal',
    'rationale',
    'entry',
    'sources',
  ],
  additionalProperties: false,
};

export class LocodeSpecialtySession {
  private turn?: Turn;

  constructor(
    readonly applicationId: string,
    private request: Request,
    private preview: (value: SpecialtyPreview) => Promise<unknown>,
  ) {}

  begin(sessionId: string, text: string, previous: string) {
    this.turn = { sessionId, catalog: requestsSpecialty(text, previous) };
  }

  supplement(sessionId: string, text: string) {
    if (this.turn?.sessionId === sessionId) {
      this.turn.catalog = requestsSpecialty(text, '', this.turn.catalog);
    }
  }

  finish() {
    this.turn = undefined;
  }

  async run(
    action: 'search' | 'read' | 'submission_preview',
    input: unknown,
    sessionId: string,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    const turn = this.turn;
    if (!turn || turn.sessionId !== sessionId)
      throw new Error('This tool requires the current agent session and user turn.');
    const body = fields(input);
    if (action === 'submission_preview') {
      if (!Array.isArray(body.items)) throw new Error('Provide the proposed items.');
      const items = body.items.map(fields);
      const removeIds = body.removeItemIds === undefined ? [] : body.removeItemIds;
      if (
        !Array.isArray(removeIds) ||
        !removeIds.every(nonblank) ||
        new Set(removeIds).size !== removeIds.length
      )
        throw new Error('Provide unique, nonblank draft item IDs to remove.');
      if (
        items.length || removeIds.length
          ? body.noKnowledgeReason !== undefined
          : !nonblank(body.noKnowledgeReason)
      )
        throw new Error('Give a specific noKnowledgeReason only when there are no reusable items.');
      const ids = new Set<unknown>(removeIds);
      for (const item of items) {
        if (
          itemSchema.required
            .filter((k) => !['entry', 'sources'].includes(k))
            .some((k) => !nonblank(item[k])) ||
          !Object.keys(fields(item.entry)).length ||
          !Array.isArray(item.sources) ||
          !item.sources.length ||
          ids.has(item.itemId) ||
          !['add', 'revise', 'reuse'].includes(String(item.proposal))
        )
          throw new Error(
            'Each unique item needs a public entry, sources, private source path, excerpt, permission and rationale.',
          );
        ids.add(item.itemId);
        if (
          item.proposal !== 'add' &&
          (!nonblank(item.targetRef) ||
            !entryRef.test(item.targetRef) ||
            !nonblank(item.baseHash) ||
            !contentHash.test(item.baseHash))
        )
          throw new Error('Use the exact targetRef and baseHash from the current public entry.');
      }
      await this.preview({
        applicationId: this.applicationId,
        items,
        ...(removeIds.length ? { removeItemIds: removeIds } : {}),
        ...(nonblank(body.noKnowledgeReason)
          ? { noKnowledgeReason: body.noKnowledgeReason.trim() }
          : {}),
      });
      return { saved: items.length, ...(removeIds.length ? { removeItemIds: removeIds } : {}) };
    }
    if (!turn.catalog)
      throw new Error(
        'Public domain knowledge requires a request from the developer for this task.',
      );
    if (action === 'read' && !nonblank(body.entryId)) throw new Error('Provide an entryId.');
    if (
      action === 'search' &&
      !Object.keys(body).some(
        (k) => !['offset', 'limit', 'cursor', 'sourceMatchMode'].includes(k) && body[k],
      )
    )
      throw new Error('Provide a topic or search filter.');
    const result = fields(await this.request(action, body, signal));
    signal.throwIfAborted();
    if (turn !== this.turn || !turn.catalog)
      throw new Error('This public catalog request is no longer active.');
    if (action === 'search') {
      if (
        !Array.isArray(result.items) ||
        !Number.isSafeInteger(result.watermark) ||
        result.watermark !== result.confirmedSeq ||
        !Number.isSafeInteger(result.total) ||
        (Number(result.total) > 0 && !body.offset && !body.cursor && !result.items.length)
      )
        throw new Error('The search page does not reflect the current public catalog.');
      if (result.items.some((row) => !nonblank(fields(fields(row).entry).entryId)))
        throw new Error('Missing public entry ID in search result.');
    } else {
      if (
        fields(result.entry).entryId !== body.entryId ||
        !nonblank(result.ref) ||
        !entryRef.test(result.ref) ||
        !result.ref.startsWith(body.entryId + '@') ||
        typeof result.contentHash !== 'string' ||
        !contentHash.test(result.contentHash)
      )
        throw new Error('Invalid current public knowledge reference.');
    }
    return result;
  }

  tools(): RuntimeTool[] {
    const definitions = [
      {
        action: 'search',
        description:
          'Search public domain knowledge for the requested task. Discovery ranks applicable evidence first and can return related editions or dates as design references. Present their actual versions and dates for the developer to choose. Inspect sourceMatch and matchedSourceRefs; keyword plus date without source filters uses entryDateMatch. Use strict search and read the cited clause before treating it as binding.',
        properties: publicSearchProperties,
        required: [],
      },
      {
        action: 'read',
        description:
          'Read the current public entry by entryId. Check each sourceRefs claim, role, subjects, validity and supported fields against its cited anchor. Historical references can lack these annotations.',
        properties: publicReadProperties,
        required: ['entryId'],
      },
      {
        action: 'submission_preview',
        description:
          'Update the current project draft by stable itemId. To remove existing draft items, pass removeItemIds. A completed assessment with no proposals can save empty items and a noKnowledgeReason.',
        properties: {
          items: { type: 'array', items: itemSchema },
          removeItemIds: { type: 'array', items: stringField, uniqueItems: true },
          noKnowledgeReason: stringField,
        },
        required: ['items'],
      },
    ] as const;
    return definitions.map(({ action, description, properties, required }) => {
      const session = this;
      return {
        name: prefix + action,
        description,
        searchTerms: ['领域中心', '领域知识', '入库预览', 'domain knowledge', 'submission'],
        inputSchema: {
          type: 'object',
          properties,
          required: [...required],
          additionalProperties: false,
        },
        effects: {
          workspace: action === 'submission_preview' ? 'write' : 'none',
          external: action === 'read' || action === 'search' ? 'read' : 'none',
        },
        async *execute(input, ctx) {
          yield* [];
          try {
            const data = await session.run(
              action,
              input,
              ctx.services.sessionId,
              ctx.services.abortSignal,
            );
            return { content: JSON.stringify(data), data };
          } catch (error) {
            return {
              isError: true,
              content: error instanceof Error ? error.message : String(error),
            };
          }
        },
      };
    });
  }
}
