import { Modal } from 'antd';
import { useContext, useState } from 'react';
import { CandidateEditor, RegisterSource } from './candidate-editor';
import { RecordBody } from './catalog';
import { MaintenanceList } from './maintenance-list';
import {
  Account,
  Alert,
  Heading,
  Loading,
  entryUrl,
  format,
  maintenanceUrl,
  message,
  useHost,
  useQuery,
  useWrite,
} from './shared';
import { statuses, type Candidate, type Diff, type PublicRecord } from './types';
import type { ChatFocusTarget } from '@shenbi/im/types';
import { SubmissionList, SubmissionReview } from './submission-review';

function CandidatePage({ id, edit }: { id: string; edit: boolean }) {
  const user = useContext(Account),
    host = useHost();
  const [epoch, setEpoch] = useState(0);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [confirmAction, setConfirmAction] = useState<'publish' | 'delete' | 'withdraw'>();
  const op = useWrite();
  const result = useQuery<{ c: Candidate; preview?: Diff; previewError?: string }>(
    id + '@' + epoch,
    async (signal) => {
      const args = { candidateId: id };
      const c = await host.request<Candidate>('candidate_read', args, signal);
      if (c.status !== 'draft' || edit) return { c };
      try {
        const preview = await host.request<Diff>('merge_preview', args, signal);
        if (c.revision !== preview.revision)
          throw new Error('维护记录正在更新，请重新读取以核对差异。');
        return { c, preview };
      } catch (error) {
        return { c, previewError: message(error) };
      }
    },
  );
  const refresh = () => {
    setConfirmAction(undefined);
    setEpoch((n) => n + 1);
  };
  if (!result?.data)
    return (
      <>
        <Heading title="维护记录详情">
          <a href={maintenanceUrl()}>返回维护记录</a>
        </Heading>
        <Loading error={result?.error} />
        {result?.error && <button onClick={refresh}>重新读取</button>}
      </>
    );
  const { c, preview, previewError } = result.data;
  const { entry } = c;
  const ref = entry.entryId + '@' + entry.version;
  const isDraft = c.status === 'draft';
  const mutable = isDraft && user.actions.includes('candidate_update');
  if (edit && mutable)
    return <CandidateEditor key={c.candidateId + '@' + c.revision} candidate={c} />;
  const canPublish =
    Boolean(preview) && Boolean(user.id) && user.actions.includes('release_publish');
  const canDelete = Boolean(user.id) && isDraft && user.actions.includes('candidate_delete');
  const canWithdraw = c.isCurrent && user.actions.includes('release_withdraw');
  const canDeleteKnowledge =
    (c.isCurrent || c.isWithdrawnHead) && user.actions.includes('entry_delete');
  function run(action: string, fields: object, notice: string) {
    void op.write(action, fields, () => {
      setNote('');
      setStatus(notice);
      refresh();
    });
  }
  const target = { candidateId: id, expectedRevision: c.revision };
  return (
    <>
      <Heading title={entry.title}>
        <div className="actions">
          <a href={maintenanceUrl()}>返回维护记录</a>
          <span className="chip">{statuses[c.status]}</span>
          <small>
            修订 {c.revision} · {ref}
          </small>
        </div>
      </Heading>
      {status && (
        <p className="notice" role="status">
          {status}
        </p>
      )}
      <RecordBody
        record={{
          entry: c.entry,
          ref,
          contentHash: c.contentHash,
          sources: c.sources,
          tagDefinitions: c.tagDefinitions || [],
        }}
      />
      <section className="panel section restricted-evidence">
        <h2>受限依据和整理理由</h2>
        <small>{c.evidence.locator}</small>
        {c.evidence.excerpt && <p className="prose">{c.evidence.excerpt}</p>}
        <h3>取材与传播许可</h3>
        <p>{c.evidence.permission}</p>
        <p>{c.evidence.allowExternalAgent ? '已获准由外部 Agent 处理' : '仅供工作台处理'}</p>
        <h3>整理或修订理由</h3>
        <p>{c.rationale}</p>
        {c.suggestions?.map((s, i) => (
          <div key={i}>
            <h3>{s.field}</h3>
            <p>{s.change}</p>
            <p>{s.reason}</p>
            <code>
              {s.sourceRef}#{s.anchor}
            </code>
          </div>
        ))}
      </section>
      {isDraft && (
        <section className="panel section">
          <h2>草稿差异</h2>
          <p>{c.baseRef ? '比较基准 ' + c.baseRef : '新增条目'}</p>
          {previewError && (
            <Alert>
              {previewError}{' '}
              <button type="button" className="secondary" onClick={refresh}>
                重新读取
              </button>
            </Alert>
          )}
          {preview?.changes.map((item) => (
            <details key={item.field}>
              <summary>{item.field}</summary>
              <div className="diff-pair">
                <div>
                  <h3>原值</h3>
                  <pre>{format(item.before) ?? '尚无'}</pre>
                </div>
                <div>
                  <h3>拟议值</h3>
                  <pre>{format(item.after) ?? '移除'}</pre>
                </div>
              </div>
            </details>
          ))}
        </section>
      )}
      {(mutable || canDelete || canPublish || c.isCurrent || canDeleteKnowledge) && (
        <section className="panel section edit">
          <h2>版本操作</h2>
          {canWithdraw && (
            <label>
              撤回原因
              <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          )}
          {op.error && (
            <Alert>
              {op.error}{' '}
              <button type="button" className="secondary" onClick={refresh}>
                重新读取
              </button>
            </Alert>
          )}
          <div className="actions">
            {mutable && <a href={maintenanceUrl({ candidate: id, edit: '1' })}>编辑草稿</a>}
            {canDelete && !confirmAction && (
              <button
                className="danger"
                disabled={op.busy}
                onClick={() => setConfirmAction('delete')}
              >
                删除草稿
              </button>
            )}
            {canPublish && !confirmAction && (
              <button disabled={op.busy} onClick={() => setConfirmAction('publish')}>
                直接发布
              </button>
            )}
            {c.isCurrent && <a href={entryUrl(entry.entryId)}>查看当前知识</a>}
            {canWithdraw && (
              <button
                className="danger"
                disabled={op.busy || !note.trim()}
                onClick={() => setConfirmAction('withdraw')}
              >
                撤回此版本
              </button>
            )}
            {canDeleteKnowledge && (
              <button
                type="button"
                className="danger"
                disabled={op.busy}
                onClick={() => {
                  if (
                    window.confirm(
                      `确认删除「${entry.title}」（${ref}）？该知识及其关联草稿将从维护工作台、公开目录和检索结果中移除。Git 历史与操作回执将保留。`,
                    )
                  ) {
                    void op.write('entry_delete', { ref, expectedHash: c.contentHash }, () =>
                      location.assign(maintenanceUrl()),
                    );
                  }
                }}
              >
                删除知识
              </button>
            )}
          </div>
          {canWithdraw && confirmAction === 'withdraw' && (
            <Modal
              open
              title="撤回此版本？"
              okText="确认撤回"
              cancelText="取消"
              okButtonProps={{ danger: true, disabled: !note.trim() }}
              confirmLoading={op.busy}
              onCancel={() => setConfirmAction(undefined)}
              onOk={() => {
                setConfirmAction(undefined);
                run(
                  'release_withdraw',
                  { ref, expectedHash: c.contentHash, reason: note.trim() },
                  '已撤回此版本。',
                );
              }}
            >
              <p>
                「{entry.title}」的版本 {ref} 将停止公开供应。
              </p>
              <p>撤回原因：{note}</p>
            </Modal>
          )}
          {confirmAction && confirmAction !== 'withdraw' && (
            <div>
              <p>
                {confirmAction === 'delete' ? '确认删除草稿' : '确认向所有人发布'} {ref}（修订{' '}
                {c.revision}）？
              </p>
              <div className="actions">
                {confirmAction === 'delete' && canDelete && (
                  <button
                    className="danger"
                    disabled={op.busy}
                    onClick={() => {
                      void op.write('candidate_delete', target, () =>
                        location.assign(maintenanceUrl()),
                      );
                    }}
                  >
                    确认删除
                  </button>
                )}
                {confirmAction === 'publish' && canPublish && (
                  <button
                    disabled={op.busy}
                    onClick={() =>
                      run(
                        'release_publish',
                        { ...target, contentHash: c.contentHash },
                        '当前修订已直接发布。',
                      )
                    }
                  >
                    确认直接发布
                  </button>
                )}
                <button
                  className="secondary"
                  disabled={op.busy}
                  onClick={() => setConfirmAction(undefined)}
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
function FromPublished({ base }: { base: string }) {
  const host = useHost();
  const result = useQuery(base, (s) => host.request<PublicRecord>('read', { entryId: base }, s));
  return result?.data ? <CandidateEditor base={result.data} /> : <Loading error={result?.error} />;
}
export function Maintenance({
  onContact,
}: {
  onContact: (target: ChatFocusTarget) => Promise<void>;
}) {
  const user = useContext(Account);
  const params = new URLSearchParams(window.location.search);
  if (user.actions.includes('submission_review')) {
    const submission = params.get('submission');
    if (submission) return <SubmissionReview id={submission} onContact={onContact} />;
    if (params.has('submissions')) return <SubmissionList />;
  }
  const id = params.get('candidate'),
    base = params.get('base');
  if (id) return <CandidatePage id={id} edit={params.get('edit') === '1'} />;
  if (params.has('register') && user.actions.includes('source_register')) return <RegisterSource />;
  if (user.actions.includes('candidate_create')) {
    if (base) return <FromPublished base={base} />;
    if (params.has('new') || params.has('source'))
      return <CandidateEditor sourceId={params.get('source') || undefined} />;
  }
  return <MaintenanceList />;
}
