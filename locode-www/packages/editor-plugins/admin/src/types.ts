import type { LucideIcon } from 'lucide-react';

export type AdminAuthorizationScope = 'admin' | 'application';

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
  authorizationScope: AdminAuthorizationScope;
  icon: LucideIcon;
}

export interface AdminNavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  items: AdminNavigationItem[];
}

export type AdminHostAction = 'list' | 'refresh' | 'create' | 'update' | 'delete' | 'export';

export type AdminBusinessDomain = 'system' | 'application' | 'tenant' | 'resource';

export type AdminPageQueryFieldType = 'text' | 'select';

export type AdminPageQueryValues = Record<string, string>;

export interface AdminPageQueryOption {
  label: string;
  value: string;
}

export interface AdminPageQueryField {
  key: string;
  label: string;
  type: AdminPageQueryFieldType;
  placeholder?: string | undefined;
  options?: AdminPageQueryOption[] | undefined;
}

export interface AdminPageCapability {
  action: AdminHostAction;
  label: string;
  description: string;
}

export type AdminPageActionVariant = 'primary' | 'secondary' | 'danger';

export interface AdminPageActionContribution {
  action: AdminHostAction;
  label: string;
  variant?: AdminPageActionVariant | undefined;
}

export interface AdminPageListColumn {
  key: string;
  label: string;
  width?: number | undefined;
}

export interface AdminPageTableLayout {
  primaryKey: string;
  queryFields: AdminPageQueryField[];
  columns: AdminPageListColumn[];
  toolbarActions: AdminPageActionContribution[];
  rowActions: AdminPageActionContribution[];
}

export interface AdminPageModule {
  viewId: AdminViewId;
  businessDomain: AdminBusinessDomain;
  label: string;
  description: string;
  authorizationScope: AdminAuthorizationScope;
  hostNamespace: string;
  capabilities: AdminPageCapability[];
  layout: AdminPageTableLayout;
  boundaryNotes: string[];
}

export interface AdminHostInvokeRequest {
  viewId: AdminViewId;
  action: AdminHostAction;
  authorizationScope: AdminAuthorizationScope;
  params?: Record<string, unknown> | undefined;
}

export interface AdminHostInvokeResult {
  ok: boolean;
  reason?: string | undefined;
  data?: unknown;
}

export interface AdminPageListData {
  viewId: AdminViewId;
  title: string;
  description: string;
  authorizationScope: AdminAuthorizationScope;
  hostNamespace: string;
  columns: AdminPageListColumn[];
  rows: Record<string, unknown>[];
  total: number;
  mock: boolean;
  appliedQuery?: AdminPageQueryValues | undefined;
}
