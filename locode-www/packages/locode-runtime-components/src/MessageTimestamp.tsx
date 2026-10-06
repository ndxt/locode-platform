import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { theme } from 'antd';

export function MessageTimestamp({ createdAt }: { createdAt?: number | undefined }) {
  const locale = useCurrentLocale();
  const { token } = theme.useToken();
  if (!createdAt || !Number.isFinite(createdAt) || createdAt < 946684800000) return null;
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) return null;
  const today = new Date();
  const time = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const label =
    date.toDateString() === today.toDateString()
      ? time
      : `${date.toLocaleDateString(locale)} ${time}`;
  return (
    <time
      dateTime={date.toISOString()}
      title={date.toLocaleString(locale)}
      style={{
        color: token.colorTextDescription,
        fontSize: 11,
        fontWeight: 400,
        lineHeight: '16px',
      }}
    >
      {label}
    </time>
  );
}
