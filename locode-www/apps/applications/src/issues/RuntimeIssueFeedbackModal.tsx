import { useEffect, useMemo, useState } from 'react';
import { Modal, message, theme } from 'antd';
import {
  IssueFeedbackEditor,
  IssueSaveRegistry,
  type IssueFeedbackEditorProps,
} from '@shenbi/editor-plugin-issues/feedback';
import { useCurrentLocale } from '@shenbi/i18n';
import { applicationsText } from '../i18n';
import type { ApplicationMenuModule } from '../runtime/application_pages/application-menu';
import { buildFilePreviewUrl, uploadLocodeFile } from '../runtime/file-upload-api';
import {
  createRuntimeFeedbackContext,
  type RuntimeFeedbackScope,
} from './runtime-feedback-context';
import './runtime-feedback.css';

interface RuntimeIssueFeedbackModalProps extends RuntimeFeedbackScope {
  currentPageId?: string | undefined;
  modules: ApplicationMenuModule[];
  editorTheme: NonNullable<IssueFeedbackEditorProps['theme']>;
  onClose: () => void;
}

interface FeedbackAttachmentFolder {
  applicationId: string;
  topUnit: string;
  libraryId: string;
  folderPath: string;
}

export default function RuntimeIssueFeedbackModal({
  applicationId,
  topUnit,
  userCode,
  currentPageId,
  modules,
  editorTheme,
  onClose,
}: RuntimeIssueFeedbackModalProps) {
  useCurrentLocale();
  const { token } = theme.useToken();
  const [saving, setSaving] = useState(false);
  const [feedbackMessage, messageHolder] = message.useMessage();
  const [feedbackModal, modalHolder] = Modal.useModal();
  const saveRegistry = useMemo(() => new IssueSaveRegistry(), []);
  const resources = useMemo(() => {
    const pages = new Map(
      modules
        .filter((moduleInfo) => moduleInfo.pageCode)
        .map((moduleInfo) => [
          moduleInfo.pageCode!,
          { id: moduleInfo.pageCode!, name: moduleInfo.moduleName },
        ]),
    );
    if (currentPageId && !pages.has(currentPageId)) {
      pages.set(currentPageId, { id: currentPageId, name: currentPageId });
    }
    return [...pages.values()];
  }, [currentPageId, modules]);
  const context = useMemo(
    () =>
      createRuntimeFeedbackContext(
        { applicationId, topUnit, userCode },
        {
          resources,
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
        },
      ),
    [applicationId, topUnit, userCode, resources, feedbackMessage, feedbackModal],
  );
  const upload = useMemo<NonNullable<IssueFeedbackEditorProps['upload']>>(
    () => ({
      applicationId,
      topUnit,
      uploadHandler: async (files) => {
        const destination = await context.backend!.request<FeedbackAttachmentFolder>(
          '/pm/issues/attachment-folder',
          { method: 'POST', query: { applicationId, topUnit } },
        );
        if (
          destination.applicationId !== applicationId ||
          destination.topUnit !== topUnit ||
          !destination.libraryId ||
          !destination.folderPath
        ) {
          throw new Error(applicationsText('feedbackAttachmentScopeChanged'));
        }
        return {
          files: await Promise.all(
            files.map(async (file) => {
              const result = await uploadLocodeFile(file, {
                applicationId: destination.applicationId,
                topUnit: destination.topUnit,
                libraryId: destination.libraryId,
                folderPath: destination.folderPath,
                uploadMode: 'whole',
              });
              return { ...result, previewUrl: buildFilePreviewUrl(result.fileId!) };
            }),
          ),
        };
      },
    }),
    [applicationId, topUnit, context],
  );

  useEffect(() => {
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
  }, [saveRegistry]);

  const currentResource = resources.find((resource) => resource.id === currentPageId);
  return (
    <Modal
      open
      title={applicationsText('issueFeedback')}
      footer={null}
      width="min(1120px, calc(100vw - 32px))"
      className="runtime-issue-feedback-modal"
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
          '--ide-bg': token.colorBgContainer,
          '--ide-border': token.colorBorder,
        } as React.CSSProperties,
      }}
    >
      {messageHolder}
      {modalHolder}
      <IssueFeedbackEditor
        context={context}
        draftId="runtime-feedback"
        saveRegistry={saveRegistry}
        upload={upload}
        theme={editorTheme}
        onSavingChange={setSaving}
        {...(currentResource
          ? { relatedResource: { type: 'page' as const, ...currentResource } }
          : {})}
        onCancel={onClose}
        onCreated={onClose}
      />
    </Modal>
  );
}
