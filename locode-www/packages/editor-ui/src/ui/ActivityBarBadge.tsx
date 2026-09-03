export interface ActivityBarBadgeProps {
  count: number;
  ariaLabel?: string;
  ariaHidden?: boolean;
}

function formatActivityBarBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

export function ActivityBarBadge({ count, ariaLabel, ariaHidden }: ActivityBarBadgeProps) {
  if (!Number.isFinite(count) || count <= 0) return null;

  return (
    <span className="activity-bar-badge" aria-label={ariaLabel} aria-hidden={ariaHidden}>
      {formatActivityBarBadgeCount(count)}
    </span>
  );
}
