import { useTranslation } from '@shenbi/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, DatePicker, Input, Select, Skeleton, Space } from 'antd';
import { Bug, CalendarClock, FileText, Lightbulb, Wrench } from 'lucide-react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type PluginContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import {
  getVditorPreviewUrl,
  VditorContent,
  type LocodeVditorUploadOptions,
  type VditorTheme,
} from '@shenbi/vditor-tools';
import dayjs from 'dayjs';
import {
  createIssue,
  getFeedbackIssue,
  getIssue,
  updateAssignee,
  updateFeedbackIssue,
  updateIssue,
  updateLabels,
} from './api';
import { ISSUES_DETAIL_VIEW_ID } from './constants';
import { issueText } from './i18n';
import {
  canonicalizeIssueMarkdown,
  createResourceHint,
  createResourceMarker,
  materializeIssueMarkdown,
} from './markdown';
import type { IssueSaveRegistry } from './save-registry';
import {
  createIssueComposeDraft,
  createIssueTemplateMarkdown,
  getMissingTemplateFields,
  hasIssueTemplateContent,
  isIssueTemplateId,
  isStandardIssueTemplateId,
  ISSUE_COMPOSE_DRAFT_VERSION,
  ISSUE_TEMPLATES,
  restoreIssueComposeDraft,
} from './templates';
import type {
  IssueCapabilities,
  IssueClass,
  IssueComposeDraft,
  IssueDraft,
  IssueMember,
  IssuePriority,
  IssueRecord,
  IssueTemplateId,
} from './types';

export interface IssueRelatedResource {
  type: 'page' | 'api';
  id: string;
  name: string;
}

interface IssueEditorMetadata {
  capabilities?: IssueCapabilities | undefined;
  members: IssueMember[];
  labelSuggestions: string[];
}

interface IssueEditorProps {
  context: PluginContext;
  tab?: WorkbenchViewRenderContext;
  saveRegistry?: IssueSaveRegistry;
  issue?: IssueRecord;
  onCancel?: () => void;
  onSaved?: () => void;
  onCreated?: (issue: IssueRecord) => void;
  onUpdated?: (issue: IssueRecord) => void;
  onSavingChange?: (saving: boolean) => void;
  metadata?: IssueEditorMetadata;
  onInitialize?: () => void | Promise<void>;
  onSavedIssue?: (issue: IssueRecord) => void | Promise<void>;
  feedback?: boolean;
  draftId?: string;
  relatedResource?: IssueRelatedResource;
  upload?: LocodeVditorUploadOptions;
  theme?: VditorTheme;
}

const EMPTY_METADATA: IssueEditorMetadata = { members: [], labelSuggestions: [] };
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const EMPTY_DRAFT: IssueDraft = {
  taskTitle: '',
  taskContent: '',
  taskClass: 'T',
  taskPriority: 'C',
  labels: [],
};

function getTypeText(): Record<IssueClass, string> {
  return { B: issueText('type.bug'), F: issueText('type.feature'), T: issueText('type.task') };
}
function getPriorityText(): Record<IssuePriority, string> {
  return {
    A: issueText('priority.A'),
    B: issueText('priority.B'),
    C: issueText('priority.C'),
    D: issueText('priority.D'),
    E: issueText('priority.E'),
  };
}

function labelsOf(issue: IssueRecord): string[] {
  return (issue.issueLabels ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function feedbackDraft(draft: IssueDraft, issue?: IssueRecord): IssueDraft {
  if (issue) {
    return {
      ...issueToDraft(issue),
      taskTitle: draft.taskTitle,
      taskContent: draft.taskContent,
      taskPriority: draft.taskPriority,
      deadlineTime: draft.deadlineTime,
    };
  }
  return {
    ...draft,
    issueTemplateId: 'bug',
    taskClass: 'B',
    taskOfficer: undefined,
    labels: ['bug'],
  };
}

function issueToDraft(issue: IssueRecord): IssueDraft {
  return {
    taskTitle: issue.taskTitle,
    taskContent: issue.taskContent ?? '',
    taskClass: issue.taskClass,
    taskPriority: issue.taskPriority,
    labels: labelsOf(issue),
    ...(issue.taskOfficer ? { taskOfficer: issue.taskOfficer } : {}),
    ...(issue.deadlineTime ? { deadlineTime: issue.deadlineTime } : {}),
    ...(issue.moduleId ? { moduleId: issue.moduleId } : {}),
    ...(issue.optMethod ? { optMethod: issue.optMethod } : {}),
    ...(issue.lastUpdateTime ? { lastUpdateTime: issue.lastUpdateTime } : {}),
  };
}

export function IssueEditor({
  context,
  tab,
  saveRegistry,
  issue,
  onCancel,
  onSaved,
  onCreated,
  onUpdated,
  onSavingChange,
  metadata = EMPTY_METADATA,
  onInitialize,
  onSavedIssue,
  feedback = false,
  draftId = 'runtime-feedback',
  relatedResource,
  upload,
  theme,
}: IssueEditorProps) {
  const { t } = useTranslation('pluginIssues');

  const commandAccess = useMemo(() => getPluginCommandAccess(context), [context]);
  const feedbackAccess = useMemo(() => getPluginFeedbackAccess(context), [context]);
  const storageAccess = useMemo(() => getPluginStorageAccess(context), [context]);
  const resourceType =
    relatedResource?.type ??
    (tab?.params?.issueResourceType === 'api'
      ? 'api'
      : tab?.params?.issueResourceType === 'page'
        ? 'page'
        : undefined);
  const resourceId =
    relatedResource?.id ??
    (typeof tab?.params?.issueResourceId === 'string' ? tab.params.issueResourceId : undefined);
  const contextRef = useRef(context);
  const resourceIdRef = useRef(resourceId);
  contextRef.current = context;
  resourceIdRef.current = resourceId;
  const resourceHint = useCallback(
    (keyword: string) => createResourceHint(contextRef.current, resourceIdRef.current)(keyword),
    [],
  );
  const resourceName =
    relatedResource?.name ??
    (typeof tab?.params?.issueResourceName === 'string'
      ? tab.params.issueResourceName
      : t('sidebar.currentResource'));
  const linkedResource =
    resourceType && resourceId ? createResourceMarker(resourceType, resourceId, resourceName) : '';
  const issueTemplateMarker = issue?.taskContent?.match(
    /<!--\s*locode-issue-template:(bug|feature|task)@\d+\s*-->/,
  );
  const requestedTemplateId = issue
    ? feedback
      ? (issueTemplateMarker?.[1] as IssueTemplateId | undefined)
      : undefined
    : feedback
      ? 'bug'
      : isIssueTemplateId(tab?.params?.issueTemplateId)
        ? tab.params.issueTemplateId
        : resourceType && resourceId
          ? 'bug'
          : undefined;
  const defaultDraft = issue
    ? issueToDraft(issue)
    : {
        ...EMPTY_DRAFT,
        ...(requestedTemplateId ? { issueTemplateId: requestedTemplateId } : {}),
        ...(isStandardIssueTemplateId(requestedTemplateId)
          ? {
              taskClass: ISSUE_TEMPLATES[requestedTemplateId].taskClass,
              labels: [ISSUE_TEMPLATES[requestedTemplateId].systemLabel],
            }
          : {}),
        ...(requestedTemplateId === 'blank' && linkedResource
          ? { taskContent: `## 关联资源\n${linkedResource}` }
          : {}),
      };
  const defaultComposeDraft = createIssueComposeDraft(defaultDraft, requestedTemplateId, {
    ...(linkedResource ? { relatedResources: linkedResource } : {}),
  });
  const [draft, setDraft] = useState<IssueDraft>(
    issue ? defaultDraft : defaultComposeDraft.issueDraft,
  );
  const [templateId, setTemplateId] = useState<IssueTemplateId | undefined>(requestedTemplateId);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const mountedRef = useRef(true);
  const initialRef = useRef(JSON.stringify(issue ? defaultDraft : defaultComposeDraft));
  const draftKey = `${context.backend?.applicationId ?? 'unknown'}:${context.backend?.userCode ?? 'unknown'}:${feedback ? `feedback:${draftId}${issue ? `:edit:${issue.taskId}` : ''}` : tab?.fileId}`;
  const readOnlyFeedback = Boolean(
    feedback &&
    issue &&
    (issue.taskReporter !== context.backend?.userCode ||
      issue.taskState !== 'O' ||
      issue.taskOfficer?.trim()),
  );

  useEffect(() => {
    mountedRef.current = true;
    void onInitialize?.();
    let disposed = false;
    void storageAccess.persistence
      ?.getJSON<unknown>('issues.drafts', draftKey)
      .then((saved) => {
        if (disposed) return;
        if (issue) {
          const value = saved && typeof saved === 'object' ? (saved as IssueDraft) : defaultDraft;
          setDraft(feedback ? feedbackDraft(value, issue) : value);
          initialRef.current = JSON.stringify(defaultDraft);
        } else {
          const value = restoreIssueComposeDraft(saved, defaultComposeDraft, {
            preferFallbackTemplate: Boolean(requestedTemplateId),
          });
          setDraft(feedback ? feedbackDraft(value.issueDraft) : value.issueDraft);
          setTemplateId(value.templateId);
          initialRef.current = JSON.stringify(defaultComposeDraft);
        }
        setReady(true);
      })
      .catch((error: unknown) => {
        if (disposed) return;
        feedbackAccess.notifications?.error?.(
          error instanceof Error ? error.message : String(error),
        );
        setReady(true);
      });
    if (!storageAccess.persistence) setReady(true);
    return () => {
      disposed = true;
      mountedRef.current = false;
    };
  }, []);

  const persistedDraft: IssueDraft | IssueComposeDraft = issue
    ? draft
    : {
        version: ISSUE_COMPOSE_DRAFT_VERSION,
        ...(templateId ? { templateId } : {}),
        templateVersion: isStandardIssueTemplateId(templateId)
          ? ISSUE_TEMPLATES[templateId].version
          : 1,
        issueDraft: draft,
      };
  const persistedDraftJson = JSON.stringify(persistedDraft);
  const dirty = ready && persistedDraftJson !== initialRef.current;
  useEffect(() => {
    if (!ready) return;
    if (tab) void commandAccess.execute('tab.syncState', { fileId: tab.fileId, isDirty: dirty });
    if (dirty)
      void storageAccess.persistence?.setJSON(
        'issues.drafts',
        draftKey,
        JSON.parse(persistedDraftJson),
      );
  }, [
    commandAccess,
    draftKey,
    dirty,
    persistedDraftJson,
    ready,
    storageAccess.persistence,
    tab?.fileId,
  ]);

  const selectTemplate = useCallback(
    async (nextTemplateId: IssueTemplateId) => {
      if (
        templateId &&
        templateId !== nextTemplateId &&
        hasIssueTemplateContent(draft, templateId)
      ) {
        const confirmed =
          (await feedbackAccess.dialogs?.confirm?.(issueText('editor.changeTemplateConfirm'))) ??
          true;
        if (!confirmed) return;
      }
      const previousSystemLabels = new Set(['bug', 'feature', 'task']);
      const nextTemplate = isStandardIssueTemplateId(nextTemplateId)
        ? ISSUE_TEMPLATES[nextTemplateId]
        : undefined;
      setTemplateId(nextTemplateId);
      setSubmitted(false);
      setDraft((current) => ({
        ...current,
        issueTemplateId: nextTemplateId,
        taskClass: nextTemplate?.taskClass ?? current.taskClass,
        labels: [
          ...(nextTemplate ? [nextTemplate.systemLabel] : []),
          ...current.labels.filter((label) => !previousSystemLabels.has(label.toLowerCase())),
        ],
        taskContent: isStandardIssueTemplateId(nextTemplateId)
          ? createIssueTemplateMarkdown(nextTemplateId, {
              ...(linkedResource ? { relatedResources: linkedResource } : {}),
            })
          : linkedResource
            ? `## 关联资源\n\n${linkedResource}`
            : '',
      }));
    },
    [draft, feedbackAccess.dialogs, linkedResource, templateId],
  );

  const returnToTemplateChooser = useCallback(async () => {
    if (hasIssueTemplateContent(draft, templateId)) {
      const confirmed =
        (await feedbackAccess.dialogs?.confirm?.(issueText('editor.changeTemplateConfirm'))) ??
        true;
      if (!confirmed) return;
    }
    setTemplateId(undefined);
    setSubmitted(false);
    setDraft((current) => ({
      ...current,
      issueTemplateId: undefined,
      taskContent: '',
      labels: current.labels.filter(
        (label) => !['bug', 'feature', 'task'].includes(label.toLowerCase()),
      ),
    }));
  }, [draft, feedbackAccess.dialogs, templateId]);

  const discard = useCallback(async () => {
    if (saving) return;
    if (dirty) {
      const confirmed =
        (await feedbackAccess.dialogs?.confirm?.(issueText('editor.discardConfirm'))) ?? true;
      if (!confirmed) return;
    }
    await storageAccess.persistence?.remove('issues.drafts', draftKey);
    if (tab) await commandAccess.execute('tab.syncState', { fileId: tab.fileId, isDirty: false });
    if (onCancel) {
      onCancel();
    } else if (tab) {
      await commandAccess.execute('tab.close', { fileId: tab.fileId });
    }
  }, [
    commandAccess,
    dirty,
    draftKey,
    feedbackAccess.dialogs,
    onCancel,
    saving,
    storageAccess.persistence,
    tab?.fileId,
  ]);

  const save = useCallback(async () => {
    if (!draft.taskTitle.trim() || saving || readOnlyFeedback || (!issue && !templateId)) return;
    setSubmitted(true);
    setSaving(true);
    try {
      onSavingChange?.(true);
      if (issue?.lastUpdateTime) {
        const latest = await (feedback ? getFeedbackIssue : getIssue)(context, issue.taskId);
        if (latest.lastUpdateTime && latest.lastUpdateTime !== issue.lastUpdateTime) {
          const overwrite = await feedbackAccess.dialogs?.confirm?.(
            issueText('editor.overwriteConfirm'),
          );
          if (!overwrite) return;
        }
      }
      const template = isStandardIssueTemplateId(templateId)
        ? ISSUE_TEMPLATES[templateId]
        : undefined;
      const normalizedDraft: IssueDraft = {
        ...(feedback ? feedbackDraft(draft, issue) : draft),
        taskTitle: draft.taskTitle.trim(),
        taskContent: canonicalizeIssueMarkdown(draft.taskContent),
        ...(!issue && templateId ? { issueTemplateId: templateId } : {}),
        ...(template && !(feedback && issue)
          ? {
              taskClass: template.taskClass,
              labels: [
                template.systemLabel,
                ...(feedback ? [] : draft.labels).filter(
                  (label) => label.toLowerCase() !== template.systemLabel.toLowerCase(),
                ),
              ],
            }
          : {}),
      };
      if (feedback && issue) {
        const content = normalizedDraft.taskContent
          .replace(/<!--\s*locode-issue-template:[^>]+-->/g, '')
          .trim();
        normalizedDraft.taskContent = issueTemplateMarker
          ? `${issueTemplateMarker[0]}\n\n${content}`
          : content;
      }
      let saved: IssueRecord;
      if (issue) {
        saved = await (feedback ? updateFeedbackIssue : updateIssue)(
          context,
          issue.taskId,
          normalizedDraft,
        );
        if (!feedback && metadata.capabilities?.canManageLabels)
          saved = await updateLabels(context, issue.taskId, normalizedDraft.labels);
        if (
          !feedback &&
          metadata.capabilities?.canAssign &&
          (normalizedDraft.taskOfficer || undefined) !== (issue.taskOfficer || undefined)
        )
          saved = await updateAssignee(context, issue.taskId, normalizedDraft.taskOfficer);
      } else {
        saved = await createIssue(context, normalizedDraft);
      }
      if (!feedback || mountedRef.current) {
        initialRef.current = JSON.stringify(
          issue ? normalizedDraft : createIssueComposeDraft(normalizedDraft, templateId),
        );
        setDraft(normalizedDraft);
      }
      if (feedback) {
        const storedDraft = await storageAccess.persistence?.getJSON('issues.drafts', draftKey);
        if (JSON.stringify(storedDraft) === persistedDraftJson) {
          await storageAccess.persistence?.remove('issues.drafts', draftKey);
        }
        if (!mountedRef.current) return;
      } else {
        await storageAccess.persistence?.remove('issues.drafts', draftKey);
      }
      if (tab) await commandAccess.execute('tab.syncState', { fileId: tab.fileId, isDirty: false });
      await onSavedIssue?.(saved);
      feedbackAccess.notifications?.success?.(
        issue ? issueText('editor.saved') : issueText('editor.created', { number: saved.issueNo }),
      );
      if (!issue && tab) {
        await commandAccess.execute('workbench.openView', {
          viewId: ISSUES_DETAIL_VIEW_ID,
          instanceId: saved.taskId,
          label: `#${saved.issueNo} ${saved.taskTitle}`,
          preview: false,
          params: { taskId: saved.taskId },
        });
        await commandAccess.execute('tab.close', { fileId: tab.fileId });
      }
      if (feedback) {
        if (issue) onUpdated?.(saved);
        else onCreated?.(saved);
      }
      onSaved?.();
    } catch (error) {
      feedbackAccess.notifications?.error?.(error instanceof Error ? error.message : String(error));
    } finally {
      if (mountedRef.current) setSaving(false);
      onSavingChange?.(false);
    }
  }, [
    commandAccess,
    context,
    draft,
    draftKey,
    feedbackAccess.dialogs,
    feedbackAccess.notifications,
    issue,
    onSaved,
    saving,
    metadata.capabilities,
    storageAccess.persistence,
    onSavedIssue,
    feedback,
    onCreated,
    onUpdated,
    readOnlyFeedback,
    onSavingChange,
    persistedDraftJson,
    tab?.fileId,
    templateId,
    issueTemplateMarker?.[0],
  ]);

  useEffect(() => saveRegistry?.register(save), [save, saveRegistry]);
  if (!ready)
    return (
      <div className="issues-page">
        <Skeleton active />
      </div>
    );
  const deadlineValue =
    draft.deadlineTime && dayjs(draft.deadlineTime).isValid() ? dayjs(draft.deadlineTime) : null;
  const activeTemplate = isStandardIssueTemplateId(templateId)
    ? ISSUE_TEMPLATES[templateId]
    : undefined;
  const missingTemplateFields =
    submitted && activeTemplate
      ? getMissingTemplateFields(activeTemplate.id, draft.taskContent)
      : [];
  const canSave = Boolean(!readOnlyFeedback && draft.taskTitle.trim() && (issue || templateId));

  if (!issue && !templateId) {
    const templateCards = Object.values(ISSUE_TEMPLATES);
    const templateIcons = {
      bug: <Bug size={22} />,
      feature: <Lightbulb size={22} />,
      task: <Wrench size={22} />,
    };
    return (
      <main className="issues-page issues-template-page">
        <header className="issues-page__header">
          <div>
            <h1>{t('navigation.create')}</h1>
            <p>{t('editor.chooserDescription')}</p>
          </div>
          <Button disabled={saving} onClick={() => void discard()}>
            {t('common.discard')}
          </Button>
        </header>
        <section className="issues-template-chooser" aria-label={t('editor.chooserLabel')}>
          {templateCards.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`issues-template-card is-${template.id}`}
              onClick={() => void selectTemplate(template.id)}
            >
              <span className="issues-template-card__icon">{templateIcons[template.id]}</span>
              <span className="issues-template-card__body">
                <strong>{t(`templates.${template.id}.name`)}</strong>
                <span>{t(`templates.${template.id}.summary`)}</span>
                <small>{t(`templates.${template.id}.scenario`)}</small>
              </span>
              <span className="issues-template-card__action">{t('editor.useTemplate')}</span>
            </button>
          ))}
          {metadata.capabilities?.canCreateBlank ? (
            <button
              type="button"
              className="issues-template-card is-blank"
              onClick={() => void selectTemplate('blank')}
            >
              <span className="issues-template-card__icon">
                <FileText size={22} />
              </span>
              <span className="issues-template-card__body">
                <strong>{t('editor.blankTitle')}</strong>
                <span>{t('editor.blankDescription')}</span>
                <small>{t('editor.blankScenario')}</small>
              </span>
              <span className="issues-template-card__action">{t('editor.createBlank')}</span>
            </button>
          ) : null}
        </section>
      </main>
    );
  }

  return (
    <main
      className={`issues-page issues-editor-page${feedback ? ' issues-editor-page--feedback' : ''}`}
    >
      <header className="issues-page__header">
        <div>
          <h1>
            {feedback && !issue
              ? t('editor.feedbackTitle')
              : issue
                ? t('editor.editNumber', { number: issue.issueNo })
                : activeTemplate
                  ? t(`templates.${activeTemplate.id}.composeTitle`)
                  : t('navigation.create')}
          </h1>
          <p>
            {activeTemplate
              ? t('editor.templateHelp', { name: t(`templates.${activeTemplate.id}.name`) })
              : t('editor.bodyHelp')}
          </p>
        </div>
        <Space>
          <Button disabled={saving} onClick={() => void discard()}>
            {t('common.discard')}
          </Button>
          <Button type="primary" loading={saving} disabled={!canSave} onClick={() => void save()}>
            {t('common.save')}
            {saveRegistry ? <span className="issues-save-hint">Ctrl/⌘ S</span> : null}
          </Button>
        </Space>
      </header>
      <div className="issues-editor-grid">
        <section className="issues-editor-main">
          <Input
            size="large"
            value={draft.taskTitle}
            maxLength={200}
            showCount
            placeholder={t('editor.titlePlaceholder')}
            disabled={readOnlyFeedback}
            onChange={(event) =>
              setDraft((current) => ({ ...current, taskTitle: event.target.value }))
            }
          />
          {missingTemplateFields.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={t('editor.missingSections', {
                fields: missingTemplateFields
                  .map((field) => t(`templates.${activeTemplate?.id}.fields.${field.id}`))
                  .join(t('fields.separator')),
              })}
            />
          ) : linkedResource ? (
            <Alert
              type="info"
              showIcon
              message={t('editor.linkedResource', { name: resourceName })}
            />
          ) : null}
          <div className="issues-editor-vditor">
            <VditorContent
              theme={theme}
              readOnly={readOnlyFeedback}
              value={materializeIssueMarkdown(draft.taskContent, context)}
              className="issues-editor-vditor__content"
              height="100%"
              minHeight={360}
              onChange={(value) =>
                setDraft((current) => ({
                  ...current,
                  taskContent: canonicalizeIssueMarkdown(value),
                }))
              }
              options={{
                hint: {
                  delay: 150,
                  extend: [{ key: '@', hint: resourceHint }],
                },
              }}
              upload={{
                folderPath: feedback ? 'attachments/feedback' : 'static/issues',
                accept: 'image/png,image/jpeg,image/webp,image/gif',
                allowedMimeTypes: IMAGE_TYPES,
                maxFileSize: 10 * 1024 * 1024,
                backend: context.backend,
                ...(!feedback
                  ? {
                      commandExecutor: (commandId: string, payload?: unknown) =>
                        commandAccess.execute(commandId, payload),
                    }
                  : {}),
                resolveUrl: getVditorPreviewUrl,
                ...upload,
                ...(feedback ? { commandExecutor: undefined } : {}),
              }}
            />
          </div>
        </section>
        <aside className="issues-editor-aside">
          {!issue && !feedback ? (
            <Button onClick={() => void returnToTemplateChooser()}>
              {t('editor.changeTemplate')}
            </Button>
          ) : null}
          <label>{t('common.type')}</label>
          <Select
            value={draft.taskClass}
            disabled={feedback || Boolean(activeTemplate)}
            onChange={(taskClass) => setDraft((current) => ({ ...current, taskClass }))}
            options={Object.entries(getTypeText()).map(([value, label]) => ({ value, label }))}
          />
          <label>{t('common.priority')}</label>
          <Select
            value={draft.taskPriority}
            disabled={readOnlyFeedback}
            onChange={(taskPriority) => setDraft((current) => ({ ...current, taskPriority }))}
            options={Object.entries(getPriorityText()).map(([value, label]) => ({ value, label }))}
          />
          <label>{t('common.assignee')}</label>
          <Select
            allowClear
            showSearch
            aria-label={t('common.assignee')}
            disabled={feedback || !metadata.capabilities?.canAssign}
            value={draft.taskOfficer ?? null}
            placeholder={t('common.unassigned')}
            optionFilterProp="label"
            onChange={(taskOfficer) =>
              setDraft((current) => ({ ...current, taskOfficer: taskOfficer || undefined }))
            }
            options={metadata.members.map((member) => ({
              value: member.userCode,
              label: member.userName ?? member.userCode,
            }))}
            labelRender={({ value, label }) =>
              value === issue?.taskOfficer ? (issue.taskOfficerName ?? label ?? value) : label
            }
          />
          <label>{t('common.labels')}</label>
          <Select
            mode="tags"
            disabled={feedback || !metadata.capabilities?.canManageLabels}
            value={draft.labels}
            tokenSeparators={[',']}
            onChange={(labels) =>
              setDraft((current) => ({
                ...current,
                labels: [
                  ...(activeTemplate ? [activeTemplate.systemLabel] : []),
                  ...new Set(
                    labels
                      .map((label) => label.trim())
                      .filter(
                        (label) =>
                          Boolean(label) &&
                          (!activeTemplate ||
                            label.toLowerCase() !== activeTemplate.systemLabel.toLowerCase()),
                      ),
                  ),
                ],
              }))
            }
            options={metadata.labelSuggestions.map((label) => ({ value: label, label }))}
          />
          <label>{t('common.deadline')}</label>
          <DatePicker
            showTime
            disabled={readOnlyFeedback}
            value={deadlineValue}
            placeholder={t('editor.deadlinePlaceholder')}
            onChange={(value) =>
              setDraft((current) => ({
                ...current,
                deadlineTime: value ? value.toISOString() : undefined,
              }))
            }
          />
          <div className="issues-editor-note">
            <CalendarClock size={15} />
            <span>{t('editor.draftHelp')}</span>
          </div>
        </aside>
      </div>
    </main>
  );
}
