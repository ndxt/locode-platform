import type { PluginContext } from '@shenbi/editor-plugin-api';
import type React from 'react';
import type { ChatTarget } from '@shenbi/im';

export interface CreateImPluginContext {
  commands: {
    executeAppCommand: (commandId: string, payload?: unknown) => Promise<unknown>;
  };
}

export interface MembersModalProps {
  open: boolean;
  onClose: () => void;
  pluginContext: PluginContext;
  applicationId?: string | undefined;
  projectName?: string | undefined;
  focusTarget?: ChatTarget | undefined;
}

export interface MemberUserOption {
  label: string;
  value: string;
}

export type GroupKindCode = 'W' | 'U' | 'G';

export interface CreateGroupFormValues {
  groupName?: string | undefined;
  groupNotice?: string | undefined;
  userCodes?: string[] | undefined;
}

export interface FloatingDialogProps {
  open: boolean;
  title: React.ReactNode;
  width: number;
  height: number;
  zIndex?: number;
  className?: string | undefined;
  children: React.ReactNode;
  onClose: () => void;
}
