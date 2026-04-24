import { useMemo, useRef } from 'react';
import * as antd from 'antd';
import {
  useWorkspaceHost,
  type UseWorkspaceHostOptions,
  type WorkspaceHostDialogs,
} from '@shenbi/editor-ui';
import type { PreviewWorkspaceState } from '../preview-types';
import { createEmptyShellSchema } from '../editor/previewSchemaUtils';
import { createPreviewJsonImportHandlers } from '../json-transfer';

// Module-level stable notifications — same identity forever.
const STABLE_NOTIFICATIONS = {
  warning: (message: string) => antd.message.warning(message),
  error: (message: string) => antd.message.error(message),
  success: (message: string) => antd.message.success(message),
};

type UsePreviewWorkspaceStateOptions = Omit<
  UseWorkspaceHostOptions,
  'createEmptySchema' | 'messages' | 'dialogs' | 'notifications'
> & {
  previewT: (...args: any[]) => string;
  filesT: (...args: any[]) => string;
  dialogs?: WorkspaceHostDialogs;
};

export function usePreviewWorkspaceState({
  previewT,
  filesT,
  dialogs,
  ...options
}: UsePreviewWorkspaceStateOptions): PreviewWorkspaceState {
  // Stabilize the dialogs object so handleCloseTab doesn't cascade.
  const dialogsRef = useRef(dialogs);
  dialogsRef.current = dialogs;

  const stableDialogs = useMemo<WorkspaceHostDialogs | undefined>(() => {
    if (!dialogs) return undefined;
    return {
      confirmClose: (message: string) => dialogsRef.current?.confirmClose?.(message) ?? Promise.resolve(true),
      promptFileName: (defaultName: string) => dialogsRef.current?.promptFileName?.(defaultName) ?? Promise.resolve(null),
    };
  // Only create once (identity stable).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!dialogs]);

  // Stabilize messages — strings are value-compared, but the object ref must be stable.
  const messages = useMemo(() => ({
    promptEnterFileName: previewT('prompt.enterFileName'),
    promptConfirmClose: previewT('prompt.confirmClose'),
    toolbarUntitled: previewT('toolbar.untitled'),
    importInvalidJSON: previewT('import.invalidJSON'),
    importMissingBody: previewT('import.missingBody'),
    importSuccess: previewT('import.success'),
    importReadError: previewT('import.readError'),
    generationLockReasonFallback: 'AI 正在生成此页面，当前页为只读预览。',
    statusNoActiveFile: filesT('status.noActiveFile'),
    statusUnsavedShort: filesT('status.unsavedShort'),
    statusSavingShort: filesT('status.savingShort'),
    statusAutoSaved: filesT('status.autoSaved'),
    statusSavedShort: filesT('status.savedShort'),
  }), [previewT, filesT]);
  const jsonImportHandlers = useMemo(
    () => createPreviewJsonImportHandlers(previewT),
    [previewT],
  );

  return useWorkspaceHost({
    ...options,
    createEmptySchema: createEmptyShellSchema,
    messages,
    jsonImportHandlers,
    ...(stableDialogs ? { dialogs: stableDialogs } : {}),
    notifications: STABLE_NOTIFICATIONS,
  });
}
