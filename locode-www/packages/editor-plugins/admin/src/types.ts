import type { LucideIcon } from 'lucide-react';

export type AdminViewId =
  | 'admin.system.unit'
  | 'admin.system.user'
  | 'admin.system.log'
  | 'admin.system.calendar'
  | 'admin.application.authorization'
  | 'admin.application.apk'
  | 'admin.tenant.current'
  | 'admin.resource.database'
  | 'admin.resource.dictionary'
  | 'admin.resource.validationRule'
  | 'admin.resource.permissionExpression';

export interface AdminNavigationItem {
  id: AdminViewId;
  label: string;
  description: string;
  icon: LucideIcon;
}

export interface AdminNavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  items: AdminNavigationItem[];
}
