import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type InspectorTabContribution,
} from '@shenbi/editor-plugin-api';
import { createBuiltinInspectorTabs } from './inspector-tabs';
import { i18n } from '@shenbi/i18n';
import './i18n';

export interface CreateSetterPluginOptions {
  id?: string;
  name?: string;
  inspectorTabs?: InspectorTabContribution[];
}

export function createSetterPlugin(options: CreateSetterPluginOptions = {}): EditorPluginManifest {
  return defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.setter',
    get name() {
      return options.name ?? i18n.t('ui.pluginName', { ns: 'pluginSetter' });
    },
    contributes: {
      inspectorTabs: [...createBuiltinInspectorTabs(), ...(options.inspectorTabs ?? [])],
    },
  });
}
