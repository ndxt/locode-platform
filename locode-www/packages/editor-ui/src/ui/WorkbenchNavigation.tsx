import type { ComponentType } from 'react';
import './workbench-navigation.css';

export interface WorkbenchNavigationItem<Id extends string = string> {
  id: Id;
  label: string;
  description?: string;
  icon: ComponentType<{ size?: number }>;
}

export interface WorkbenchNavigationProps<Id extends string = string> {
  title: string;
  subtitle?: string;
  icon: ComponentType<{ size?: number }>;
  items: readonly WorkbenchNavigationItem<Id>[];
  activeId?: Id;
  onSelect: (id: Id) => void;
}

/** Shared navigation chrome; plugins own selection, routing and business state. */
export function WorkbenchNavigation<Id extends string>({
  title,
  subtitle,
  icon: BrandIcon,
  items,
  activeId,
  onSelect,
}: WorkbenchNavigationProps<Id>) {
  return (
    <div className="workbench-navigation">
      <div className="workbench-navigation__brand">
        <div className="workbench-navigation__brand-icon" aria-hidden="true">
          <BrandIcon size={18} />
        </div>
        <div>
          <div className="workbench-navigation__brand-title">{title}</div>
          {subtitle && <div className="workbench-navigation__brand-subtitle">{subtitle}</div>}
        </div>
      </div>
      <nav className="workbench-navigation__nav" aria-label={title}>
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`workbench-navigation__nav-item${active ? ' workbench-navigation__nav-item--active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelect(item.id)}
            >
              <span className="workbench-navigation__nav-icon" aria-hidden="true">
                <Icon size={15} />
              </span>
              <span className="workbench-navigation__nav-copy">
                <span className="workbench-navigation__nav-label">{item.label}</span>
                {item.description && (
                  <span className="workbench-navigation__nav-description">{item.description}</span>
                )}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
