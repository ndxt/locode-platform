import { useCallback, useRef } from 'react';
import * as antd from 'antd';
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
  notifyGenerationLock: () => boolean;
};

// Stable error handler — same identity across all renders.
const stableOnError = (message: string) => {
  antd.message.error(message);
};

export function usePreviewCanvasState({
  fileEditor,
  notifyGenerationLock,
  ...options
}: UsePreviewCanvasStateOptions): PreviewCanvasState {
  // Keep stable ref for notifyGenerationLock so downstream useCallbacks
  // don't cascade when the wrapper function identity changes.
  const lockRef = useRef(notifyGenerationLock);
  lockRef.current = notifyGenerationLock;

  const stableNotifyLock = useCallback(() => lockRef.current(), []);

  return useCanvasEditingCommands({
    ...options,
    shellCommands: fileEditor.commands,
    notifyCommandLocked: stableNotifyLock,
    onError: stableOnError,
  });
}
