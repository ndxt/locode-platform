import {
  Button,
  Checkbox,
  Input as AntInput,
  Select,
  type InputProps,
  type RefSelectProps,
} from 'antd';
import { useRef, useState, type FormEvent } from 'react';
import example from '../examples/approval.json';
import { CustomerFields, customerContextFrom } from './customer-fields';
import { checkSourceEvidence, editedCitations, readDraft } from './draft-import';
import { Alert, Heading, format, maintenanceUrl, message, useWrite } from './shared';
import {
  sourceRoles,
  type Candidate,
  type Draft,
  type Entry,
  type Evidence,
  type PublicRecord,
  type Source,
  type Validity,
} from './types';

const blankEntry: Entry = {
  schemaVersion: '1',
  entryId: '',
  version: '1.0.0',
  kind: 'term',
  title: '',
  summary: '',
  bodyMarkdown: '',
  aliases: [],
  tags: { industry: [], business: [] },
  applicability: {
    conditions: [],
    exceptions: [],
    validity: { mode: 'unknown' },
  },
  details: { definition: '', distinctions: [] },
  generationTargets: ['requirement'],
  generationGuidance: { requirement: '' },
  sourceRefs: [],
  relations: [],
  openQuestions: [],
};
const blankCard: Source = {
  schemaVersion: '1',
  sourceId: '',
  version: '1.0.0',
  sourceKind: '',
  title: '',
  anchors: [{ id: 'section-1', locator: '' }],
};
const blankEvidence: Evidence = { locator: '', permission: '', allowExternalAgent: false };
const blank: Draft = {
  entry: blankEntry,
  sources: [blankCard],
  rationale: '',
  evidence: blankEvidence,
};
function text(form: FormData, name: string) {
  return String(form.get(name) ?? '').trim();
}
function list(value: string) {
  return [...new Set(value.split(/[,，\s]+/u).filter(Boolean))];
}
function parsed<T>(value: string, name: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error('请检查“' + name + '”的 JSON 格式。');
  }
}
function Input({ title, ...props }: InputProps & { title: string }) {
  return (
    <label>
      {title}
      <AntInput required {...props} />
    </label>
  );
}
function Area({
  name,
  title,
  value = '',
  required = true,
  rows = 3,
}: {
  name: string;
  title: string;
  value?: string | undefined;
  required?: boolean;
  rows?: number;
}) {
  return (
    <label>
      {title}
      <textarea name={name} rows={rows} defaultValue={value} required={required} />
    </label>
  );
}
function evidenceFrom(data: FormData) {
  const excerpt = text(data, 'excerpt');
  return {
    locator: text(data, 'locator'),
    permission: text(data, 'permission'),
    allowExternalAgent: data.has('allowExternalAgent'),
    ...(excerpt ? { excerpt } : {}),
  };
}
function EvidenceFields({ initial = blankEvidence }: { initial?: Evidence }) {
  return (
    <>
      <Area name="locator" title="受限材料定位" value={initial.locator} rows={2} />
      <Area
        name="excerpt"
        title="获准留存的原文摘录（仅登记定位时留空）"
        value={initial.excerpt}
        required={false}
      />
      <Area name="permission" title="取材与传播许可" value={initial.permission} rows={2} />
      <Checkbox name="allowExternalAgent" defaultChecked={initial.allowExternalAgent}>
        许可允许获权外部 Agent 读取此份证据
      </Checkbox>
    </>
  );
}
function EditorFooter({
  submitLabel,
  busy,
  returnHref,
}: {
  submitLabel: string;
  busy: boolean;
  returnHref: string;
}) {
  return (
    <div className="editor-footer">
      <Button type="primary" htmlType="submit" aria-busy={busy} loading={busy} disabled={busy}>
        {submitLabel}
      </Button>
      <Button href={returnHref} autoInsertSpace={false}>
        返回
      </Button>
    </div>
  );
}

export function RegisterSource() {
  const operation = useWrite();
  const [source, setSource] = useState<Evidence>();
  const returnHref = maintenanceUrl();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void operation.write<Evidence>(
      'source_register',
      evidenceFrom(new FormData(event.currentTarget)),
      setSource,
    );
  }
  return (
    <>
      <Heading title={source ? '来源已登记' : '手工登记来源'} className="editor-heading">
        <div className="actions">
          <Button href={returnHref}>返回维护记录</Button>
        </div>
      </Heading>
      {source ? (
        <section className="panel">
          <code>{source.sourceId}</code>
          <p>{source.locator}</p>
          <div className="actions">
            <Button type="primary" href={maintenanceUrl({ source: source.sourceId })}>
              基于此来源新建草稿
            </Button>
          </div>
        </section>
      ) : (
        <form className="panel edit specialty-editor-form" onSubmit={submit}>
          <EvidenceFields />
          {operation.error && <Alert>{operation.error}</Alert>}
          <EditorFooter submitLabel="登记来源" busy={operation.busy} returnHref={returnHref} />
        </form>
      )}
    </>
  );
}

export function CandidateEditor({
  candidate,
  base,
  sourceId,
}: {
  candidate?: Candidate | undefined;
  base?: PublicRecord | undefined;
  sourceId?: string | undefined;
}) {
  const initial =
    candidate ||
    (base
      ? {
          entry: { ...base.entry, version: '' },
          sources: base.sources,
          evidence: blankEvidence,
          rationale: '',
          baseRef: base.ref,
          tagDefinitions: base.tagDefinitions,
        }
      : blank);
  const [seed, setSeed] = useState<Draft>(initial);
  const [changed, setChanged] = useState(false);
  const [reset, setReset] = useState(0);
  const [fileName, setFileName] = useState('');
  const [fileError, setFileError] = useState('');
  const [readingFile, setReadingFile] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const returnHref = maintenanceUrl(candidate ? { candidate: candidate.candidateId } : {});
  function loadSample() {
    if (changed && !window.confirm('以合成样例替换当前草稿？')) return;
    setFileName('');
    setFileError('');
    setSeed(structuredClone(example) as Draft);
    setReset((r) => r + 1);
    setChanged(false);
  }
  async function loadFile(file: File) {
    setReadingFile(true);
    setFileError('');
    try {
      const draft = readDraft(parsed<unknown>(await file.text(), '草稿文件'));
      if (changed && !window.confirm('用本地文件替换当前草稿？')) return;
      setSeed(draft);
      setReset((r) => r + 1);
      setFileName(file.name);
      setChanged(true);
    } catch (e) {
      setFileError(message(e));
    } finally {
      setReadingFile(false);
    }
  }
  return (
    <>
      <Heading title={candidate ? '编辑草稿' : '新建草稿'} className="editor-heading">
        <div className="actions">
          <Button href={returnHref}>返回{candidate ? '草稿' : '维护记录'}</Button>
          {!candidate && !base && (
            <Button onClick={loadSample} disabled={readingFile}>
              载入合成样例
            </Button>
          )}
          {!candidate && !base && !sourceId && (
            <>
              <Button onClick={() => fileInput.current?.click()} loading={readingFile}>
                载入本地草稿 JSON
              </Button>
              <input
                ref={fileInput}
                type="file"
                aria-label="载入本地草稿 JSON"
                hidden
                accept=".json,application/json"
                disabled={readingFile}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (file) void loadFile(file);
                }}
              />
            </>
          )}
        </div>
      </Heading>
      {fileError && <Alert>{fileError}</Alert>}
      {fileName && <p role="status">已载入 {fileName}。核对后点击“保存草稿”。</p>}
      <DraftForm
        key={reset}
        returnHref={returnHref}
        initial={seed}
        candidate={candidate}
        sourceId={sourceId}
        fromFile={Boolean(fileName)}
        onChange={() => setChanged(true)}
      />
    </>
  );
}

function DraftForm({
  returnHref,
  initial,
  candidate,
  sourceId,
  fromFile,
  onChange,
}: {
  returnHref: string;
  initial: Draft;
  candidate: Candidate | undefined;
  sourceId: string | undefined;
  fromFile: boolean;
  onChange: () => void;
}) {
  const operation = useWrite();
  const { entry: sourceEntry, sources } = initial;
  const {
    entryId,
    version,
    title,
    summary,
    bodyMarkdown,
    tags,
    customerContext,
    sourceRegion,
    ...attributes
  } = sourceEntry;
  const first = sources[0] || blankCard;
  const [basic, setBasic] = useState(
    !fromFile &&
      attributes.kind === 'term' &&
      sources.length === 1 &&
      first.anchors.length === 1 &&
      attributes.generationTargets.includes('requirement') &&
      attributes.sourceRefs.length <= 1,
  );
  const [sourceKind, setSourceKind] = useState(first.sourceKind);
  const [unnumbered, setUnnumbered] = useState(first.documentNumberStatus === 'unnumbered');
  const link = attributes.sourceRefs[0];
  const [validityMode, setValidityMode] = useState(link?.validity?.mode ?? '');
  const sourceKindSelect = useRef<RefSelectProps>(null);
  const [checkSourceKind, setCheckSourceKind] = useState(false);
  const missingSourceKind = checkSourceKind && !sourceKind;
  const [struct, setStruct] = useState(format(attributes));
  const [cards, setCards] = useState(format(sources));
  const savedId = sourceId || initial.evidence.sourceId;
  const [replaceEvidence, setReplaceEvidence] = useState(false);
  function basicFields(data: FormData) {
    const card: Source = {
      ...first,
      sourceKind,
      sourceId: text(data, 'cardId'),
      title: text(data, 'cardTitle'),
      version: text(data, 'cardVersion'),
      anchors: [
        {
          id: first.anchors[0]?.id || 'section-1',
          locator: text(data, 'cardLocator'),
          ...(text(data, 'cardText') ? { text: text(data, 'cardText') } : {}),
        },
      ],
    };
    for (const key of ['issuer', 'documentNumber', 'publishedOn', 'officialUrl'] as const) {
      if (text(data, key)) card[key] = text(data, key);
      else if (
        ['legislation', 'policy', 'standard'].includes(sourceKind) ||
        sourceKind !== first.sourceKind
      )
        delete card[key];
    }
    if (['legislation', 'policy'].includes(sourceKind) && unnumbered) {
      delete card.documentNumber;
      card.documentNumberStatus = 'unnumbered';
    } else delete card.documentNumberStatus;
    const role = text(data, 'sourceRole') as keyof typeof sourceRoles;
    const validity: Validity | undefined =
      validityMode === 'period'
        ? {
            mode: 'period',
            from: text(data, 'refFrom'),
            ...(text(data, 'refUntil') && { until: text(data, 'refUntil') }),
          }
        : validityMode === 'reference' || validityMode === 'unknown'
          ? { mode: validityMode }
          : undefined;
    const lines = (name: string) =>
      text(data, name)
        .split(/\r?\n/u)
        .map((s) => s.trim())
        .filter(Boolean);
    return {
      cards: [card],
      attrs: {
        ...attributes,
        details: { ...attributes.details, definition: text(data, 'definition') },
        generationGuidance: {
          ...attributes.generationGuidance,
          requirement: text(data, 'guidance'),
        },
        sourceRefs: [
          {
            ...attributes.sourceRefs[0],
            ref: card.sourceId + '@' + card.version,
            anchor: card.anchors[0]!.id,
            claim: text(data, 'claim'),
            role,
            subjects: lines('subjects'),
            supports: lines('supports').map((path) => (path === '""' ? '' : path)),
            ...(validity && { validity }),
          },
        ],
      },
    };
  }
  function advanced(form: HTMLFormElement) {
    const result = basicFields(new FormData(form));
    setStruct(format(result.attrs));
    setCards(format(result.cards));
    setBasic(false);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (basic && !sourceKind) {
      setCheckSourceKind(true);
      sourceKindSelect.current?.focus();
      return;
    }
    const data = new FormData(event.currentTarget);
    try {
      const content = basic
        ? basicFields(data)
        : {
            attrs: parsed<typeof attributes>(struct, '条目结构'),
            cards: parsed<Source[]>(cards, '公开来源卡'),
          };
      if (!Array.isArray(content.cards) || !content.cards.length)
        throw new Error('请提供至少一张公开来源卡。');
      if (!Array.isArray(content.attrs.sourceRefs))
        throw new Error('请填写公开来源卡引用数组 sourceRefs。');
      const refs = content.attrs.sourceRefs;
      const entry: Entry = {
        ...content.attrs,
        entryId: text(data, 'entryId'),
        version: text(data, 'version'),
        title: text(data, 'title'),
        summary: text(data, 'summary'),
        bodyMarkdown: String(data.get('body') || ''),
        tags: { industry: list(text(data, 'industry')), business: list(text(data, 'business')) },
        sourceRefs: refs,
      };
      const region = text(data, 'sourceRegion');
      if (region) entry.sourceRegion = region;
      else delete entry.sourceRegion;
      const context = customerContextFrom(data);
      if (context) entry.customerContext = context;
      else delete entry.customerContext;
      checkSourceEvidence(entry, content.cards, true);
      entry.sourceRefs = editedCitations(refs, content.cards, sourceEntry.sourceRefs, sources);
      const next = {
        entry,
        sources: content.cards,
        evidence: savedId && !replaceEvidence ? { sourceId: savedId } : evidenceFrom(data),
        rationale: text(data, 'rationale'),
        baseRef: text(data, 'baseRef') || null,
        suggestions: parsed(text(data, 'suggestions') || '[]', '逐条建议'),
        tagDefinitions: parsed(text(data, 'tagDefinitions') || '[]', '词表建议'),
        ...(candidate
          ? { candidateId: candidate.candidateId, expectedRevision: candidate.revision }
          : {}),
      };
      void operation.write<Candidate>(
        candidate ? 'candidate_update' : 'candidate_create',
        next,
        (res) => location.assign(maintenanceUrl({ candidate: res.candidateId })),
      );
    } catch (e) {
      operation.setError(message(e));
    }
  }
  return (
    <div className="knowledge-reading">
      <nav className="knowledge-index" aria-label="草稿目录">
        <a href="#draft-entry">拟公开条目</a>
        <a href="#draft-sources">公开来源卡</a>
        <a href="#draft-record">维护记录</a>
        <a href="#draft-evidence">受限依据</a>
      </nav>
      <form className="panel edit specialty-editor-form" onSubmit={submit} onChange={onChange}>
        <h2 id="draft-entry">拟公开条目</h2>
        <div className="form-grid">
          <Input
            title="条目标识"
            name="entryId"
            defaultValue={entryId}
            placeholder="office.intake-time"
          />
          <Input title="目标版本" name="version" defaultValue={version} placeholder="1.0.0" />
        </div>
        <Input title="标题" name="title" defaultValue={title} />
        <Area name="summary" title="摘要" value={summary} />
        <Area name="body" title="公开正文" value={bodyMarkdown} rows={5} />
        <div className="form-grid">
          <Input
            title="行业标签（以逗号分隔）"
            name="industry"
            defaultValue={tags.industry.join(', ')}
          />
          <Input
            title="业务标签（以逗号分隔）"
            name="business"
            defaultValue={tags.business.join(', ')}
          />
        </div>
        <Input
          title="来源地区"
          name="sourceRegion"
          defaultValue={sourceRegion}
          placeholder="如 江苏省/南京市"
          maxLength={161}
          required={false}
        />
        <CustomerFields initial={customerContext} onChange={onChange} />
        <Input
          title="拟修订的基准引用（新增时留空）"
          name="baseRef"
          defaultValue={initial.baseRef || ''}
          required={false}
        />
        {basic ? (
          <>
            <Area
              name="definition"
              title="术语定义"
              value={String(attributes.details.definition ?? '')}
            />
            <Area
              name="guidance"
              title="需求编写说明"
              value={attributes.generationGuidance.requirement}
            />
            <h3 id="draft-sources">公开来源卡</h3>
            <div className="form-grid">
              <div className="draft-source-kind">
                <label htmlFor="draft-source-kind">来源性质</label>
                <Select
                  id="draft-source-kind"
                  ref={sourceKindSelect}
                  allowClear
                  aria-required
                  aria-invalid={missingSourceKind}
                  aria-describedby={missingSourceKind ? 'draft-source-kind-error' : undefined}
                  status={missingSourceKind ? 'error' : ''}
                  placeholder="选择来源性质"
                  value={sourceKind || undefined}
                  onChange={(value) => {
                    setSourceKind(value ?? '');
                    onChange();
                  }}
                  options={[
                    { value: 'legislation', label: '法律法规' },
                    { value: 'policy', label: '政策' },
                    { value: 'standard', label: '标准' },
                    { value: 'project-experience', label: '项目经验' },
                    { value: 'synthetic-example', label: '合成示例' },
                  ]}
                />
                {missingSourceKind && (
                  <span className="notice error" id="draft-source-kind-error" role="alert">
                    请选择来源性质。
                  </span>
                )}
              </div>
              <Input title="公开来源标题" name="cardTitle" defaultValue={first.title} />
              <Input title="公开来源标识" name="cardId" defaultValue={first.sourceId} />
              <Input title="来源版本" name="cardVersion" defaultValue={first.version} />
            </div>
            {['policy', 'legislation', 'standard'].includes(sourceKind) && (
              <div className="form-grid">
                <Input title="发布机构" name="issuer" defaultValue={first.issuer} />
                {['legislation', 'policy'].includes(sourceKind) && (
                  <Checkbox
                    checked={unnumbered}
                    onChange={(e) => {
                      setUnnumbered(e.target.checked);
                      onChange();
                    }}
                  >
                    官方文件未编文号
                  </Checkbox>
                )}
                {(!unnumbered || sourceKind === 'standard') && (
                  <Input
                    title="文号或正式版本"
                    name="documentNumber"
                    defaultValue={first.documentNumber}
                  />
                )}
                <Input
                  title="公布日期"
                  name="publishedOn"
                  type="date"
                  defaultValue={first.publishedOn}
                />
                <Input
                  title="官方出处"
                  name="officialUrl"
                  type="url"
                  defaultValue={first.officialUrl}
                />
              </div>
            )}
            <Area title="公开出处定位" name="cardLocator" value={first.anchors[0]?.locator} />
            <Area
              title="可公开摘录（选填）"
              name="cardText"
              value={first.anchors[0]?.text}
              required={false}
            />
            <h3>这处引用支持的结论</h3>
            <Area title="结论" name="claim" value={link?.claim} rows={2} />
            <label>
              依据作用
              <select name="sourceRole" defaultValue={link?.role ?? ''} required>
                <option value="">请选择</option>
                {Object.entries(sourceRoles).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <Area
              title="适用对象（每行一项）"
              name="subjects"
              value={link?.subjects?.join('\n')}
              rows={2}
            />
            <Area
              title={'支持的条目字段（每行一个 JSON 指针，整条填写 ""）'}
              name="supports"
              value={link?.supports?.map((path) => path || '""').join('\n')}
              rows={2}
            />
            <label>
              结论适用期
              <select required value={validityMode} onChange={(e) => setValidityMode(e.target.value)}>
                <option value="">请选择</option>
                <option value="period">有适用时段</option>
                <option value="reference">参考方法，无固定适用期</option>
                <option value="unknown">适用期待核实</option>
              </select>
            </label>
            {validityMode === 'period' && (
              <div className="form-grid">
                <Input
                  title="结论起始日期"
                  type="date"
                  name="refFrom"
                  defaultValue={link?.validity?.from}
                />
                <Input
                  title="结论截止日期（不含当日）"
                  type="date"
                  name="refUntil"
                  defaultValue={link?.validity?.until}
                  required={false}
                />
              </div>
            )}
            <Button
              onClick={(event) => {
                const form = event.currentTarget.closest('form');
                if (form) advanced(form);
              }}
            >
              切换到完整结构（其他类型和用途）
            </Button>
          </>
        ) : (
          <>
            <label>
              条目结构（JSON）
              <textarea
                required
                rows={10}
                value={struct}
                onChange={(e) => setStruct(e.target.value)}
              />
            </label>
            <label id="draft-sources">
              公开来源卡数组（JSON）
              <textarea required rows={8} value={cards} onChange={(e) => setCards(e.target.value)} />
            </label>
          </>
        )}
        <details>
          <summary>标签名称与同义词</summary>
          <Area
            name="tagDefinitions"
            title="词表建议（dimension、tagId、label、aliases）"
            value={format(initial.tagDefinitions || [])}
            rows={4}
          />
        </details>
        <h2 id="draft-record">维护记录</h2>
        <Area name="rationale" title="整理或修订理由" value={initial.rationale} />
        <details>
          <summary>逐条整编建议</summary>
          <Area
            name="suggestions"
            title="建议数组（field、sourceRef、anchor、change、reason）"
            value={format(initial.suggestions || [])}
            rows={4}
          />
        </details>
        <fieldset className="restricted-evidence" id="draft-evidence">
          <legend>受限依据</legend>
          {savedId && (
            <>
              <p>
                已登记来源 <code>{savedId}</code>
              </p>
              <p>{initial.evidence.locator}</p>
              {initial.evidence.excerpt && <p className="prose">{initial.evidence.excerpt}</p>}
              <Checkbox
                checked={replaceEvidence}
                onChange={(e) => setReplaceEvidence(e.target.checked)}
              >
                用新修订的证据替换此来源
              </Checkbox>
            </>
          )}
          {(!savedId || replaceEvidence) && <EvidenceFields initial={initial.evidence} />}
        </fieldset>
        {operation.error && <Alert>{operation.error}</Alert>}
        <EditorFooter submitLabel="保存草稿" busy={operation.busy} returnHref={returnHref} />
      </form>
    </div>
  );
}
