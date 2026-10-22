import React from 'react';
import { Search } from 'lucide-react';

export interface SidebarSearchProps extends React.InputHTMLAttributes<HTMLInputElement> {
  variant?: 'sidebar' | 'overlay' | undefined;
  addonAfter?: React.ReactNode;
}

export const SidebarSearch = React.forwardRef<HTMLInputElement, SidebarSearchProps>(
  function SidebarSearch({ variant = 'sidebar', addonAfter, className = '', ...props }, ref) {
    return (
      <div
        className={`sidebar-search shrink-0 border-b border-border-ide/50 ${variant === 'overlay' ? 'p-3' : 'p-1.5 px-2'}`}
      >
        <div className="flex items-center gap-2">
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search
              size={12}
              aria-hidden="true"
              className="absolute left-2.5 text-text-secondary opacity-70"
            />
            <input
              {...props}
              ref={ref}
              type="text"
              className={`w-full bg-text-primary/[0.03] dark:bg-text-primary/[0.05] border border-transparent rounded-[4px] pl-8 pr-2 text-xs text-text-primary focus:outline-none focus:bg-transparent focus:border-primary/50 focus:ring-1 focus:ring-primary/20 placeholder:text-text-secondary/60 transition-colors ${variant === 'overlay' ? 'h-8' : 'h-6'} ${className}`}
            />
          </div>
          {addonAfter != null ? (
            <div className="flex shrink-0 items-center">{addonAfter}</div>
          ) : null}
        </div>
      </div>
    );
  },
);
