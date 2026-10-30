import type { ReactNode } from 'react';
import { Collapse } from 'antd';

/** Optional import evidence stays closed until requested; decisions remain outside this panel. */
export function VersionImportDetails({
  title,
  children,
  onExpand,
}: {
  title: ReactNode;
  children: ReactNode;
  onExpand?: (() => void) | undefined;
}) {
  return (
    <Collapse
      size="small"
      onChange={(keys) => {
        if (keys.includes('details')) onExpand?.();
      }}
      items={[{ key: 'details', label: title, children }]}
    />
  );
}
