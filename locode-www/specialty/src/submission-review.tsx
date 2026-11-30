import { useContext, useRef, useState } from 'react';
import type { ChatFocusTarget } from '@shenbi/im/types';
import { checkSourceEvidence, editedCitations } from './draft-import';
import {
  Account,
  Alert,
  entryUrl,
  Heading,
  Loading,
  message,
  url,
  useHost,
  useQuery,
} from './shared';
import type { Entry, PublicRecord, Source, SourceRef } from './types';
import type {
  SubmissionDecision,
  SubmissionDetail,
  SubmissionHeader,
  SubmissionItem,
  SubmissionStatus,
} from './submission-types';

const api = '/specialty/submissions/review';
const states: Record<SubmissionStatus, string> = {
  reviewing: '审核中',
  ready: '待发行',
  publishing: '发行中',
  published: '已发布办结',
  no_release: '无发行办结',
};
const choices: Record<SubmissionDecision['decision'], string> = {
  pending: '待审或需补证',
  add: '新增',
  revise: '修订已有条目',
  reuse: '复用已有条目',
  reject: '不采纳',
};
const listUrl = (params: Record<string, string | number> = {}) =>
  url('manage', { submissions: 1, ...params });
const reviewPath = (id: string) => api + '/' + encodeURIComponent(id);
type Contact = (target: ChatFocusTarget) => Promise<void>;

export function SubmissionList() {
  const host = useHost();
  const params = new URLSearchParams(location.search);
  const status = params.get('status') || 'reviewing';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const pageSize = 20;
  const result = useQuery(location.search, (signal) =>
    host.requestApi<{ items: SubmissionHeader[]; total: number }>(api, {
      query: {
        ...(status === 'all' ? {} : { status }),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        page,
        pageSize,
      },
      signal,
    }),
  );
  const nextPage = (n: number) => listUrl({ status, from, to, page: n });
  return (
    <>
      <Heading title="项目投稿">
        <a href={url('manage')}>返回维护工作台</a>
      </Heading>
      <form action={url('manage')} className="panel maintenance-list-filters">
        <input type="hidden" name="submissions" value="1" />
        <label>
          状态
          <select name="status" defaultValue={status}>
            <option value="all">全部</option>
            {Object.entries(states).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          更新起始日期
          <input type="date" name="from" defaultValue={from} />
        </label>
        <label>
          更新结束日期
          <input type="date" name="to" defaultValue={to} />
        </label>
        <button>筛选</button>
      </form>
      {result?.data ? (
        <>
          <p className="meta">共 {result.data.total} 张投稿单</p>
          <ul className="items">
            {result.data.items.map((row) => (
              <li className="item" key={row.submissionId}>
                <a className="item-title" href={url('manage', { submission: row.submissionId })}>
                  {row.applicationId} · {row.submissionId}
                </a>
                <p>
                  {states[row.statusCode]} · 最近编辑 {row.lastUpdatorName || row.lastUpdator} ·{' '}
                  {new Date(row.lastUpdateTime).toLocaleString()}
                </p>
              </li>
            ))}
          </ul>
          {!result.data.items.length && <p className="empty">没有符合条件的项目投稿。</p>}
          <nav className="actions" aria-label="投稿分页">
            {page > 1 && <a href={nextPage(page - 1)}>上一页</a>}
            {page * pageSize < result.data.total && <a href={nextPage(page + 1)}>下一页</a>}
          </nav>
        </>
      ) : (
        <Loading error={result?.error} />
      )}
    </>
  );
}

function ItemReview({
  item,
  saved,
  editable,
  busy,
  onEdit,
  save,
}: {
  item: SubmissionItem;
  saved?: SubmissionDecision | undefined;
  editable: boolean;
  busy: boolean;
  onEdit: () => void;
  save: (decision: SubmissionDecision) => void;
}) {
  const host = useHost();
  const [choice, setChoice] = useState<SubmissionDecision['decision']>(
    saved?.decision || 'pending',
  );
  const [targetId, setTargetId] = useState(
    (saved?.targetRef || item.targetRef || '').split('@')[0] || '',
  );
  const [lookup, setLookup] = useState(targetId);
  const [entry, setEntry] = useState<Entry>(saved?.entry || item.entry);
  const originalEntry = saved?.entry ?? item.entry;
  const originalCards = saved?.sources ?? item.sources;
  const [citations, setCitations] = useState(() =>
    JSON.stringify(originalEntry.sourceRefs, null, 2),
  );
  const [cards, setCards] = useState(() => JSON.stringify(originalCards, null, 2));
  const [evidenceError, setEvidenceError] = useState('');
  const needsTarget = choice === 'reuse' || choice === 'revise';
  const adopting = choice === 'add' || choice === 'revise';
  const target = useQuery(lookup, (signal) =>
    lookup
      ? host.request<PublicRecord>('read', { entryId: lookup }, signal)
      : Promise.resolve(null),
  );
  const current = lookup === targetId.trim() ? target?.data : undefined;
  const frozenRef = saved?.targetRef || item.targetRef;
  const frozenHash = saved?.baseHash || item.baseHash;
  const changed =
    current &&
    frozenRef?.split('@')[0] === current.entry.entryId &&
    (frozenRef !== current.ref || (frozenHash && frozenHash !== current.contentHash));
  const setField = (
    key: 'entryId' | 'version' | 'title' | 'summary' | 'bodyMarkdown',
    value: string,
  ) => setEntry((prev) => ({ ...prev, [key]: value }));
  function saveDecision() {
    setEvidenceError('');
    const decision: SubmissionDecision = { decision: choice };
    if (needsTarget && current) {
      decision.targetRef = current.ref;
      decision.baseHash = current.contentHash;
    }
    if (adopting) {
      try {
        const sources: Source[] = JSON.parse(cards);
        const refs: SourceRef[] = JSON.parse(citations);
        if (!Array.isArray(sources) || !Array.isArray(refs))
          throw new Error('引用和来源卡须填写 JSON 数组。');
        const next = {
          ...entry,
          sourceRefs: refs,
        };
        if (choice === 'revise' && current) next.entryId = current.entry.entryId;
        checkSourceEvidence(next, sources, true);
        next.sourceRefs = editedCitations(refs, sources, originalEntry.sourceRefs, originalCards);
        decision.entry = next;
        decision.sources = sources;
        decision.tagDefinitions = saved?.tagDefinitions ?? item.tagDefinitions ?? [];
      } catch (error) {
        setEvidenceError(message(error));
        return;
      }
    }
    save(decision);
  }
  return (
    <section className="panel section" aria-label={'审核 ' + item.itemId}>
      <h3>{item.entry.title}</h3>
      <p>
        {item.itemId} · 整理建议：{choices[item.proposal]}
      </p>
      <p className="prose">{item.rationale}</p>
      <h4>受限依据</h4>
      <p>
        {item.artifactRef} · {item.anchor}
      </p>
      {item.excerpt && <blockquote className="prose">{item.excerpt}</blockquote>}
      <p>移交与公开许可：{item.permission}</p>
      <details>
        <summary>查看提交的完整公开内容与来源卡</summary>
        <pre className="prose">
          {JSON.stringify(
            { entry: item.entry, sources: item.sources, tagDefinitions: item.tagDefinitions },
            null,
            2,
          )}
        </pre>
      </details>
      <p>已保存决定：{choices[saved?.decision || 'pending']}</p>
      {saved?.entry && (
        <details>
          <summary>查看已核定的公开内容</summary>
          <p>
            {saved.entry.title} · {saved.entry.entryId}@{saved.entry.version}
          </p>
          <p className="prose">{saved.entry.bodyMarkdown}</p>
        </details>
      )}
      {saved?.targetRef && (
        <a href={entryUrl(saved.targetRef.split('@')[0]!)} target="_blank" rel="noreferrer">
          {saved.targetRef}
        </a>
      )}
      {saved?.publishedRef && (
        <p>
          已发行 <a href={entryUrl(saved.publishedRef.split('@')[0]!)}>{saved.publishedRef}</a>
        </p>
      )}
      {editable && (
        <fieldset className="submission-fields" disabled={busy} onChange={onEdit}>
          <legend>本项审核</legend>
          <label>
            处理方式
            <select
              value={choice}
              onChange={(e) => setChoice(e.target.value as SubmissionDecision['decision'])}
            >
              {Object.entries(choices).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {needsTarget && (
            <>
              <label>
                目标知识 ID
                <input value={targetId} onChange={(e) => setTargetId(e.target.value)} />
              </label>
              <button
                type="button"
                className="secondary"
                disabled={!targetId.trim()}
                onClick={() => setLookup(targetId.trim())}
              >
                核对当前条目
              </button>
              {target?.error && <Alert>{target.error}</Alert>}
              {current && (
                <div className="section">
                  <strong>{current.entry.title}</strong> · {current.ref}
                  <p className="prose">{current.entry.bodyMarkdown}</p>
                  {changed && (
                    <p role="status">当前条目与投稿基线不同，请按当前正文重新核对后保存决定。</p>
                  )}
                </div>
              )}
            </>
          )}
          {adopting && (
            <>
              <div className="form-grid">
                <label>
                  知识 ID
                  <input
                    readOnly={choice === 'revise'}
                    value={choice === 'revise' ? current?.entry.entryId || targetId : entry.entryId}
                    onChange={(e) => setField('entryId', e.target.value)}
                  />
                </label>
                <label>
                  拟发行版本
                  <input
                    value={entry.version}
                    onChange={(e) => setField('version', e.target.value)}
                  />
                </label>
              </div>
              <label>
                拟公开标题
                <input value={entry.title} onChange={(e) => setField('title', e.target.value)} />
              </label>
              <label>
                拟公开摘要
                <textarea
                  value={entry.summary}
                  onChange={(e) => setField('summary', e.target.value)}
                />
              </label>
              <label>
                拟公开正文
                <textarea
                  rows={7}
                  value={entry.bodyMarkdown}
                  onChange={(e) => setField('bodyMarkdown', e.target.value)}
                />
              </label>
              <details>
                <summary>核对结论引用与公开来源</summary>
                <label>
                  结论引用（JSON）
                  <textarea
                    rows={8}
                    value={citations}
                    onChange={(e) => setCitations(e.target.value)}
                  />
                </label>
                <label>
                  公开来源卡（JSON）
                  <textarea rows={8} value={cards} onChange={(e) => setCards(e.target.value)} />
                </label>
              </details>
            </>
          )}
          {evidenceError && <Alert>{evidenceError}</Alert>}
          <button
            type="button"
            disabled={(needsTarget && !current) || (adopting && !entry.bodyMarkdown.trim())}
            onClick={saveDecision}
          >
            保存本项决定
          </button>
        </fieldset>
      )}
    </section>
  );
}

function ReviewForm({
  detail,
  onContact,
  refresh,
  selectedId,
  selectItem,
}: {
  detail: SubmissionDetail;
  onContact: Contact;
  refresh: () => void;
  selectedId: string;
  selectItem: (value: string) => void;
}) {
  const host = useHost();
  const user = useContext(Account);
  const [comments, setComments] = useState(detail.reviewComments || '');
  const selected = detail.items.some((item) => item.itemId === selectedId)
    ? selectedId
    : detail.items[0]?.itemId;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [itemDirty, setItemDirty] = useState(false);
  const [editKey, resetItem] = useState(0);
  const item = detail.items.find((row) => row.itemId === selected);
  const editable = detail.statusCode === 'reviewing' || detail.statusCode === 'ready';
  async function write(suffix: string, fields: object) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await host.requestApi(reviewPath(detail.submissionId) + suffix, {
        method: 'POST',
        body: { expectedRevision: detail.revisionNo, ...fields },
      });
      refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      lock.current = false;
      setBusy(false);
      setConfirmPublish(false);
    }
  }
  return (
    <>
      <p>
        {detail.applicationId} · {states[detail.statusCode]} · 修订 {detail.revisionNo}
      </p>
      <p>
        来源版本 {detail.releaseId} · 创建人 {detail.creatorName || detail.creator} · 编辑人员{' '}
        {detail.lastUpdatorName || detail.lastUpdator}
        {detail.lastUpdator !== user.id && (
          <button
            type="button"
            className="secondary"
            onClick={() =>
              void onContact({
                type: 'private',
                id: detail.lastUpdator,
                title: detail.lastUpdatorName || detail.lastUpdator,
              }).catch((e) => setError(message(e)))
            }
          >
            联系编辑人员
          </button>
        )}
      </p>
      {detail.permission && <p>移交与公开许可 · {detail.permission}</p>}
      {detail.notes && <p>公开范围补充说明 · {detail.notes}</p>}
      {detail.operationId && (
        <p>
          发行操作号 <code>{detail.operationId}</code>
        </p>
      )}
      {detail.reviewer && (
        <p>
          最近审核人 {detail.reviewerName || detail.reviewer}{' '}
          {detail.reviewTime && new Date(detail.reviewTime).toLocaleString()}
        </p>
      )}
      <label>
        整单审核意见
        <textarea
          maxLength={2000}
          readOnly={!editable}
          value={comments}
          onChange={(e) => {
            setComments(e.target.value);
            setConfirmPublish(false);
          }}
        />
      </label>
      {editable && comments !== (detail.reviewComments || '') && (
        <button
          className="secondary"
          disabled={busy || itemDirty}
          onClick={() => void write('', { reviewComments: comments, decisions: {} })}
        >
          保存意见
        </button>
      )}
      <label>
        投稿条目（{detail.items.length}）
        <select
          disabled={itemDirty || busy}
          value={selected || ''}
          onChange={(e) => selectItem(e.target.value)}
        >
          {detail.items.map((row) => (
            <option key={row.itemId} value={row.itemId}>
              {choices[detail.decisions[row.itemId]?.decision || 'pending']} · {row.entry.title}
            </option>
          ))}
        </select>
      </label>
      {item && (
        <ItemReview
          key={item.itemId + editKey}
          onEdit={() => {
            setItemDirty(true);
            setConfirmPublish(false);
          }}
          item={item}
          saved={detail.decisions[item.itemId]}
          busy={busy}
          editable={editable}
          save={(decision) => {
            if (
              (decision.decision === 'reject' || decision.decision === 'pending') &&
              !comments.trim()
            ) {
              setError('请在整单审核意见中写明项号及不采纳或需补证的原因。');
              return;
            }
            void write('', { reviewComments: comments, decisions: { [item.itemId]: decision } });
          }}
        />
      )}
      {itemDirty && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => {
            resetItem((v) => v + 1);
            setItemDirty(false);
          }}
        >
          放弃本项未保存的修改
        </button>
      )}
      {error && (
        <Alert>
          {error}{' '}
          <button className="secondary" onClick={refresh}>
            重新读取投稿单
          </button>
        </Alert>
      )}
      {(detail.statusCode === 'ready' || detail.statusCode === 'publishing') && (
        <div className="actions">
          {confirmPublish ? (
            <>
              <button disabled={busy} onClick={() => void write('/publish', {})}>
                确认发布采纳项
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => setConfirmPublish(false)}
              >
                取消
              </button>
            </>
          ) : (
            <button
              disabled={busy || itemDirty || comments !== (detail.reviewComments || '')}
              onClick={() => setConfirmPublish(true)}
            >
              {detail.statusCode === 'publishing' ? '继续发行并核对回执' : '发布采纳项'}
            </button>
          )}
        </div>
      )}
    </>
  );
}

export function SubmissionReview({ id, onContact }: { id: string; onContact: Contact }) {
  const host = useHost();
  const [revision, refresh] = useState(0);
  const [selectedId, selectItem] = useState('');
  const result = useQuery(id + ':' + revision, (signal) =>
    host.requestApi<SubmissionDetail>(reviewPath(id), { signal }),
  );
  return (
    <>
      <Heading title="项目投稿审核">
        <a href={listUrl()}>返回项目投稿</a> · <code>{id}</code>
      </Heading>
      {result?.data ? (
        <ReviewForm
          key={result.data.revisionNo}
          detail={result.data}
          selectedId={selectedId}
          selectItem={selectItem}
          onContact={onContact}
          refresh={() => refresh((v) => v + 1)}
        />
      ) : (
        <Loading error={result?.error} />
      )}
    </>
  );
}
