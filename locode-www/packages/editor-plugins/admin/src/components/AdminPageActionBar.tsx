import type { AdminHostAction, AdminPageActionContribution } from '../types';

interface AdminPageActionBarProps {
  actions: AdminPageActionContribution[];
  loading: boolean;
  onAction: (action: AdminHostAction) => void;
}

export function AdminPageActionBar({ actions, loading, onAction }: AdminPageActionBarProps) {
  if (actions.length === 0) {
    return null;
  }

  return (
    <section className="admin-actionbar" aria-label="admin 页面操作">
      <span>页面操作</span>
      <div>
        {actions.map((item) => (
          <button
            key={item.action}
            type="button"
            className={item.variant ? `admin-actionbar__button--${item.variant}` : undefined}
            disabled={loading}
            onClick={() => onAction(item.action)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>
  );
}
