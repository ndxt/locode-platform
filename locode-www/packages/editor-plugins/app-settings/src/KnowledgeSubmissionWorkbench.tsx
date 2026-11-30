import { Alert, Button, Empty, Input, Popconfirm, Space, Spin } from 'antd';
import { useEffect, useRef, useState } from 'react';
import {
  getPluginCommandAccess,
  getPluginStorageAccess,
  type PluginContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { useCurrentLocale } from '@shenbi/i18n';
import type { SubmissionItem } from '@locode/specialty/submission-types';
import { KnowledgeMaterialsPicker } from './KnowledgeMaterialsPicker';
import { SubmissionItems } from './SubmissionItems';
import { submissionText as t } from './specialty-submission';
import { submissionDrafts, type SubmissionDraft } from './submission-draft';
import './project-knowledge.css';

export function KnowledgeSubmissionWorkbench({
  context,
  tab,
}: {
  context: PluginContext;
  tab: WorkbenchViewRenderContext;
}) {
  useCurrentLocale();
  const applicationId = context.backend?.applicationId;
  if (!context.backend?.userCode || !applicationId || applicationId !== tab.params?.applicationId) {
    return <Alert type="warning" title={t('draftUnavailable')} showIcon />;
  }
  return (
    <KnowledgeEditor context={context} applicationId={applicationId} active={tab.active ?? true} />
  );
}

function KnowledgeEditor({
  context,
  applicationId,
  active,
}: {
  context: PluginContext;
  applicationId: string;
  active: boolean;
}) {
  const [draft, setDraft] = useState<SubmissionDraft>();
  const [selectedId, setSelectedId] = useState<string>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState('');
  const commands = useRef(context.commands);
  useEffect(() => {
    commands.current = context.commands;
  }, [context.commands]);

  useEffect(() => {
    let sequence = 0;
    const load = async () => {
      const read = ++sequence;
      try {
        const saved = await submissionDrafts.get(applicationId);
        if (sequence !== read) return;
        if (!saved) {
          setDraft(undefined);
          throw new Error(t('draftUnavailable'));
        }
        setDraft(saved);
        setError('');
      } catch (err) {
        if (sequence === read) setError(err instanceof Error ? err.message : t('failed'));
      }
    };
    const unsubscribe = submissionDrafts.subscribe(applicationId, () => void load());
    void load();
    return () => {
      sequence++;
      unsubscribe();
    };
  }, [applicationId]);

  useEffect(() => {
    if (!active) return;
    let mounted = true;
    const show = async () => {
      const result = await commands.current?.execute('workbench.openAuxiliaryPanel', {
        panelId: 'locode-ai-agents',
      });
      if (!(result as { opened?: boolean } | undefined)?.opened)
        throw new Error(t('agentUnavailable'));
    };
    void show().catch(() => {
      if (mounted) setError(t('agentUnavailable'));
    });
    return () => {
      mounted = false;
    };
  }, [active]);

  const appendToComposer = async (input: { prompt: string; workspacePaths?: string[] }) => {
    const access = getPluginCommandAccess(context);
    const result = await access.execute('workbench.openAuxiliaryPanel', {
      panelId: 'locode-ai-agents',
    });
    if (!(result as { opened?: boolean } | undefined)?.opened)
      throw new Error(t('agentUnavailable'));
    const composed = await access.execute('locode.aiAgents.compose', {
      applicationId,
      append: true,
      autoSubmit: false,
      ...input,
    });
    if (!(composed as { accepted?: boolean } | undefined)?.accepted)
      throw new Error(t('agentUnavailable'));
  };

  const update = async (mutate: (current: SubmissionDraft) => SubmissionDraft) => {
    try {
      await submissionDrafts.update(applicationId, mutate);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'));
      return false;
    }
  };
  const item = draft?.items.find((row) => row.itemId === selectedId) ?? draft?.items[0];
  return (
    <div className="pk-page">
      {error && <Alert type="warning" title={error} showIcon />}
      {!draft ? (
        !error && <Spin />
      ) : (
        <div className="pk-layout">
          <section className="pk-sidebar" aria-label={t('prepared')}>
            <h3>
              {t('prepared')} <span>({draft.items.length})</span>
            </h3>
            <div className="pk-list">
              {draft.items.map((row) => (
                <button
                  type="button"
                  key={row.itemId}
                  className="pk-list-item"
                  aria-pressed={row.itemId === item?.itemId}
                  onClick={() => setSelectedId(row.itemId)}
                >
                  {row.entry.title}
                </button>
              ))}
            </div>
            <Button onClick={() => setPickerOpen(true)}>{t('addMaterials')}</Button>
          </section>
          <section className="pk-detail" aria-label={t('details')}>
            {draft.noKnowledgeReason && (
              <Alert
                type="info"
                showIcon
                title={t('noKnowledge')}
                description={draft.noKnowledgeReason}
              />
            )}
            {item ? (
              <KnowledgeDetail
                key={item.itemId}
                item={item}
                onReference={() => {
                  void appendToComposer({
                    prompt: t('referencePrompt') + '\n\n' + JSON.stringify(item, null, 2),
                  }).catch(() => setError(t('agentUnavailable')));
                }}
                onSave={(fields) =>
                  update((current) => ({
                    ...current,
                    items: current.items.map((row) =>
                      row.itemId === item.itemId ? editKnowledgeItem(row, fields) : row,
                    ),
                  }))
                }
                onRemove={() =>
                  update((current) => ({
                    ...current,
                    items: current.items.filter((row) => row.itemId !== item.itemId),
                    checked: current.checked.filter((id) => id !== item.itemId),
                  }))
                }
              />
            ) : (
              !draft.noKnowledgeReason && <Empty description={t('draftEmpty')} />
            )}
          </section>
        </div>
      )}
      {pickerOpen && (
        <KnowledgeMaterialsPicker
          filesystem={getPluginStorageAccess(context).filesystem}
          onAdd={(paths) =>
            appendToComposer({ prompt: t('materialsPrompt'), workspacePaths: paths })
          }
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}

type EditableFields = Pick<SubmissionItem['entry'], 'title' | 'summary' | 'bodyMarkdown'>;

export function editKnowledgeItem(item: SubmissionItem, fields: EditableFields): SubmissionItem {
  const entry = { ...item.entry, ...fields };
  if (
    item.proposal !== 'reuse' ||
    (entry.title === item.entry.title &&
      entry.summary === item.entry.summary &&
      entry.bodyMarkdown === item.entry.bodyMarkdown)
  )
    return { ...item, entry };

  const version = item.targetRef?.split('@')[1];
  if (!version || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(version))
    throw new Error(t('invalidPreview'));
  const parts = version.split('.').map(Number);
  for (let position = 2; position >= 0; position--) {
    if (parts[position]! < 999_999_999) {
      parts[position] = parts[position]! + 1;
      return { ...item, proposal: 'revise', entry: { ...entry, version: parts.join('.') } };
    }
    parts[position] = 0;
  }
  throw new Error(t('invalidPreview'));
}

function KnowledgeDetail({
  item,
  onReference,
  onSave,
  onRemove,
}: {
  item: SubmissionItem;
  onReference: () => void;
  onSave: (fields: EditableFields) => Promise<boolean>;
  onRemove: () => Promise<boolean>;
}) {
  const [edit, setEdit] = useState<EditableFields>();
  const [saving, setSaving] = useState(false);
  if (!edit)
    return (
      <>
        <Space className="pk-detail-actions">
          <Button size="small" onClick={onReference}>
            {t('referenceItem')}
          </Button>
          <Button
            size="small"
            onClick={() =>
              setEdit({
                title: item.entry.title,
                summary: item.entry.summary,
                bodyMarkdown: item.entry.bodyMarkdown,
              })
            }
          >
            {t('editItem')}
          </Button>
          <Popconfirm
            title={t('removeItemConfirm')}
            okText={t('removeItem')}
            cancelText={t('cancel')}
            onConfirm={onRemove}
          >
            <Button size="small">{t('removeItem')}</Button>
          </Popconfirm>
        </Space>
        <SubmissionItems items={[item]} />
      </>
    );
  return (
    <form
      className="pk-edit"
      onSubmit={async (event) => {
        event.preventDefault();
        setSaving(true);
        if (await onSave(edit)) setEdit(undefined);
        setSaving(false);
      }}
    >
      <label>
        {t('itemTitle')}
        <Input
          required
          value={edit.title}
          onChange={(event) => setEdit({ ...edit, title: event.target.value })}
        />
      </label>
      <label>
        {t('summary')}
        <Input.TextArea
          required
          value={edit.summary}
          autoSize={{ minRows: 2 }}
          onChange={(event) => setEdit({ ...edit, summary: event.target.value })}
        />
      </label>
      <label>
        {t('proposedText')}
        <Input.TextArea
          required
          value={edit.bodyMarkdown}
          autoSize={{ minRows: 8 }}
          onChange={(event) => setEdit({ ...edit, bodyMarkdown: event.target.value })}
        />
      </label>
      <Space>
        <Button
          htmlType="submit"
          type="primary"
          loading={saving}
          disabled={!edit.title.trim() || !edit.summary.trim() || !edit.bodyMarkdown.trim()}
        >
          {t('saveItem')}
        </Button>
        <Button disabled={saving} onClick={() => setEdit(undefined)}>
          {t('cancel')}
        </Button>
      </Space>
    </form>
  );
}
