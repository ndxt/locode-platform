import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { ChatTarget } from '@shenbi/im';
export type * from '@shenbi/im';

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
