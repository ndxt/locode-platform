import { useMemo } from 'react';
import type { ComponentType } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  AdminDictionaryView,
  AdminPermissionExpressionView,
  AdminValidationRuleView,
  getAdminPageModule,
  type AdminDictionaryViewProps,
  type AdminHostAction,
  type AdminHostInvokeResult,
  type AdminPageModule,
  type AdminPermissionExpressionViewProps,
  type AdminValidationRuleViewProps,
  type AdminViewId,
} from '@shenbi/editor-plugin-admin';
import {
  createDictionaryHostInvoker,
  createPermissionExpressionHostInvoker,
  createValidationRuleHostInvoker,
} from '../resource-host';

interface ResourceManagementViewProps {
  pluginContext: PluginContext;
  refreshKey?: string | number | undefined;
  catalogCode?: string | undefined;
}

type ResourceViewComponent =
  | ComponentType<AdminDictionaryViewProps>
  | ComponentType<AdminValidationRuleViewProps>
  | ComponentType<AdminPermissionExpressionViewProps>;

type ResourceHostInvoker = (
  action: AdminHostAction,
  params?: Record<string, unknown> | undefined,
) => Promise<AdminHostInvokeResult>;

interface ResourceManagementConfig {
  viewId: AdminViewId;
  component: ResourceViewComponent;
  createInvoker: (pluginContext: PluginContext) => ResourceHostInvoker;
}

const RESOURCE_MANAGEMENT_CONFIG = {
  dictionary: {
    viewId: 'admin.resource.dictionary',
    component: AdminDictionaryView,
    createInvoker: createDictionaryHostInvoker,
  },
  validationRule: {
    viewId: 'admin.resource.validationRule',
    component: AdminValidationRuleView,
    createInvoker: createValidationRuleHostInvoker,
  },
  permissionExpression: {
    viewId: 'admin.resource.permissionExpression',
    component: AdminPermissionExpressionView,
    createInvoker: createPermissionExpressionHostInvoker,
  },
} satisfies Record<string, ResourceManagementConfig>;

const RESOURCE_PAGE_MODULES = {
  dictionary: getAdminPageModule(RESOURCE_MANAGEMENT_CONFIG.dictionary.viewId),
  validationRule: getAdminPageModule(RESOURCE_MANAGEMENT_CONFIG.validationRule.viewId),
  permissionExpression: getAdminPageModule(RESOURCE_MANAGEMENT_CONFIG.permissionExpression.viewId),
} satisfies Record<string, AdminPageModule | undefined>;

function ResourceManagementView({
  pluginContext,
  refreshKey,
  catalogCode,
  config,
  pageModule,
}: ResourceManagementViewProps & {
  config: ResourceManagementConfig;
  pageModule: AdminPageModule | undefined;
}) {
  const invokeHostAction = useMemo(
    () => config.createInvoker(pluginContext),
    [config, pluginContext],
  );

  if (!pageModule) {
    return null;
  }

  const ViewComponent = config.component;

  return (
    <ViewComponent
      key={JSON.stringify([
        pluginContext.backend?.applicationId,
        pluginContext.backend?.topUnit,
        pluginContext.backend?.userCode,
      ])}
      viewId={config.viewId}
      pageModule={pageModule}
      pluginContext={pluginContext}
      refreshKey={refreshKey}
      focusCatalogCode={catalogCode}
      disableListDelete
      invokeHostAction={invokeHostAction}
    />
  );
}

export function DictionaryManagementView({
  pluginContext,
  refreshKey,
  catalogCode,
}: ResourceManagementViewProps) {
  return (
    <ResourceManagementView
      pluginContext={pluginContext}
      refreshKey={refreshKey}
      catalogCode={catalogCode}
      config={RESOURCE_MANAGEMENT_CONFIG.dictionary}
      pageModule={RESOURCE_PAGE_MODULES.dictionary}
    />
  );
}

export function ValidationRulesView({ pluginContext }: ResourceManagementViewProps) {
  return (
    <ResourceManagementView
      pluginContext={pluginContext}
      config={RESOURCE_MANAGEMENT_CONFIG.validationRule}
      pageModule={RESOURCE_PAGE_MODULES.validationRule}
    />
  );
}

export function PermissionExpressionsView({ pluginContext }: ResourceManagementViewProps) {
  return (
    <ResourceManagementView
      pluginContext={pluginContext}
      config={RESOURCE_MANAGEMENT_CONFIG.permissionExpression}
      pageModule={RESOURCE_PAGE_MODULES.permissionExpression}
    />
  );
}
