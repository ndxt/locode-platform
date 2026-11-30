const text = { type: 'string', minLength: 1 };
const textList = { type: 'array', items: text };
const filter = { oneOf: [text, textList] };
const customerType = { enum: ['government', 'public-institution', 'enterprise', 'other'] };
const customerOwnership = { enum: ['state-owned', 'private', 'other'] };
const customerSize = { enum: ['large', 'sme'] };

function object(properties: Record<string, object>, required: string[] = []) {
  return { type: 'object' as const, properties, required, additionalProperties: false };
}

const record = { type: 'object' };
const sourceRole = {
  enum: ['primary', 'transition', 'context'],
  description: '直接依据、过渡依据或背景依据。',
};
const day = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const validity = {
  oneOf: [
    object({ mode: { const: 'period' }, from: day, until: day }, ['mode', 'from']),
    object({ mode: { enum: ['reference', 'unknown'] } }, ['mode']),
  ],
  description:
    '业务适用期。period 起日含、止日不含；reference 表示无固定时段的参考，unknown 表示时期待核实。',
};
const sourceRef = object(
  {
    ref: { ...text, description: '公开来源卡固定标识 sourceId@version。' },
    anchor: { ...text, description: '该卡上实际支撑本项结论的锚点 ID。' },
    contentHash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    supports: {
      type: 'array',
      minItems: 1,
      items: { type: 'string', pattern: '^(?:/(?:[^~/]|~[01])*)*$' },
      description: '可解析到条目现有字段的 JSON Pointer；整条根指针为空字符串。',
    },
    claim: { ...text, description: '用自己的话写出该锚点所支持的具体结论。' },
    role: sourceRole,
    subjects: { ...textList, minItems: 1, description: '这条结论适用的业务对象或版本范围。' },
    validity,
  },
  ['ref', 'anchor', 'supports', 'claim', 'role', 'subjects', 'validity'],
);

const card = {
  schemaVersion: { const: '1' },
  sourceId: text,
  version: text,
  title: text,
  issuer: text,
  publishedOn: day,
  officialUrl: { ...text, pattern: '^https?://' },
  anchors: {
    type: 'array',
    minItems: 1,
    items: object({ id: text, locator: text, text }, ['id', 'locator']),
  },
};
const requiredCard = ['schemaVersion', 'sourceId', 'version', 'title', 'sourceKind', 'anchors'];
const requiredOfficial = [...requiredCard, 'issuer', 'publishedOn', 'officialUrl'];
const documentNumber = { ...text, description: '正式文号或标准号，填写发布机关所用的真实编号。' };
const publicCard = {
  oneOf: [
    object(
      { ...card, sourceKind: { enum: ['policy', 'legislation', 'standard'] }, documentNumber },
      [...requiredOfficial, 'documentNumber'],
    ),
    object(
      {
        ...card,
        sourceKind: { enum: ['policy', 'legislation'] },
        documentNumberStatus: { const: 'unnumbered' },
      },
      [...requiredOfficial, 'documentNumberStatus'],
    ),
    object(
      {
        ...card,
        sourceKind: { enum: ['project-experience', 'synthetic-example'] },
        documentNumber,
      },
      requiredCard,
    ),
  ],
  description:
    '公开来源卡。无正式文号的政府文件须标明 unnumbered，提供发布机构、题名、发布日期和官方网页。',
};
const sourceRegion = {
  ...text,
  maxLength: 161,
  pattern: '^[^/]{1,80}(/[^/]{1,80})?$',
  description: '知识来源的省级行政区或省/市，例如“江苏省”或“江苏省/南京市”。',
};
const entryProperties = {
  schemaVersion: { const: '1' },
  entryId: text,
  version: text,
  kind: {
    enum: [
      'term',
      'business-rule',
      'business-pattern',
      'ontology-fragment',
      'table-pattern',
      'acceptance-method',
    ],
  },
  title: text,
  summary: text,
  bodyMarkdown: text,
  aliases: textList,
  tags: object({ industry: textList, business: textList }, ['industry', 'business']),
  applicability: {
    ...object({ conditions: textList, exceptions: textList, validity }, [
      'conditions',
      'exceptions',
      'validity',
    ]),
    description: '按资料填写业务条件、例外和时效。',
  },
  details: {
    ...record,
    description: '对应 kind 的结构，例如 acceptance-method 的 cases 每项含 given 和 expect。',
  },
  generationTargets: textList,
  generationGuidance: record,
  sourceRefs: {
    type: 'array',
    minItems: 1,
    items: sourceRef,
  },
  relations: { type: 'array', items: record },
  openQuestions: textList,
};
export const publicSearchProperties = {
  query: text,
  documentNumber: {
    ...text,
    description:
      '正式文号或标准号。默认检索优先精确匹配标准版次，也能按未注明年份的系列号查找各版。严格模式精确匹配编号。',
  },
  clause: { ...text, description: '按同一引用上的条款筛选，与 documentNumber 或 sourceRef 同传。' },
  sourceRef: {
    ...text,
    description:
      '来源卡固定引用 sourceId@version，可追加 #anchor。标准号看文号，卡版本看 ref。与业务日期同查时，默认优先直接依据，可通过 sourceRole 指定其他作用。',
  },
  sourceMatchMode: {
    enum: ['discovery', 'strict'],
    description:
      '默认 discovery 将符合条件的依据排在前面，同时保留关联版本或日期供开发者选择。strict 仅返回符合所给条件的结果。用 sourceMatch、matchedSourceRefs 识别每条出处的匹配程度，按其实际版次和日期精读。只按关键词与日期查找时，entryDateMatch 表达条目时效，只有日期时按时段筛选。',
  },
  sourceRole,
  sourceSubject: { ...text, description: '在同一引用上核对一个适用对象。' },
  industry: filter,
  business: filter,
  customerType,
  customerOwnership,
  customerSize,
  sourceRegion,
  date: { ...text, description: '单个业务日期 YYYY-MM-DD，与日期范围互斥' },
  dateFrom: { ...text, description: '业务日期范围起点 YYYY-MM-DD，含当天' },
  dateTo: { ...text, description: '业务日期范围终点 YYYY-MM-DD，含当天' },
  kind: text,
  target: text,
  cursor: { ...text, description: '同一检索条件返回的 nextCursor。过期后从第一页重新检索。' },
  offset: {
    type: 'integer',
    minimum: 0,
    maximum: 9999,
    description: '浅页起点。offset + limit 不超过 10000。用 cursor 时省略。',
  },
  limit: { type: 'integer', minimum: 1, maximum: 200 },
};
export const publicReadProperties = {
  entryId: { ...text, pattern: '^[a-z0-9][a-z0-9._-]{0,95}$' },
};
export const proposalPublicFields = {
  entry: object(
    {
      ...entryProperties,
      sourceRegion,
      customerContext: {
        ...object(
          { organizationType: customerType, ownership: customerOwnership, size: customerSize },
          ['organizationType'],
        ),
        if: { properties: { organizationType: { const: 'enterprise' } } },
        else: { properties: { ownership: false, size: false } },
        description: '案例客户背景。企业可选填所有制和规模，信息不明时省略相应字段。',
      },
    },
    Object.keys(entryProperties),
  ),
  sources: {
    type: 'array',
    minItems: 1,
    items: publicCard,
  },
  tagDefinitions: {
    type: 'array',
    description: '随条目一起发布的标签名称和同义词。',
    items: object(
      {
        dimension: { enum: ['industry', 'business'] },
        tagId: text,
        label: text,
        aliases: textList,
      },
      ['dimension', 'tagId', 'label', 'aliases'],
    ),
  },
};
export { object, text, sourceRegion };
