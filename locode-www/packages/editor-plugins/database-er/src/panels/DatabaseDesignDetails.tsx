import type { ReactNode } from 'react';
import './database-design-details.css';

interface DatabaseDesignDetailsProps {
  actions?: ReactNode;
  children: ReactNode;
  tabs: { id: string; label: ReactNode }[];
  activeTab: string;
  onTabChange?: (id: string) => void;
  tabsLabel: string;
}

/** Presentation inside the shared console; the ER renderer owns editing and selection. */
export function DatabaseDesignDetails({
  actions,
  children,
  tabs,
  activeTab,
  onTabChange,
  tabsLabel,
}: DatabaseDesignDetailsProps) {
  return (
    <section className="er-design-details" aria-label={tabsLabel}>
      <div className="er-design-details__toolbar">
        <div className="er-design-details__tabs" role="tablist" aria-label={tabsLabel}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => onTabChange?.(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {actions ? <div className="er-design-details__actions">{actions}</div> : null}
      </div>
      <div className="er-design-details__body er-table-drawer__body" role="tabpanel">
        {children}
      </div>
    </section>
  );
}
