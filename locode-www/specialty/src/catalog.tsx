import DownOutlined from '@ant-design/icons/DownOutlined';
import FullscreenExitOutlined from '@ant-design/icons/FullscreenExitOutlined';
import FullscreenOutlined from '@ant-design/icons/FullscreenOutlined';
import LoadingOutlined from '@ant-design/icons/LoadingOutlined';
import ReadOutlined from '@ant-design/icons/ReadOutlined';
import SearchOutlined from '@ant-design/icons/SearchOutlined';
import { Button, Input } from 'antd';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CustomerFields } from './customer-fields';
import { EntryClassificationEditor } from './entry-classification-editor';
import { FacetTagSelect } from './facet-tag-select';
import { previousCursor, rememberPreviousCursor } from './search-pagination';
import { SelectField } from './select-field';
import {
  Account,
  Heading,
  Loading,
  PageTitle,
  SafeHttpLink,
  entryUrl,
  format,
  returnToSearchUrl,
  url,
  useHost,
  useQuery,
} from './shared';
import { SpecialtyDateRange } from './specialty-date-range';
import {
  customerFacets,
  kinds,
  sourceRoles,
  targets,
  type CustomerContext,
  type CustomerFacet,
  type Entry,
  type FacetKey,
  type Facets,
  type PublicRecord,
  type SearchResult,
  type SourceRef,
  type Summary,
  type Validity,
} from './types';
import './search.css';

const customerFacetKeys = Object.keys(customerFacets) as CustomerFacet[];
const sourceMatchReasons: Record<string, string> = {
  'edition-unspecified': '未指定标准年份',
  'different-edition': '同一标准的其他版次',
  'supporting-role': '此出处提供过渡或背景依据',
  'unverified-role': '引用作用尚未核实',
  'source-period-mismatch': '引用适用期与查询日期不符',
  'unverified-period': '引用适用期尚未核实',
  'entry-period-mismatch': '条目适用期与查询日期不符',
  'entry-period-unknown': '条目适用期尚未核实',
  'no-common-period': '条目和引用在查询时段内没有共同适用日期',
};
const entryDateLabels = {
  'in-period': '条目在查询时段内适用',
  'out-of-period': '条目在查询时段外',
  unknown: '条目适用期尚未核实',
};

function validityText(validity: Validity) {
  if (validity.mode === 'period')
    return (
      '自 ' + validity.from + ' 起' + (validity.until ? '，至 ' + validity.until + ' 之前' : '')
    );
  return validity.mode === 'reference' ? '参考方法，无固定适用期' : '适用期待核实';
}

function Citation({ citation }: { citation: SourceRef }) {
  return (
    <div className="citation">
      <strong>{citation.role ? sourceRoles[citation.role] : '依据作用尚未标注'}</strong>
      {citation.claim && <p>{citation.claim}</p>}
      {citation.subjects?.length ? <p>适用对象 · {citation.subjects.join('、')}</p> : null}
      {citation.validity && <p>结论适用期 · {validityText(citation.validity)}</p>}
      {citation.supports?.length ? (
        <p>支持字段 · {citation.supports.map((path) => path || '整条').join('、')}</p>
      ) : null}
    </div>
  );
}

function Tags({ record }: { record: Summary }) {
  return (
    <div className="meta">
      <span className="chip">{kinds[record.entry.kind]}</span>
      {(['industry', 'business'] as const).flatMap((dim) =>
        record.entry.tags[dim].map((tag) => {
          const label =
            record.tagDefinitions?.find((item) => item.dimension === dim && item.tagId === tag)
              ?.label || tag;
          return (
            <a className="chip" key={dim + tag} href={url('search', { [dim]: tag })}>
              {label}
            </a>
          );
        }),
      )}
    </div>
  );
}
function Results({
  items,
  empty = '暂无已发布的知识条目。',
}: {
  items: Summary[];
  empty?: ReactNode;
}) {
  if (!items.length) return <p className="empty">{empty}</p>;
  return (
    <ul className="items">
      {items.map((record) => (
        <li key={record.ref} className="item">
          <a className="item-title" href={entryUrl(record.entry.entryId)}>
            {record.entry.title}
          </a>
          {record.sourceMatch && (
            <strong className={'source-match source-match-' + record.sourceMatch}>
              {record.sourceMatch === 'applicable' ? '准确命中' : '仅备选'}
            </strong>
          )}
          <p>{record.entry.summary}</p>
          {(record.entryDateMatch || record.entryValidity) && (
            <p>
              {record.entryValidity && <>条目适用期 · {validityText(record.entryValidity)}</>}
              {record.entryDateMatch && <> {entryDateLabels[record.entryDateMatch]}</>}
            </p>
          )}
          <Tags record={record} />
          {record.matchedSourceRefs?.map((citation, index) => (
            <div key={index}>
              <small>
                {citation.match === 'related' ? '备选出处' : '匹配依据'} ·{' '}
                {citation.documentNumber ?? citation.ref} · {citation.locator || citation.anchor}
                {citation.documentNumberStatus === 'unnumbered' ? ' · 官方文件未编文号' : ''}
              </small>
              <Citation citation={citation} />
              {citation.match && !citation.validity && <p>引用适用期尚未标注</p>}
              {citation.reasons?.length ? (
                <p>
                  备选原因 ·{' '}
                  {citation.reasons
                    .map((reason) => sourceMatchReasons[reason] ?? reason)
                    .join('；')}
                </p>
              ) : null}
              {!record.entryValidity && citation.entryValidity && (
                <p>条目适用期 · {validityText(citation.entryValidity)}</p>
              )}
            </div>
          ))}
          <code>{record.ref}</code>
        </li>
      ))}
    </ul>
  );
}
function FacetList({ dimension, items }: { dimension: FacetKey; items: Facets[FacetKey] }) {
  const labels: Record<string, string> =
    dimension === 'kind' ? kinds : dimension === 'target' ? targets : {};
  if (!items.length) return <p className="empty">暂无已发布条目使用此分类。</p>;
  return (
    <ul className="facets">
      {items.map((item) => (
        <li key={item.value}>
          <a href={url('search', { [dimension]: item.value })}>
            {labels[item.value] || item.label || item.value}
            <small>{item.count} 条</small>
          </a>
        </li>
      ))}
    </ul>
  );
}
export function Home({ navigation }: { navigation: ReactNode }) {
  const host = useHost();
  const result = useQuery('home', (signal) =>
    Promise.all([
      host.request<{ items: Summary[] }>('search', { limit: 4 }, signal),
      host.request<Facets>('facets', {}, signal),
    ]),
  );
  return (
    <>
      <section className="hero">
        <div>
          <PageTitle title="领域中心" />
          <h1>领域中心</h1>
          <p>查阅跨项目共享的领域知识、适用条件与公开依据。</p>
          <form className="hero-search" action={url('search')}>
            <label className="sr-only" htmlFor="home-query">
              在领域中心搜索
            </label>
            <input
              id="home-query"
              name="query"
              type="search"
              placeholder="搜索术语、业务规则或验收方法"
            />
            <button>搜索知识</button>
          </form>
        </div>
      </section>
      {navigation}
      {result?.data ? (
        <div className="home-layout">
          <section>
            <div className="section-head">
              <h2>最近发布</h2>
              <a href={url('search')}>查看全部知识</a>
            </div>
            <Results items={result.data[0].items} />
          </section>
          <aside>
            <div className="section-head">
              <h2>行业分类</h2>
              <a href={url('categories')}>全部分类</a>
            </div>
            <FacetList dimension="industry" items={result.data[1].industry.slice(0, 8)} />
          </aside>
        </div>
      ) : (
        <Loading error={result?.error} />
      )}
    </>
  );
}
const browsableCategories = [
  ['industry', '行业'],
  ['business', '业务标签'],
  ['sourceRegion', '来源地区'],
] as const;
const fixedCategories = [
  ['kind', '知识类型'],
  ['target', '生成用途'],
] as const;
const categoryPreviewLimit = 10;
type BrowsableCategory = (typeof browsableCategories)[number];

function FacetBrowser({
  category: [dimension, label],
  items,
  onExit,
}: {
  category: BrowsableCategory;
  items: Facets[FacetKey];
  onExit: () => void;
}) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = term
    ? items.filter(
        ({ label, value }) =>
          label?.toLowerCase().includes(term) || value.toLowerCase().includes(term),
      )
    : items;
  return (
    <section
      className="facet-browser panel"
      aria-labelledby="facet-browser-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onExit();
        }
      }}
    >
      <div className="facet-browser-heading">
        <h1 id="facet-browser-title">{label}</h1>
        <Button icon={<FullscreenExitOutlined aria-hidden />} onClick={onExit}>
          退出全屏
        </Button>
      </div>
      <div className="facet-browser-tools">
        <Input
          type="search"
          aria-label="查找标签"
          placeholder={`查找${label}`}
          prefix={<SearchOutlined aria-hidden />}
          allowClear
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span role="status">
          {term ? `匹配 ${matches.length} / ${items.length} 个标签` : `共 ${items.length} 个标签`}
        </span>
      </div>
      <div className="facet-browser-results">
        {term && !matches.length ? (
          <p className="empty">没有匹配的标签。</p>
        ) : (
          <FacetList dimension={dimension} items={matches} />
        )}
      </div>
    </section>
  );
}

export function Categories({ navigation }: { navigation: ReactNode }) {
  const host = useHost();
  const result = useQuery('facets', (s) => host.request<Facets>('facets', {}, s));
  const [expanded, setExpanded] = useState<BrowsableCategory | null>(null);
  const origin = useRef<{ button: HTMLElement; scrollY: number } | null>(null);
  useLayoutEffect(() => {
    if (!expanded && origin.current) {
      origin.current.button.focus({ preventScroll: true });
      window.scrollTo({ top: origin.current.scrollY, behavior: 'instant' });
      origin.current = null;
    }
  }, [expanded]);
  const facets = result?.data;
  return (
    <>
      <PageTitle title="知识分类" />
      <div hidden={!!expanded}>
        <h1>知识分类</h1>
        {navigation}
      </div>
      {facets ? (
        <>
          <div className="facet-groups" hidden={!!expanded}>
            {browsableCategories.map((category) => {
              const [dimension, label] = category;
              return (
                <section key={dimension} className="panel facet-preview">
                  <h2>{label}</h2>
                  <FacetList
                    dimension={dimension}
                    items={(facets[dimension] ?? []).slice(0, categoryPreviewLimit)}
                  />
                  <div className="facet-preview-action">
                    <Button
                      icon={<FullscreenOutlined aria-hidden />}
                      aria-label={`全屏显示${label}`}
                      onClick={(event) => {
                        origin.current = { button: event.currentTarget, scrollY: window.scrollY };
                        setExpanded(category);
                      }}
                    >
                      全屏显示
                    </Button>
                  </div>
                </section>
              );
            })}
            {fixedCategories.map(([dimension, label]) => (
              <section key={dimension} className="panel">
                <h2>{label}</h2>
                <FacetList dimension={dimension} items={facets[dimension] ?? []} />
              </section>
            ))}
            <section className="panel">
              <h2>客户类型</h2>
              {customerFacetKeys.map((dimension) => (
                <section key={dimension}>
                  <h3>{customerFacets[dimension].label}</h3>
                  <FacetList dimension={dimension} items={facets[dimension]} />
                </section>
              ))}
            </section>
          </div>
          {expanded && (
            <FacetBrowser
              category={expanded}
              items={facets[expanded[0]] ?? []}
              onExit={() => setExpanded(null)}
            />
          )}
        </>
      ) : (
        <Loading error={result?.error} />
      )}
    </>
  );
}
export function Search() {
  const host = useHost();
  const params = new URLSearchParams(window.location.search);
  const day = params.get('date');
  if (day && !params.has('dateFrom') && !params.has('dateTo')) {
    params.set('dateFrom', day);
    params.set('dateTo', day);
    params.delete('date');
  }
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    const onPageShow = () => setSubmitting(false);
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);
  const [filters, setFilters] = useState(() => ({
    sourceRole: params.get('sourceRole') || '',
    sourceRegion: params.get('sourceRegion') || '',
    kind: params.get('kind') || '',
    target: params.get('target') || '',
  }));
  const pageSize = 30;
  const n = Number(params.get('page') || 1);
  const page = Number.isSafeInteger(n) && n >= 1 ? n : 1;
  const cursor = params.get('cursor') || '';
  const prior = cursor ? previousCursor(cursor) : undefined;
  const criteria: Record<string, string | string[]> = {};
  for (const key of [
    'query',
    'industry',
    'business',
    'sourceRegion',
    'dateFrom',
    'dateTo',
    'kind',
    'target',
    'documentNumber',
    'sourceRef',
    'sourceRole',
    'sourceMatchMode',
    'sourceSubject',
    'clause',
    ...customerFacetKeys,
  ]) {
    const value = params.get(key)?.trim();
    if (value)
      criteria[key] = ['industry', 'business'].includes(key)
        ? value.split(/[,，\s]+/u).filter(Boolean)
        : value;
  }
  const [expanded, setExpanded] = useState(() =>
    Object.keys(criteria).some((key) => key !== 'query'),
  );
  const result = useQuery('search' + JSON.stringify([criteria, page, cursor]), (s) => {
    if (page > 1 && !cursor) return Promise.reject(new Error('缺少本页的检索游标。'));
    const position = cursor ? { cursor } : {};
    return host.request<SearchResult>('search', { ...criteria, ...position, limit: pageSize }, s);
  });
  const facets = useQuery('facets', (s) => host.request<Facets>('facets', {}, s));
  const regions = facets?.data?.sourceRegion ?? [];
  const regionOptions =
    filters.sourceRegion && !regions.some(({ value }) => value === filters.sourceRegion)
      ? [
          { value: filters.sourceRegion, label: filters.sourceRegion.replace('/', ' · ') },
          ...regions,
        ]
      : regions;
  const last = Math.max(1, Math.ceil((result?.data?.total ?? 0) / pageSize));
  function pageUrl(number: number, position?: string) {
    const p = new URLSearchParams(params);
    p.delete('page');
    p.delete('cursor');
    if (number > 1) p.set('page', String(number));
    if (position) p.set('cursor', position);
    return url('search') + (p.size ? '?' + p.toString() : '');
  }
  const next = result?.data?.nextCursor;
  const previousAvailable = page === 2 || prior !== undefined;
  return (
    <>
      <PageTitle title="知识检索" />
      <h1>知识检索</h1>
      <form
        className="knowledge-search"
        action={url('search')}
        onSubmit={(event) => {
          event.preventDefault();
          if (submitting || !result) return;
          const values = new URLSearchParams();
          new FormData(event.currentTarget).forEach((value, key) => {
            if (typeof value === 'string' && value.trim()) values.set(key, value.trim());
          });
          setSubmitting(true);
          window.location.assign(url('search') + (values.size ? '?' + values : ''));
        }}
      >
        <div className="knowledge-search-bar">
          <label className="knowledge-keyword">
            <ReadOutlined aria-hidden="true" />
            <span className="sr-only">关键词</span>
            <input
              name="query"
              type="search"
              defaultValue={params.get('query') || ''}
              placeholder="输入关键词，搜索标题、正文或别名"
            />
          </label>
          <div className="knowledge-search-actions">
            <button
              type="submit"
              disabled={submitting || !result}
              aria-busy={submitting || !result}
            >
              {submitting || !result ? (
                <>
                  <LoadingOutlined aria-hidden="true" /> 检索中…
                </>
              ) : (
                '检索'
              )}
            </button>
            <button
              type="button"
              className="knowledge-advanced-toggle"
              aria-controls="knowledge-advanced"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              高级筛选 <DownOutlined aria-hidden="true" rotate={expanded ? 180 : 0} />
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() => window.location.assign(url('search'))}
            >
              重置
            </button>
          </div>
        </div>
        <div id="knowledge-advanced" className="knowledge-advanced" hidden={!expanded}>
          <div className="filter-grid">
            {(
              [
                ['industry', '行业标签'],
                ['business', '业务标签'],
              ] as const
            ).map(([key, label]) => (
              <FacetTagSelect
                key={key}
                name={key}
                label={label}
                placeholder={`选择${label}`}
                size="middle"
                initial={(params.get(key) || '').split(/[,，\s]+/u).filter(Boolean)}
                items={facets?.data?.[key]}
                loading={!facets}
              />
            ))}
            {(
              [
                ['sourceRegion', '来源地区', regionOptions],
                [
                  'sourceRole',
                  '依据作用',
                  Object.entries(sourceRoles).map(([value, label]) => ({ value, label })),
                ],
                [
                  'kind',
                  '知识类型',
                  Object.entries(kinds).map(([value, label]) => ({ value, label })),
                ],
                [
                  'target',
                  '生成用途',
                  Object.entries(targets).map(([value, label]) => ({ value, label })),
                ],
              ] as const
            ).map(([key, label, options]) => (
              <SelectField
                key={key}
                name={key}
                label={label}
                options={options}
                {...(key === 'sourceRole' && {
                  placeholder: '选择依据作用',
                })}
                value={filters[key]}
                onChange={(value) => setFilters((current) => ({ ...current, [key]: value }))}
              />
            ))}
            {(
              [
                ['documentNumber', '文号或标准号'],
                ['clause', '条款号'],
                ['sourceRef', '来源卡引用（可含 #锚点）'],
                ['sourceSubject', '结论适用对象'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <input name={key} defaultValue={params.get(key) || ''} />
              </label>
            ))}
            <div className="knowledge-range" role="group" aria-label="业务日期">
              <span>业务日期</span>
              <SpecialtyDateRange
                fromName="dateFrom"
                toName="dateTo"
                fromLabel="业务开始日期"
                toLabel="业务结束日期"
                initialFrom={params.get('dateFrom') || ''}
                initialTo={params.get('dateTo') || ''}
                size="middle"
              />
            </div>
            <label className="source-match-filter">
              <input
                name="sourceMatchMode"
                type="checkbox"
                value="strict"
                defaultChecked={params.get('sourceMatchMode') === 'strict'}
              />
              严格匹配，仅显示符合所选条件的结果
            </label>
          </div>
          <CustomerFields
            search
            initial={{
              organizationType: params.get('customerType') || '',
              ownership: params.get('customerOwnership') || '',
              size: params.get('customerSize') || '',
            }}
          />
        </div>
      </form>
      {result?.data ? (
        <>
          <h2>公开条目（{result.data.total}）</h2>
          <Results
            items={result.data.items}
            empty={
              page > 1 ? (
                '本页暂无条目。'
              ) : Object.keys(criteria).length ? (
                <>
                  未找到匹配条目。 <a href={url('search')}>重置筛选</a>
                </>
              ) : (
                '暂无已发布的知识条目。'
              )
            }
          />
          {(last > 1 || page > 1) && (
            <div className="actions">
              {page > 1 && (
                <a href={previousAvailable ? pageUrl(page - 1, prior) : pageUrl(1)}>
                  {previousAvailable ? '上一页' : '返回第一页'}
                </a>
              )}
              <span>
                第 {page} 页，共 {last} 页
              </span>
              {page < last && next && (
                <a
                  href={pageUrl(page + 1, next)}
                  onClick={() => rememberPreviousCursor(next, cursor)}
                >
                  下一页
                </a>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <Loading error={result?.error} />
          {result?.error && (page > 1 || cursor) && <a href={pageUrl(1)}>从第一页重新检索</a>}
        </>
      )}
    </>
  );
}
function Scope({ entry }: { entry: Entry }) {
  const { conditions, exceptions, validity } = entry.applicability;
  return (
    <section>
      <h2 id="knowledge-scope">适用范围</h2>
      <p>{validityText(validity)}</p>
      {conditions.map((c, i) => (
        <p key={i}>条件 · {c}</p>
      ))}
      {exceptions.map((c, i) => (
        <p key={i}>例外 · {c}</p>
      ))}
    </section>
  );
}
export function RecordBody({ record }: { record: PublicRecord }) {
  const { entry, sources } = record;
  return (
    <div className="knowledge-reading">
      <nav className="knowledge-index" aria-label="条目目录">
        <a href="#knowledge-body">正文</a>
        <a href="#knowledge-scope">适用范围</a>
        <a href="#knowledge-sources">公开依据</a>
        <a href="#knowledge-usage">使用说明</a>
        {entry.relations.length > 0 && <a href="#knowledge-related">关联条目</a>}
      </nav>
      <article className="panel">
        <Tags record={record} />
        <p>{entry.summary}</p>
        {entry.sourceRegion && (
          <p>
            来源地区{' '}
            <a href={url('search', { sourceRegion: entry.sourceRegion })}>
              {entry.sourceRegion.replace('/', ' · ')}
            </a>
          </p>
        )}
        {entry.customerContext && <CustomerDetails context={entry.customerContext} />}
        <section>
          <h2 id="knowledge-body">正文</h2>
          <p className="prose">{entry.bodyMarkdown}</p>
        </section>
        <Scope entry={entry} />
        <section>
          <h2 id="knowledge-sources">公开依据</h2>
          {sources.map((source) => (
            <section key={source.sourceId + '@' + source.version}>
              <h3>{source.title}</h3>
              <code>
                {source.sourceId}@{source.version}
              </code>
              <p>
                {[
                  source.issuer,
                  source.documentNumberStatus === 'unnumbered'
                    ? '官方文件未编文号'
                    : source.documentNumber,
                  source.publishedOn,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <SafeHttpLink value={source.officialUrl} />
              {entry.sourceRefs
                .filter((citation) => citation.ref === source.sourceId + '@' + source.version)
                .map((citation, i) => {
                  const anchor = source.anchors.find((item) => item.id === citation.anchor);
                  return (
                    <div key={i}>
                      <small>
                        {citation.anchor} · {anchor?.locator}
                      </small>
                      {anchor?.text && <p className="prose">{anchor.text}</p>}
                      <Citation citation={citation} />
                    </div>
                  );
                })}
            </section>
          ))}
        </section>
        <section>
          <h2 id="knowledge-usage">使用说明</h2>
          {entry.generationTargets.map((t) => (
            <div key={t}>
              <h3>{targets[t]}</h3>
              <p>{entry.generationGuidance[t]}</p>
            </div>
          ))}
          {entry.openQuestions.map((q, i) => (
            <p key={i}>待确认 · {q}</p>
          ))}
        </section>
        {!!entry.relations.length && (
          <section>
            <h2 id="knowledge-related">关联条目</h2>
            {entry.relations.map((r, i) => (
              <p key={i}>
                {r.type} · {r.ref} · <a href={entryUrl(r.ref.split('@')[0]!)}>查看当前条目</a>
              </p>
            ))}
          </section>
        )}
        <details>
          <summary>结构化内容与引用</summary>
          <pre>
            {format({
              ref: record.ref,
              contentHash: record.contentHash,
              details: entry.details,
              sourceRefs: entry.sourceRefs,
            })}
          </pre>
        </details>
      </article>
    </div>
  );
}
function CustomerDetails({ context }: { context: CustomerContext }) {
  return (
    <section>
      <h2>客户类型</h2>
      {customerFacetKeys.map((dimension) => {
        const { field, label, values } = customerFacets[dimension];
        const value = context[field];
        if (!value) return null;
        const names: Readonly<Record<string, string>> = values;
        return (
          <p key={dimension}>
            {label} <a href={url('search', { [dimension]: value })}>{names[value]}</a>
          </p>
        );
      })}
    </section>
  );
}
export function EntryPage() {
  const host = useHost();
  const account = useContext(Account);
  const [editing, setEditing] = useState(false);
  const params = new URLSearchParams(window.location.search);
  const entryId = params.get('entryId') || '';
  const result = useQuery(entryId, (s) => host.request<PublicRecord>('read', { entryId }, s));
  const record = result?.data;
  const canEdit = record && account.actions.includes('entry_metadata_publish');
  return (
    <>
      <Heading title={result?.data?.entry.title || '知识详情'}>
        <div className="actions">
          <Button href={returnToSearchUrl()}>返回知识检索</Button>
          {canEdit && !editing && <Button onClick={() => setEditing(true)}>编辑分类信息</Button>}
          {record && account.actions.includes('candidate_create') && (
            <Button href={url('manage', { base: entryId })}>起草后继版本</Button>
          )}
          <SafeHttpLink value={record?.historyUrl}>查看 Git 变更记录</SafeHttpLink>
          {record && <code>{record.ref}</code>}
        </div>
      </Heading>
      {canEdit && editing && record && (
        <EntryClassificationEditor record={record} onCancel={() => setEditing(false)} />
      )}
      {result?.data ? <RecordBody record={result.data} /> : <Loading error={result?.error} />}
    </>
  );
}
