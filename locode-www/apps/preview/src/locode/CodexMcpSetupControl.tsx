import { previewText, usePreviewLocale } from '../frontend-i18n';
import { createContext, useContext } from 'react';
import { CodexMcpSetupButton, type CodexMcpStatus } from '@shenbi/editor-ui';

export interface CodexMcpSetupControlState {
  enabled: boolean;
  status?: CodexMcpStatus | undefined;
  connected: boolean;
  onOpen(): void;
}

export const CodexMcpSetupControlContext = createContext<CodexMcpSetupControlState | undefined>(
  undefined,
);

function CodexMcpSetupControl() {
  usePreviewLocale();
  const control = useContext(CodexMcpSetupControlContext);
  if (!control?.enabled) return null;

  return (
    <CodexMcpSetupButton
      onClick={control.onOpen}
      status={control.status}
      connected={control.connected}
      className="icon-button subtle-button"
    />
  );
}

// Context updates the connection indicator without rebuilding the Agent plugin or its session.
export const CODEX_MCP_SETUP_ACTION = <CodexMcpSetupControl />;
