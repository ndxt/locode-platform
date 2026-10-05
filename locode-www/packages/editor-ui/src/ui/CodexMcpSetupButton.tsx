import React from 'react';
import { PlugZap } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { TooltipButton } from './FloatingTooltip';

export interface CodexMcpStatus {
  connected: boolean;
  active: boolean;
  lastSeenAt?: string | undefined;
  lastActivityAt?: string | undefined;
  lastToolName?: string | undefined;
}

export interface CodexMcpSetupButtonProps {
  onClick: () => void;
  status?: CodexMcpStatus | undefined;
  connected?: boolean | undefined;
  className?: string | undefined;
}

export function CodexMcpSetupButton({
  onClick,
  status,
  connected = false,
  className = 'p-1.5 rounded transition-colors text-text-secondary hover:text-text-primary hover:bg-bg-panel',
}: CodexMcpSetupButtonProps) {
  const { t } = useTranslation('editorUi');
  const effectiveStatus: CodexMcpStatus = status ?? { connected, active: false };
  const isConnected = effectiveStatus.connected || connected;
  const lastToolName = effectiveStatus.lastToolName?.trim();
  const isActive = isConnected && effectiveStatus.active && Boolean(lastToolName);
  const label = isActive
    ? t('titleBar.codexMcpActive', { toolName: lastToolName })
    : isConnected
      ? t('titleBar.codexMcpConnected')
      : t('titleBar.codexMcpSetup');
  const style: React.CSSProperties | undefined = isConnected
    ? {
        color: '#15803d',
        background: 'rgba(34, 197, 94, 0.12)',
        outline: '1px solid rgba(34, 197, 94, 0.45)',
      }
    : undefined;

  return (
    <TooltipButton
      label={label}
      onClick={onClick}
      className={`relative ${className}`}
      style={style}
    >
      <PlugZap size={16} />
      {isConnected ? (
        <span
          aria-hidden="true"
          className={`locode-mcp-led ${isActive ? 'locode-mcp-led--active' : ''}`}
        />
      ) : null}
    </TooltipButton>
  );
}
