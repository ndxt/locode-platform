import type { EditorPluginManifest } from '@shenbi/editor-plugin-api';
import type { ComponentType } from 'react';
import type {
  AdminDictionaryViewProps,
  AdminHostInvokeParseResult,
  AdminPermissionExpressionViewProps,
  AdminValidationRuleViewProps,
  AdminSystemLogViewProps,
  AdminHostRuntimeContext,
  AdminPageModule,
  AdminViewId,
  CreateAdminPluginOptions,
} from './types';

export type * from './types';
export { adminText } from './i18n';

export declare const adminPlugin: EditorPluginManifest;

export declare function createAdminPlugin(options?: CreateAdminPluginOptions): EditorPluginManifest;

export declare function getAdminPageModule(viewId: unknown): AdminPageModule | undefined;

export declare function parseAdminHostInvokeRequest(payload: unknown): AdminHostInvokeParseResult;

export declare const AdminDictionaryView: ComponentType<AdminDictionaryViewProps>;
export declare const AdminValidationRuleView: ComponentType<AdminValidationRuleViewProps>;
export declare const AdminSystemLogView: ComponentType<AdminSystemLogViewProps>;
export declare const AdminPermissionExpressionView: ComponentType<AdminPermissionExpressionViewProps>;

export declare function canAccessAdminView(
  pageModule: AdminPageModule,
  runtimeContext?: AdminHostRuntimeContext | undefined,
): boolean;

export declare function getAdminViewPermissionDenialReason(
  pageModule: AdminPageModule,
  runtimeContext?: AdminHostRuntimeContext | undefined,
): string | undefined;

export declare function isPlatformModelSettings(runtimeContext?: AdminHostRuntimeContext): boolean;

export declare const ADMIN_VIEW_IDS: readonly AdminViewId[];

export {
  ApplicationResourcesSection,
  normalizeApplicationResource,
} from './components/ApplicationResourcesSection';
export {
  ModelSettingsForm,
  type ModelSettingsAction,
  type ModelSettingsAdapter,
  type ModelSettingsProvider,
} from './components/AdminTenantModelSettingsView';
