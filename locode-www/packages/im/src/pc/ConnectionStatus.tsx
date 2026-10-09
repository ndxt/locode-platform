import { useCurrentLocale } from '@shenbi/i18n';
import { Tooltip } from 'antd';
import { RadioTower } from 'lucide-react';
import { useConnection } from '../core/connection-provider';
import { imText } from '../i18n';

export interface ConnectionStatusProps {
  icon?: boolean;
  className?: string;
}

/** Show a disabled deployment separately from an enabled connection waiting to reconnect. */
export function ConnectionStatus({ icon = false, className }: ConnectionStatusProps) {
  useCurrentLocale();
  const { enabled, connected } = useConnection();
  const online = enabled && connected;
  const label = !enabled
    ? imText('connectionDisabled')
    : online
      ? imText('connected')
      : imText('reconnecting');
  const classes = [
    className,
    icon ? 'chat-panel__status' : undefined,
    icon && online ? 'chat-panel__status--online' : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  const status = (
    <span role="status" aria-label={label} className={classes || undefined}>
      {icon ? <RadioTower size={14} aria-hidden /> : label}
    </span>
  );

  return icon ? <Tooltip title={label}>{status}</Tooltip> : status;
}
