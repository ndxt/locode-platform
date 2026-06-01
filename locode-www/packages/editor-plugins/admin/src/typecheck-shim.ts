import type { EditorPluginManifest } from '@shenbi/editor-plugin-api';
import type {
  AdminHostRuntimeContext,
  AdminPageModule,
  AdminViewId,
  CreateAdminPluginOptions,
} from './types';

export type * from './types';

export declare const adminPlugin: EditorPluginManifest;

export declare function createAdminPlugin(options?: CreateAdminPluginOptions): EditorPluginManifest;

export declare function getAdminPageModule(viewId: unknown): AdminPageModule | undefined;

export declare function canAccessAdminView(
  pageModule: AdminPageModule,
  runtimeContext?: AdminHostRuntimeContext | undefined,
): boolean;

export declare function getAdminViewPermissionDenialReason(
  pageModule: AdminPageModule,
  runtimeContext?: AdminHostRuntimeContext | undefined,
): string | undefined;

export declare const ADMIN_VIEW_IDS: readonly AdminViewId[];
