import type { ReactNode } from 'react';
import { Collapse } from 'antd';

/** Optional import evidence stays closed until requested; decisions remain outside this panel. */
export function VersionImportDetails({ title, children }: { title: string; children: ReactNode }) {
  return <Collapse size="small" items={[{ key: 'details', label: title, children }]} />;
}
