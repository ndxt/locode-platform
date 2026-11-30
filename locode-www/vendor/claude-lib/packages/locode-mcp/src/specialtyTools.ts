import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import Ajv, { type ValidateFunction } from 'ajv';
import { LocodeBackendClient, resolveLocodeAuthFromEnv } from './client.js';

import {
  publicSearchProperties,
  publicReadProperties,
  proposalPublicFields,
  text,
  object,
  sourceRegion,
} from './specialtyPublicContract.js';

const operationId = {
  ...text,
  description:
    '由调用方在写入前生成并保存的唯一操作编号，例如 UUID。回查结果和重试相同请求时使用原编号。',
};
const candidateId = { ...text, description: '已登记的候选标识' };
const expectedRevision = { type: 'integer', minimum: 1, description: '最近一次回读的候选修订号' };
const ref = { ...text, description: '固定的 entryId@version' };
const contentHash = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const evidenceFields = {
  locator: { ...text, description: '材料版本和具体原文页段、条款或位置' },
  excerpt: { ...text, description: '允许保存在受限区内的证据摘录' },
  permission: { ...text, description: '资料权属人允许的处理、引用和传播范围' },
  allowExternalAgent: { const: true, description: '经资料权属人确认允许在当前外部 Agent 环境处理' },
};
const requiredEvidence = ['locator', 'permission', 'allowExternalAgent'];
const inlineEvidence = object(evidenceFields, requiredEvidence);
const candidateFields = {
  ...proposalPublicFields,
  evidence: { oneOf: [inlineEvidence, object({ sourceId: text }, ['sourceId'])] },
  rationale: {
    ...text,
    description:
      '记录查过的关键词或筛选条件、相关条目的 ref、采用或另立的理由、本次新增证据及待核差异。无相关命中时说明检索范围。',
  },
  suggestions: {
    type: 'array',
    description:
      '私有逐项建议。field 使用指向 entry 字段的 JSON Pointer，sourceRef 和 anchor 引用本条目来源。',
    items: object({ field: text, sourceRef: text, anchor: text, change: text, reason: text }, [
      'field',
      'sourceRef',
      'anchor',
      'change',
      'reason',
    ]),
  },
  baseRef: { ...ref, description: '修订已有条目时填写其现行基准版本；新条目省略。' },
};
const editKeys = ['entry', 'sources', 'evidence', 'rationale'];
const revisionFields = { candidateId, expectedRevision, operationId };

const tools = new Map<string, { action: string; definition: Tool; validate: ValidateFunction }>();
const validator = new Ajv({ strict: true });

function tool(
  action: string,
  description: string,
  properties: Record<string, object>,
  required: string[],
  readOnly: boolean,
) {
  const inputSchema = object(properties, required);
  const definition = {
    name: 'mcp__locode_domain_knowledge__' + action,
    description,
    inputSchema,
    annotations: {
      readOnlyHint: readOnly,
      destructiveHint: action === 'candidate_delete',
      idempotentHint: true,
      openWorldHint: false,
    },
  };
  tools.set(definition.name, { action, definition, validate: validator.compile(inputSchema) });
}

tool(
  'search',
  '按业务问题、标签和业务日期检索最新公开知识。来源编号、卡引用、条款、依据作用及适用对象匹配同一条引用。默认 discovery 区分准确命中（applicable）与供选择的关联材料（related）；核对 sourceMatch 和 matchedSourceRefs 中实际版次、条目及引用日期。只要严格结果时传 sourceMatchMode=strict，作硬性依据前按 entry.entryId 精读锚点。比较 watermark 与 confirmedSeq，索引追平后复查。用原条件和 nextCursor 续页。零命中时换词或放宽筛选。',
  publicSearchProperties,
  [],
  true,
);
tool('facets', '读取已发行条目的分类及数量。', {}, [], true);
tool(
  'read',
  '按稳定条目 ID 精读最新公开正文与来源。按 sourceRefs 的 claim、role、subjects、validity 和 supports 将结论与来源卡的 anchor 对应，历史缺项保持待核。编修时以 ref 和 contentHash 核对基线。',
  publicReadProperties,
  ['entryId'],
  true,
);
tool(
  'source_register',
  '手工登记获准的材料定位、摘录和许可，供后续候选引用。',
  {
    ...evidenceFields,
    operationId,
  },
  [...requiredEvidence, 'operationId'],
  false,
);
tool(
  'candidate_list',
  '按更新时间从新到旧列出获准由当前 Agent 处理的维护记录。返回当前页摘要 items、匹配总数 total、offset 和 limit。使用 candidate_read 查看完整内容及证据。',
  {
    status: { enum: ['draft', 'published', 'withdrawn'], description: '省略时查询全部状态。' },
    updatedFrom: {
      type: 'integer',
      minimum: 0,
      description: '更新时间下界，含该时刻。Unix 毫秒。',
    },
    updatedBefore: {
      type: 'integer',
      minimum: 0,
      description: '更新时间上界，不含该时刻。Unix 毫秒。',
    },
    offset: { type: 'integer', minimum: 0, maximum: 2147483647, default: 0 },
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 30 },
  },
  [],
  true,
);
tool(
  'candidate_read',
  '查看候选的修订号、内容摘要和来源证据。直接发布时使用本次回读的修订号和内容摘要。',
  { candidateId },
  ['candidateId'],
  true,
);
tool(
  'candidate_create',
  '建立受限候选，保存拟公开内容、来源卡和私有证据。先 search、read 并在 rationale 写明处置依据。完全覆盖时直接复用。同一问题补证或修订沿用 entryId，填写现行 baseRef。独立问题新建，相关条目用 relations 引用。',
  {
    ...candidateFields,
    operationId,
  },
  [...editKeys, 'operationId'],
  false,
);
tool(
  'candidate_update',
  '先读原候选，将新证据与现行相关条目对照，再按 expectedRevision 更新内容、来源及 rationale。出现基线或修订冲突时，重新检索、回读后调整。',
  {
    ...candidateFields,
    ...revisionFields,
  },
  Object.keys(revisionFields),
  false,
);
tool(
  'merge_preview',
  '展示候选相对其 baseRef 的差异。结合最新检索结果复核基线、新增结论、来源锚点和关联。并发变更后更新候选并重新预览。',
  { candidateId },
  ['candidateId'],
  true,
);
tool(
  'candidate_delete',
  '按最近回读的修订号删除待发布候选。',
  revisionFields,
  Object.keys(revisionFields),
  false,
);
tool(
  'operation_read',
  '写入超时、断线或结果不明时，由原操作者用写入请求里的 operationId 查询结果。release_publish_batch 的回执及待确认的发行均须使用原渠道回查。',
  { operationId },
  ['operationId'],
  true,
);
tool(
  'release_publish',
  '将指定修订直接发布。先复查同题条目，再经 candidate_read、merge_preview 确认基线和新增证据，传回 expectedRevision 和 contentHash。若基线已变，重新检索和比对后再发布。',
  {
    ...revisionFields,
    contentHash,
  },
  [...Object.keys(revisionFields), 'contentHash'],
  false,
);

tool(
  'release_publish_batch',
  '一次发行同批候选的新增和修订。逐项查重、回读候选并核对差异后，按固定顺序一次提交本次导入的全部待发行项，每个知识条目限一项。任一项冲突须重新核对清单。结果未知时用原 operationId 查回执或原样重试。',
  {
    operationId,
    items: {
      type: 'array',
      minItems: 1,
      items: object({ candidateId, expectedRevision, contentHash }, [
        'candidateId',
        'expectedRevision',
        'contentHash',
      ]),
    },
  },
  ['operationId', 'items'],
  false,
);

tool(
  'entry_source_region_publish',
  '批量补录同一来源地区，为指定的最新版本分别发行后继版本。先核对条目来源，按固定引用与摘要提交，每批最多 100 条。',
  {
    entries: {
      type: 'array',
      minItems: 1,
      maxItems: 100,
      items: object({ ref, expectedHash: contentHash }, ['ref', 'expectedHash']),
    },
    sourceRegion,
    operationId,
  },
  ['entries', 'sourceRegion', 'operationId'],
  false,
);

export function isSpecialtyTool(name: string): boolean {
  return tools.has(name);
}

export function isSpecialtyUsage(): boolean {
  const usage = process.env.LOCODE_MCP_USAGE?.trim();
  if (!usage || usage === 'project') return false;
  if (usage === 'specialty') return true;
  throw new Error('LOCODE_MCP_USAGE must be project or specialty.');
}

export function createSpecialtyToolsFromEnv(): SpecialtyTools {
  const baseUrl = process.env.LOCODE_BASE_URL?.trim();
  if (!baseUrl) throw new Error('Specialty mode requires LOCODE_BASE_URL.');
  const auth = resolveLocodeAuthFromEnv(process.env);
  if (auth?.kind !== 'bearer') {
    throw new Error('Specialty mode requires LOCODE_AUTH_MODE=bearer and LOCODE_AUTH_TOKEN.');
  }
  return new SpecialtyTools(
    new LocodeBackendClient({ baseUrl, apiPrefix: process.env.LOCODE_API_PREFIX?.trim(), auth }),
  );
}

/** The existing stdio server shares its Java client; no application or tenant is selected. */
export class SpecialtyTools {
  constructor(private readonly client: LocodeBackendClient) {}

  private async actions(signal?: AbortSignal): Promise<Set<string>> {
    const current = await this.client.request<{ actions: string[]; channel: string }>(
      '/specialty/capabilities',
      {
        method: 'GET',
        signal,
        timeoutMs: 3000,
      },
    );
    if (!Array.isArray(current?.actions))
      throw new Error('Invalid knowledge capabilities response.');
    if (current.channel === 'mcp') return new Set(current.actions);
    // Browser session credentials cannot be used to access private evidence via an external model.
    return new Set(
      current.actions.filter((action) => ['facets', 'search', 'read'].includes(action)),
    );
  }

  async list(signal?: AbortSignal): Promise<Tool[]> {
    const allowed = await this.actions(signal);
    return [...tools.values()]
      .filter((tool) => allowed.has(tool.action))
      .map((tool) => tool.definition);
  }

  async call(name: string, args: unknown, signal?: AbortSignal): Promise<unknown> {
    const tool = tools.get(name);
    if (!tool || !(await this.actions(signal)).has(tool.action))
      throw new Error('Knowledge tool is not available to this identity.');
    const body = args ?? {};
    if (!tool.validate(body)) throw new Error(validator.errorsText(tool.validate.errors));
    if (tool.action === 'release_publish_batch') {
      const { items } = body as { items: { candidateId: string }[] };
      if (new Set(items.map((item) => item.candidateId)).size !== items.length)
        throw new Error('Each candidateId may appear only once in an import.');
    }
    return this.client.request('/specialty/' + tool.action, { method: 'POST', body, signal });
  }
}
