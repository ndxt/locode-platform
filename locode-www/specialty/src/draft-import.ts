import { customerFacets, sourceRoles, type Draft, type SourceRef, type Source } from './types';

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function nonblank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function sourceCards(value: unknown): value is Source[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((card) => object(card) && Array.isArray(card.anchors) && card.anchors.every(object))
  );
}

function validPeriod(value: unknown): boolean {
  if (!object(value)) return false;
  if (value.mode === 'reference' || value.mode === 'unknown')
    return Object.keys(value).length === 1;
  const day = (v: unknown): v is string => {
    if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/u.test(v)) return false;
    const date = new Date(v + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().startsWith(v + 'T');
  };
  return (
    value.mode === 'period' &&
    day(value.from) &&
    (value.until === undefined || (day(value.until) && value.from < value.until)) &&
    Object.keys(value).every((key) => ['mode', 'from', 'until'].includes(key))
  );
}

function hasPointer(root: unknown, path: string): boolean {
  if (path === '') return true;
  if (!path.startsWith('/') || /~(?:[^01]|$)/u.test(path)) return false;
  let value = root;
  for (const name of path.slice(1).split('/')) {
    const key = name.replace(/~1/g, '/').replace(/~0/g, '~');
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, key)) return false;
    if (Array.isArray(value) && !/^(0|[1-9]\d*)$/u.test(key)) return false;
    value = (value as Record<string, unknown>)[key];
  }
  return true;
}

const placeholderNumbers = new Set([
  '无',
  '无文号',
  '无编号',
  '未编号',
  '未编文号',
  '暂无',
  '不详',
  '未知',
  '无正式文号',
  '不适用',
  'unknown',
  'none',
  'null',
  'n/a',
  'na',
  'unnumbered',
  '-',
  '—',
]);

/** Keep supplied hashes, except when an inherited hash belongs to a card that was edited. */
export function editedCitations(
  refs: SourceRef[],
  cards: Source[],
  originalRefs: SourceRef[],
  originalCards: Source[],
): SourceRef[] {
  return refs.map((ref) => {
    if (!ref.contentHash || !originalRefs.some((old) => old.contentHash === ref.contentHash))
      return ref;
    const isTarget = (card: Source) => card.sourceId + '@' + card.version === ref.ref;
    const prior = originalCards.find(isTarget);
    if (prior && JSON.stringify(prior) === JSON.stringify(cards.find(isTarget))) return ref;
    const citation = { ...ref };
    delete citation.contentHash;
    return citation;
  });
}

export function checkSourceEvidence(
  entry: Draft['entry'],
  sources: Draft['sources'],
  forWrite: boolean,
) {
  if (!sourceCards(sources)) throw new Error('请在 sources 中提供公开来源卡及其锚点。');
  if (!Array.isArray(entry.sourceRefs) || !entry.sourceRefs.length)
    throw new Error('请填写 entry.sourceRefs，至少引用一处公开来源锚点。');
  for (const [i, link] of entry.sourceRefs.entries()) {
    const problem = (key: string) => new Error(`请检查 entry.sourceRefs[${i}].${key}。`);
    if (!object(link) || !nonblank(link.ref) || !nonblank(link.anchor))
      throw problem('ref / anchor');
    if (
      !sources.some(
        (card) =>
          card.sourceId + '@' + card.version === link.ref &&
          card.anchors.some((a) => a.id === link.anchor),
      )
    )
      throw problem('ref / anchor');
    if ((forWrite || link.claim !== undefined) && !nonblank(link.claim))
      throw problem('claim（所支持的结论）');
    if (
      (forWrite || link.role !== undefined) &&
      (!link.role || !Object.hasOwn(sourceRoles, link.role))
    )
      throw problem('role（依据作用）');
    if (
      (forWrite || link.subjects !== undefined) &&
      (!Array.isArray(link.subjects) || !link.subjects.length || !link.subjects.every(nonblank))
    )
      throw problem('subjects（适用对象）');
    if ((forWrite || link.validity !== undefined) && !validPeriod(link.validity))
      throw problem('validity（结论适用期）');
    if (
      (forWrite || link.supports !== undefined) &&
      (!strings(link.supports) ||
        !link.supports.length ||
        (forWrite && !link.supports.every((path) => hasPointer(entry, path))))
    )
      throw problem('supports（有效的条目字段路径）');
  }
  for (const card of sources) {
    const government = ['legislation', 'policy'].includes(card.sourceKind);
    if (
      card.documentNumberStatus !== undefined &&
      (!government ||
        card.documentNumberStatus !== 'unnumbered' ||
        card.documentNumber !== undefined)
    )
      throw new Error(
        '仅无文号的法律法规或政策可填 documentNumberStatus: unnumbered，并须省略 documentNumber。',
      );
    if (government || card.sourceKind === 'standard') {
      if (![card.title, card.issuer, card.publishedOn, card.officialUrl].every(nonblank))
        throw new Error('请提供公开来源的题名、发布机构、发布日期和官方出处。');
      if (!card.documentNumberStatus && !nonblank(card.documentNumber))
        throw new Error('请填写真实文号或标准号；无文号政府文件可明确选择未编文号。');
    }
    if (
      forWrite &&
      card.documentNumber &&
      placeholderNumbers.has(card.documentNumber.replace(/\s/gu, '').toLowerCase())
    )
      throw new Error('文号不能使用占位文字。请提供真实编号，或标明政府文件未编文号。');
    if (forWrite && card.officialUrl) {
      let official: URL | undefined;
      try {
        official = new URL(card.officialUrl);
      } catch {
        /* display the same field error */
      }
      if (
        !official ||
        !['http:', 'https:'].includes(official.protocol) ||
        !official.hostname ||
        official.username ||
        official.password
      )
        throw new Error('官方出处须为不含账号信息的 HTTP 或 HTTPS 网址。');
    }
  }
}

function validCustomerContext(value: unknown): boolean {
  if (!object(value)) return false;
  const { organizationType } = value;
  return (
    typeof organizationType === 'string' &&
    Object.hasOwn(customerFacets.customerType.values, organizationType) &&
    Object.keys(value).every(
      (key) =>
        key === 'organizationType' ||
        (organizationType === 'enterprise' &&
          (key === 'ownership' || key === 'size') &&
          typeof value[key] === 'string' &&
          Object.hasOwn(
            customerFacets[key === 'ownership' ? 'customerOwnership' : 'customerSize'].values,
            value[key],
          )),
    )
  );
}

function isDraftEntry(entry: unknown): entry is Draft['entry'] {
  return (
    object(entry) &&
    ['schemaVersion', 'entryId', 'version', 'kind', 'title', 'summary', 'bodyMarkdown'].every(
      (key) => typeof entry[key] === 'string',
    ) &&
    object(entry.tags) &&
    strings(entry.tags.industry) &&
    strings(entry.tags.business) &&
    Array.isArray(entry.sourceRefs) &&
    entry.sourceRefs.every(object) &&
    strings(entry.generationTargets) &&
    object(entry.details) &&
    object(entry.generationGuidance)
  );
}

export function readDraft(value: unknown): Draft {
  if (!object(value)) throw new Error('请选择包含单个候选的 JSON 文件。');
  const { entry, sources, evidence, rationale, baseRef, suggestions, tagDefinitions } = value;
  if (!isDraftEntry(entry)) throw new Error('请检查 entry 中的条目结构和标签。');
  const scope = entry.applicability;
  if (
    !object(scope) ||
    !strings(scope.conditions) ||
    !strings(scope.exceptions) ||
    !object(scope.validity) ||
    typeof scope.validity.mode !== 'string' ||
    Object.keys(scope).some((key) => !['conditions', 'exceptions', 'validity'].includes(key))
  )
    throw new Error('请检查 entry.applicability，仅填写 conditions、exceptions 和 validity。');
  if (entry.customerContext !== undefined && !validCustomerContext(entry.customerContext))
    throw new Error('请检查 entry.customerContext 中的客户类型。企业所有制和规模只适用于企业。');
  if (!sourceCards(sources)) throw new Error('请在 sources 中提供公开来源卡及其锚点。');
  checkSourceEvidence(entry, sources, false);
  if (
    !object(evidence) ||
    typeof evidence.locator !== 'string' ||
    !evidence.locator.trim() ||
    typeof evidence.permission !== 'string' ||
    !evidence.permission.trim() ||
    ('excerpt' in evidence && typeof evidence.excerpt !== 'string') ||
    ('sourceId' in evidence &&
      (typeof evidence.sourceId !== 'string' || !evidence.sourceId.trim())) ||
    ('allowExternalAgent' in evidence && typeof evidence.allowExternalAgent !== 'boolean') ||
    Object.keys(evidence).some(
      (key) =>
        !['locator', 'permission', 'excerpt', 'allowExternalAgent', 'sourceId'].includes(key),
    )
  )
    throw new Error(
      '请检查 evidence。材料定位和取材许可须为非空文本，摘录为选填文本，外部 Agent 许可须为布尔值。',
    );
  if (
    typeof rationale !== 'string' ||
    (baseRef != null && typeof baseRef !== 'string') ||
    (suggestions !== undefined && !Array.isArray(suggestions)) ||
    (tagDefinitions !== undefined && !Array.isArray(tagDefinitions))
  )
    throw new Error('请检查候选的整理理由、基准引用及建议数组。');
  return {
    entry,
    sources,
    evidence: {
      locator: evidence.locator,
      permission: evidence.permission,
      allowExternalAgent: evidence.allowExternalAgent === true,
      ...(typeof evidence.sourceId === 'string' && { sourceId: evidence.sourceId }),
      ...(typeof evidence.excerpt === 'string' && { excerpt: evidence.excerpt }),
    },
    rationale,
    ...(baseRef !== undefined && { baseRef }),
    ...(suggestions !== undefined && { suggestions }),
    ...(tagDefinitions !== undefined && { tagDefinitions }),
  };
}
