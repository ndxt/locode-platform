import { previewText } from '../frontend-i18n';
import { useMemo, useRef } from 'react';
import {
  useWorkspaceHost,
  type UseWorkspaceHostOptions,
  type WorkspaceHostDialogs,
} from '@shenbi/editor-ui';
import type { PreviewWorkspaceState } from '../preview-types';
import { createEmptyShellSchema } from '../editor/previewSchemaUtils';

// Module-level stable notifications — same identity forever.
type PreviewMessageApi = {
  warning: (message: string) => unknown;
  error: (message: string) => unknown;
  success: (message: string) => unknown;
};

type PreviewTranslator = (key: string) => string;

type UsePreviewWorkspaceStateOptions = Omit<
  UseWorkspaceHostOptions,
  'createEmptySchema' | 'messages' | 'dialogs' | 'notifications'
> & {
  previewT: PreviewTranslator;
  filesT: PreviewTranslator;
  dialogs?: WorkspaceHostDialogs;
  messageApi: PreviewMessageApi;
};

export function usePreviewWorkspaceState({
  previewT,
  filesT,
  dialogs,
  messageApi,
  ...options
}: UsePreviewWorkspaceStateOptions): PreviewWorkspaceState {
  // Stabilize the dialogs object so handleCloseTab doesn't cascade.
  const dialogsRef = useRef(dialogs);
  dialogsRef.current = dialogs;

  const stableDialogs = useMemo<WorkspaceHostDialogs | undefined>(() => {
    if (!dialogs) return undefined;
    return {
      confirmClose: (message: string) =>
        dialogsRef.current?.confirmClose?.(message) ?? Promise.resolve(true),
      promptFileName: (defaultName: string) =>
        dialogsRef.current?.promptFileName?.(defaultName) ?? Promise.resolve(null),
    };
    // Only create once (identity stable).
  }, [!!dialogs]);

  // Stabilize messages — strings are value-compared, but the object ref must be stable.
  const messages = useMemo(
    () => ({
      promptEnterFileName: previewT('prompt.enterFileName'),
      promptConfirmClose: previewT('prompt.confirmClose'),
      toolbarUntitled: previewT('toolbar.untitled'),
      get generationLockReasonFallback() { return previewText('aIIsGeneratingThisPageTheCurrentPageIsAReadOnlyPreview'); },
      statusNoActiveFile: filesT('status.noActiveFile'),
      statusUnsavedShort: filesT('status.unsavedShort'),
      statusSavingShort: filesT('status.savingShort'),
      statusAutoSaved: filesT('status.autoSaved'),
      statusSavedShort: filesT('status.savedShort'),
    }),
    [previewT, filesT],
  );
  const messageApiRef = useRef(messageApi);
  messageApiRef.current = messageApi;
  const stableNotifications = useMemo(
    () => ({
      warning: (message: string) => messageApiRef.current.warning(message),
      error: (message: string) => messageApiRef.current.error(message),
      success: (message: string) => messageApiRef.current.success(message),
    }),
    [],
  );

  return useWorkspaceHost({
    ...options,
    createEmptySchema: createEmptyShellSchema,
    messages,
    ...(stableDialogs ? { dialogs: stableDialogs } : {}),
    notifications: stableNotifications,
  });
}
