import React from 'react';
import { Blocks, Clock3, MessageSquare, Plug } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { getFileColor } from './explorer-type-registry';
import './i18n';

const methods: Record<string, { label: string; title: string; color: string }> = {
  G: { label: 'GET', title: 'GET', color: '#16a34a' },
  P: { label: 'POST', title: 'POST', color: '#2563eb' },
  U: { label: 'PUT', title: 'PUT', color: '#b7791f' },
  D: { label: 'DEL', title: 'DELETE', color: '#dc2626' },
};

/** A shared API silhouette with a subordinate trigger badge in an equal-width slot. */
export function ApiTaskTypeBadge({ taskType }: { taskType?: string | undefined }) {
  const { t } = useTranslation('pluginFiles');
  const code = taskType?.trim().toUpperCase() ?? '';
  const method = methods[code];
  const TaskIcon =
    code === 'T' ? Clock3 : code === 'S' ? Blocks : code === 'M' ? MessageSquare : null;
  const title = method?.title ?? t(`apiTaskType.${TaskIcon ? code : 'unknown'}`);
  const color = method?.color ?? (code === 'T' ? '#b7791f' : code === 'S' ? '#8b5cf6' : '#0891b2');
  return (
    <span
      role="img"
      aria-label={title}
      title={title}
      style={{
        position: 'relative',
        display: 'inline-block',
        width: 32,
        height: 18,
        flexShrink: 0,
        marginRight: 4,
      }}
    >
      <Plug
        size={16}
        aria-hidden="true"
        strokeWidth={1.8}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          color: getFileColor('api'),
        }}
      />
      {(method || TaskIcon) && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: 22,
            height: 11,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 3,
            boxShadow: '0 0 0 1px var(--bg-sidebar, #fff)',
            color: `color-mix(in srgb, ${color} 75%, var(--text-primary, #fff) 25%)`,
            background: `color-mix(in srgb, ${color} 12%, var(--bg-sidebar, #fff))`,
            fontSize: 8.5,
            fontWeight: 700,
            lineHeight: '11px',
            fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
          }}
        >
          {method ? method.label : TaskIcon ? <TaskIcon size={9} strokeWidth={2} /> : null}
        </span>
      )}
    </span>
  );
}
