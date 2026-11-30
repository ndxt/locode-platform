import { Alert, Button, Input, Modal, Pagination, Select, Space } from 'antd';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import type {
  SubmissionApplication,
  SubmissionDetail,
  SubmissionHeader,
  SubmissionItem,
} from '@locode/specialty/submission-types';
import { dateLabel, SubmissionInformation } from './SubmissionInformation';
import { PROJECT_KNOWLEDGE_VIEW_ID } from './version-navigation';
import { canSupplementSubmission, canUpdateSubmission } from './specialty-submission';
import { submissionDrafts, type SubmissionDraft } from './submission-draft';
import { SubmissionSelection } from './SubmissionSelection';
import {
  SUBMISSION_COMMANDS as commands,
  submissionText as t,
  type InvokeSubmission,
} from './specialty-submission';

const historyPageSize = 20;

export function ProjectKnowledgeSubmission({
  applicationId,
  currentUserCode,
  disabled,
  active = true,
  invoke,
  children,
}: {
  applicationId: string;
  currentUserCode?: string | undefined;
  disabled: boolean;
  active?: boolean;
  invoke: InvokeSubmission;
  children: ReactNode;
}) {
  const locale = useCurrentLocale();
  const [status, setStatus] = useState<SubmissionApplication>();
  const [detail, setDetail] = useState<SubmissionDetail>();
  const [editor, setEditor] = useState<SubmissionDraft>();
  const [busy, setBusy] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const getStatus = useCallback(
    async (page = 1) =>
      (await invoke(commands.status, { page, pageSize: historyPageSize })) as SubmissionApplication,
    [invoke],
  );
  useEffect(() => {
    if (!active) return;
    setBusy(false);
    const seq = ++generation.current;
    if (applicationId) {
      void getStatus().then(
        (next) => {
          if (seq === generation.current) setStatus(next);
        },
        () => {},
      );
    }
    return () => {
      ++generation.current;
    };
  }, [active, applicationId, getStatus]);

  const run = async (action: (seq: number) => Promise<void>) => {
    const seq = ++generation.current;
    setBusy(true);
    setError('');
    try {
      await action(seq);
    } catch (err) {
      if (seq === generation.current) setError(err instanceof Error ? err.message : t('failed'));
    } finally {
      if (seq === generation.current) setBusy(false);
    }
  };
  const openDetails = async (header: SubmissionHeader, seq: number) => {
    const row = (await invoke(commands.detail, {
      submissionId: header.submissionId,
    })) as SubmissionDetail;
    if (seq === generation.current) {
      setDetail(row);
    }
  };
  async function edit(next: SubmissionApplication, seq: number, prior?: SubmissionDetail) {
    if (!currentUserCode || !next.eligible || !next.releaseId)
      throw new Error(next.reason || t('ineligible'));
    const baseSubmissionId = prior ? prior.baseSubmissionId : next.lastPublished?.submissionId;
    const saved = await submissionDrafts.get(applicationId);
    // For a new application the server proposes a fresh ID on every status request.
    const sameApplication = prior
      ? saved?.submissionId === prior.submissionId && saved.revision === prior.revisionNo
      : saved?.revision === 0 &&
        saved.baseSubmissionId === baseSubmissionId &&
        saved.submissionId !== next.latest?.submissionId;
    if (sameApplication && saved) {
      if (seq !== generation.current) return;
      const releaseId =
        prior?.releaseId ??
        (next.releases.some((r) => r.releaseId === saved.releaseId)
          ? saved.releaseId
          : next.releaseId);
      const draft =
        saved.releaseId === releaseId && saved.baseSubmissionId === baseSubmissionId
          ? saved
          : await submissionDrafts.update(applicationId, (current) => ({
              ...current,
              releaseId,
              baseSubmissionId,
            }));
      if (seq === generation.current) setEditor(draft);
      return;
    }
    const linked =
      baseSubmissionId && !prior
        ? ((await invoke(commands.linked, {})) as { items: SubmissionItem[] })
        : undefined;
    if (seq !== generation.current) return;
    const draft = await submissionDrafts.save(applicationId, {
      submissionId: prior?.submissionId || next.submissionId,
      releaseId: prior?.releaseId ?? next.releaseId,
      revision: prior?.revisionNo ?? 0,
      baseSubmissionId,
      items: prior?.items ?? linked?.items ?? [],
      checked: prior?.items.map((item) => item.itemId) ?? [],
      notes: prior?.notes ?? '',
      permission: prior?.permission || t('publicPermission'),
    });
    if (seq === generation.current) setEditor(draft);
  }

  const editing = !!editor;
  useEffect(() => {
    if (!editing) return;
    let listening = true;
    const refresh = () => {
      void submissionDrafts
        .get(applicationId)
        .then((draft) => {
          if (listening) setEditor(draft);
        })
        .catch(() => {
          if (listening) setError(t('storageFailed'));
        });
    };
    const unsubscribe = submissionDrafts.subscribe(applicationId, refresh);
    refresh();
    return () => {
      listening = false;
      unsubscribe();
    };
  }, [applicationId, editing]);

  function change(fn: (draft: SubmissionDraft) => SubmissionDraft) {
    if (!editor) return;
    setEditor(fn(editor));
    void submissionDrafts.update(applicationId, fn).catch(() => setError(t('storageFailed')));
  }

  async function curate() {
    if (!editor) return;
    await invoke('tab.pin', {});
    const result = await invoke('workbench.openView', {
      viewId: PROJECT_KNOWLEDGE_VIEW_ID,
      label: t('workspace'),
      preview: false,
      params: { applicationId },
    });
    if ((result as { opened?: boolean } | undefined)?.opened === false)
      throw new Error(t('failed'));
    close();
  }

  async function submit(seq: number) {
    if (!editor) return;
    const draft = await submissionDrafts.get(applicationId);
    if (!draft) throw new Error(t('storageFailed'));
    const ids = new Set(draft.checked);
    const items = draft.items.filter((item) => ids.has(item.itemId));
    if (!items.length || !draft.permission.trim()) throw new Error(t('ineligibleSelection'));
    const receipt = (await invoke(commands.submit, {
      submissionId: draft.submissionId,
      expectedRevision: draft.revision,
      releaseId: draft.releaseId,
      ...(draft.baseSubmissionId && { baseSubmissionId: draft.baseSubmissionId }),
      permission: draft.permission.trim(),
      ...(draft.notes.trim() && { notes: draft.notes.trim() }),
      items,
    })) as SubmissionDetail;
    const cleared = submissionDrafts.clear(applicationId);
    if (seq === generation.current) {
      setEditor(undefined);
      setDetail(receipt);
      setStatus((current) => current && { ...current, latest: receipt });
    }
    await cleared;
    const next = await getStatus();
    if (seq === generation.current) setStatus(next);
  }
  const open = (update = false) =>
    void run(async (seq) => {
      const next = await getStatus();
      if (seq !== generation.current) return;
      setStatus(next);
      setHistoryPage(1);
      setEditor(undefined);
      setDetail(undefined);
      if (next.latest && (!update || !canUpdateSubmission(next))) {
        await openDetails(next.latest, seq);
      } else {
        if (!next.eligible || !next.releaseId) throw new Error(next.reason || t('ineligible'));
        await edit(next, seq);
      }
    });
  const close = () => {
    ++generation.current;
    setBusy(false);
    setDetail(undefined);
    setEditor(undefined);
    setError('');
  };
  const canUpdate = status && canUpdateSubmission(status);
  const canSupplement = detail && status && canSupplementSubmission(status, detail);
  const modalOpen = Boolean(editor || detail);
  return (
    <>
      <Space wrap>
        {children}
        <Button disabled={disabled || busy} onClick={() => open()}>
          {t(status?.latest ? 'view' : 'apply')}
        </Button>
        {canUpdate && (
          <Button disabled={disabled || busy} onClick={() => open(true)}>
            {t('update')}
          </Button>
        )}
      </Space>
      {error && !modalOpen && <Alert type="warning" showIcon title={error} />}
      {modalOpen && (
        <Modal
          open
          title={
            editor
              ? t(detail ? 'supplement' : editor.baseSubmissionId ? 'update' : 'apply')
              : t('view')
          }
          width={960}
          onCancel={close}
          closable={!busy}
          mask={{ closable: !busy }}
          keyboard={!busy}
          footer={
            <Space>
              <Button disabled={busy} onClick={close}>
                {t('closeDialog')}
              </Button>
              {!editor && canSupplement && (
                <Button
                  disabled={busy || disabled || !status?.eligible}
                  onClick={() => void run((seq) => edit(status!, seq, detail))}
                >
                  {t('supplement')}
                </Button>
              )}
              {editor && (
                <Button
                  type="primary"
                  loading={busy}
                  disabled={disabled || !editor.checked.length || !editor.permission.trim()}
                  onClick={() => void run(submit)}
                >
                  {t(detail ? 'resubmit' : 'confirm')}
                </Button>
              )}
            </Space>
          }
        >
          {error && <Alert type="error" title={error} showIcon />}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 24 }}>
            <section aria-label={t('applicationForm')} style={{ flex: '1 1 240px', minWidth: 0 }}>
              {!editor && status && status.historyTotal > 1 && (
                <Select
                  aria-label={t('history')}
                  value={detail?.submissionId}
                  loading={busy}
                  disabled={busy}
                  options={status.history.map((h) => ({
                    value: h.submissionId,
                    label: dateLabel(h.createTime, locale) + ' · ' + h.submissionId,
                  }))}
                  onChange={(id) =>
                    void run((seq) =>
                      openDetails(status.history.find((h) => h.submissionId === id)!, seq),
                    )
                  }
                />
              )}
              {!editor && status && status.historyTotal > historyPageSize && (
                <Pagination
                  simple
                  aria-label={t('history')}
                  current={historyPage}
                  pageSize={historyPageSize}
                  total={status.historyTotal}
                  showSizeChanger={false}
                  disabled={busy}
                  onChange={(page) =>
                    void run(async (seq) => {
                      const next = await getStatus(page);
                      if (seq !== generation.current || !next.history[0]) return;
                      await openDetails(next.history[0], seq);
                      if (seq === generation.current) {
                        setStatus(next);
                        setHistoryPage(page);
                      }
                    })
                  }
                />
              )}
              {editor && status ? (
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <label>
                    {t('release')}
                    <Select
                      aria-label={t('release')}
                      value={editor.releaseId}
                      style={{ width: '100%' }}
                      disabled={busy || !!detail}
                      options={status.releases.map((r) => ({
                        value: r.releaseId,
                        label: r.version + ' · ' + r.commitId.slice(0, 10),
                      }))}
                      onChange={(releaseId) => change((draft) => ({ ...draft, releaseId }))}
                    />
                  </label>
                  <label>
                    {t('permission')}
                    <Input.TextArea
                      value={editor.permission}
                      disabled={busy}
                      onChange={(e) => {
                        const permission = e.target.value;
                        change((draft) => ({ ...draft, permission }));
                      }}
                    />
                  </label>
                  <label>
                    {t('publicNotes')}
                    <Input.TextArea
                      value={editor.notes}
                      disabled={busy}
                      placeholder={t('publicNotesHint')}
                      onChange={(e) => {
                        const notes = e.target.value;
                        change((draft) => ({ ...draft, notes }));
                      }}
                    />
                  </label>
                  {detail?.reviewComments && (
                    <p>
                      {t('latestReview')} · {detail.reviewComments}
                    </p>
                  )}
                </Space>
              ) : (
                detail && (
                  <SubmissionInformation
                    detail={detail}
                    currentUserCode={currentUserCode}
                    invoke={invoke}
                    disabled={busy}
                    showItems={false}
                  />
                )
              )}
            </section>
            {editor ? (
              <SubmissionSelection
                items={editor.items}
                checked={editor.checked}
                noKnowledgeReason={editor.noKnowledgeReason}
                busy={busy}
                onCheck={(id, selected) =>
                  change((draft) => ({
                    ...draft,
                    checked: selected
                      ? [...new Set([...draft.checked, id])]
                      : draft.checked.filter((v) => v !== id),
                  }))
                }
                onCurate={() => void run(curate)}
              />
            ) : (
              detail && (
                <SubmissionSelection
                  items={detail.items}
                  decisions={detail.decisions}
                  busy={busy}
                />
              )
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
