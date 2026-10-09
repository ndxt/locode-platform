import { useEffect, useMemo, useState } from 'react';
import { Button, Modal, message, theme as antdTheme } from 'antd';
import { ArrowLeft } from 'lucide-react';
import { useCurrentLocale, useTranslation } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { LocodeVditorUploadOptions, VditorTheme } from '@shenbi/vditor-tools';
import type { IssueRelatedResource } from '../IssueEditor';
import { IssueSaveRegistry } from '../save-registry';
import { IssueFeedbackEditor } from './IssueFeedbackEditor';
import { IssueFeedbackList } from './IssueFeedbackList';
import { IssueFeedbackDetail } from './IssueFeedbackDetail';
import { IssueFeedbackEdit } from './IssueFeedbackEdit';
import '../styles.css';
import './feedback.css';

export interface IssueFeedbackDialogProps {
  context: PluginContext;
  userCode: string;
  theme: VditorTheme;
  upload?: LocodeVditorUploadOptions;
  relatedResource?: IssueRelatedResource;
  onClose: () => void;
}

type FeedbackView = 'list' | 'create' | { mode: 'view' | 'edit'; taskId: string };

export function IssueFeedbackDialog(props: IssueFeedbackDialogProps) {
  const scopeKey = JSON.stringify([
    props.context.backend?.topUnit,
    props.context.backend?.applicationId,
    props.userCode,
  ]);
  return <IssueFeedbackDialogView key={scopeKey} {...props} />;
}

function IssueFeedbackDialogView({
  context: hostContext,
  userCode,
  theme,
  upload,
  relatedResource,
  onClose,
}: IssueFeedbackDialogProps) {
  const { t } = useTranslation('pluginIssues');
  const locale = useCurrentLocale();
  const { token } = antdTheme.useToken();
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<FeedbackView>('list');
  const [includeClosed, setIncludeClosed] = useState(false);
  const [feedbackMessage, messageHolder] = message.useMessage();
  const [feedbackModal, modalHolder] = Modal.useModal();
  const saveRegistry = useMemo(() => new IssueSaveRegistry(), []);
  const context = useMemo<PluginContext>(
    () => ({
      ...hostContext,
      notifications: {
        success: (text) => void feedbackMessage.success(text),
        info: (text) => void feedbackMessage.info(text),
        warning: (text) => void feedbackMessage.warning(text),
        error: (text) => void feedbackMessage.error(text),
      },
      dialogs: {
        confirm: (content) =>
          new Promise<boolean>((resolve) => {
            feedbackModal.confirm({
              content,
              onOk: () => resolve(true),
              onCancel: () => resolve(false),
            });
          }),
      },
    }),
    [hostContext, feedbackMessage, feedbackModal],
  );
  const composing = view === 'create' || (typeof view === 'object' && view.mode === 'edit');
  useEffect(() => {
    if (!composing) return;
    const save = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 's'
      ) {
        event.preventDefault();
        void saveRegistry.saveActive();
      }
    };
    window.addEventListener('keydown', save, true);
    return () => window.removeEventListener('keydown', save, true);
  }, [saveRegistry, composing]);
  const returnToList = () => setView('list');
  const openDetail = (taskId: string) => setView({ taskId, mode: 'view' });
  const openEdit = (taskId: string) => setView({ taskId, mode: 'edit' });
  const uploadProps = upload ? { upload } : {};
  const resourceProps = relatedResource ? { relatedResource } : {};
  return (
    <Modal
      open
      title={t('editor.feedbackTitle')}
      footer={null}
      width="min(1120px, calc(100vw - 32px))"
      className="issue-feedback-modal"
      closable={{ disabled: saving }}
      mask={{ closable: !saving }}
      keyboard={!saving}
      onCancel={() => {
        if (!saving) onClose();
      }}
      styles={{
        body: {
          height: 'min(720px, calc(100vh - 160px))',
          '--ide-text': token.colorText,
          '--ide-text-muted': token.colorTextSecondary,
          '--ide-bg': token.colorBgContainer,
          '--ide-panel': token.colorBgContainer,
          '--ide-canvas': token.colorBgLayout,
          '--ide-border': token.colorBorder,
        } as React.CSSProperties,
      }}
    >
      {messageHolder}
      {modalHolder}
      <div className="issue-feedback-content">
        {view !== 'list' ? (
          <div className="issue-feedback-back">
            <Button icon={<ArrowLeft size={14} />} disabled={saving} onClick={returnToList}>
              {t('feedback.back')}
            </Button>
          </div>
        ) : null}
        {view === 'list' ? (
          <IssueFeedbackList
            context={context}
            userCode={userCode}
            locale={locale}
            includeClosed={includeClosed}
            onIncludeClosedChange={setIncludeClosed}
            onCreate={() => setView('create')}
            onView={openDetail}
            onEdit={openEdit}
            onBusyChange={setSaving}
          />
        ) : view === 'create' ? (
          <IssueFeedbackEditor
            context={context}
            draftId="runtime-feedback"
            saveRegistry={saveRegistry}
            {...uploadProps}
            theme={theme}
            onSavingChange={setSaving}
            {...resourceProps}
            onCancel={returnToList}
            onCreated={returnToList}
          />
        ) : view.mode === 'edit' ? (
          <IssueFeedbackEdit
            key={view.taskId}
            context={context}
            taskId={view.taskId}
            userCode={userCode}
            onView={openDetail}
            onSaved={returnToList}
            onCancel={returnToList}
            saveRegistry={saveRegistry}
            draftId="runtime-feedback"
            {...uploadProps}
            theme={theme}
            onSavingChange={setSaving}
          />
        ) : (
          <IssueFeedbackDetail
            key={view.taskId}
            context={context}
            taskId={view.taskId}
            userCode={userCode}
            locale={locale}
            theme={theme}
            {...uploadProps}
            onBusyChange={setSaving}
          />
        )}
      </div>
    </Modal>
  );
}
