import { useCallback, useRef } from 'react';
import {
  useCanvasEditingCommands,
  type UseCanvasEditingCommandsOptions,
} from '@shenbi/editor-ui';
import type { PreviewCanvasState } from '../preview-types';

type UsePreviewCanvasStateOptions = Omit<UseCanvasEditingCommandsOptions, 'shellCommands' | 'notifyCommandLocked' | 'onError'> & {
  fileEditor: {
    commands: {
      execute: (commandId: string, payload?: unknown) => Promise<unknown>;
    };
  };
  messageApi: {
    error: (message: string) => unknown;
  };
  notifyGenerationLock: () => boolean;
};

// Stable error handler — same identity across all renders.
export function usePreviewCanvasState({
  fileEditor,
  messageApi,
  notifyGenerationLock,
  ...options
}: UsePreviewCanvasStateOptions): PreviewCanvasState {
  // Keep stable ref for notifyGenerationLock so downstream useCallbacks
  // don't cascade when the wrapper function identity changes.
  const lockRef = useRef(notifyGenerationLock);
  lockRef.current = notifyGenerationLock;
  const messageApiRef = useRef(messageApi);
  messageApiRef.current = messageApi;

  const stableNotifyLock = useCallback(() => lockRef.current(), []);
  const stableOnError = useCallback((message: string) => {
    messageApiRef.current.error(message);
  }, []);

  return useCanvasEditingCommands({
    ...options,
    shellCommands: fileEditor.commands,
    notifyCommandLocked: stableNotifyLock,
    onError: stableOnError,
  });
}
