import { useMemo } from 'react';
import { message } from 'antd';
import {
  IssueFeedbackDialog,
  prepareFeedbackAttachmentFolder,
  type IssueFeedbackEditorProps,
  type IssueRelatedResource,
} from '@shenbi/editor-plugin-issues/feedback';
import type { ApplicationMenuModule } from '../runtime/application_pages/application-menu';
import { buildFilePreviewUrl, uploadLocodeFile } from '../runtime/file-upload-api';
import {
  createRuntimeFeedbackContext,
  type RuntimeFeedbackScope,
} from './runtime-feedback-context';

interface RuntimeIssueFeedbackModalProps extends RuntimeFeedbackScope {
  currentPageId?: string | undefined;
  modules: ApplicationMenuModule[];
  editorTheme: NonNullable<IssueFeedbackEditorProps['theme']>;
  onClose: () => void;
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
  const resources = useMemo(() => {
    const pages = new Map(
      modules
        .filter((moduleInfo) => moduleInfo.pageCode)
        .map((moduleInfo) => [
          moduleInfo.pageCode!,
          { id: moduleInfo.pageCode!, name: moduleInfo.moduleName },
        ]),
    );
    if (currentPageId && !pages.has(currentPageId))
      pages.set(currentPageId, { id: currentPageId, name: currentPageId });
    return [...pages.values()];
  }, [currentPageId, modules]);
  const context = useMemo(
    () =>
      createRuntimeFeedbackContext(
        { applicationId, topUnit, userCode },
        {
          resources,
          notifications: { warning: (text) => void message.warning(text) },
        },
      ),
    [applicationId, topUnit, userCode, resources],
  );
  const upload = useMemo<NonNullable<IssueFeedbackEditorProps['upload']>>(
    () => ({
      applicationId,
      topUnit,
      uploadHandler: async (files) => {
        const destination = await prepareFeedbackAttachmentFolder(context);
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
  const currentResource = resources.find((resource) => resource.id === currentPageId);
  const relatedResource: IssueRelatedResource | undefined = currentResource
    ? { type: 'page', ...currentResource }
    : undefined;
  const resourceProps = relatedResource ? { relatedResource } : {};
  return (
    <IssueFeedbackDialog
      context={context}
      userCode={userCode}
      theme={editorTheme}
      upload={upload}
      {...resourceProps}
      onClose={onClose}
    />
  );
}
