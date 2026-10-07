import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n';
import { Cog } from 'lucide-react';
import { SettingsWorkbenchView } from './SettingsWorkbenchView';

export const APP_SETTINGS_WORKBENCH_VIEW_ID = 'settings';

function getSettingsLabel() {
  return i18n.t('workbench.settings', { ns: 'editorUi' });
}

export const appSettingsPlugin = defineEditorPlugin({
  id: 'app-settings',
  name: 'App Settings',
  version: '0.1.0',
  contributes: {
    activityBarItems: [
      {
        id: APP_SETTINGS_WORKBENCH_VIEW_ID,
        get label() {
          return getSettingsLabel();
        },
        icon: Cog,
        order: 10,
        section: 'bottom',
        target: { type: 'workbenchView', viewId: APP_SETTINGS_WORKBENCH_VIEW_ID },
      },
    ],
    workbenchViews: [
      {
        id: APP_SETTINGS_WORKBENCH_VIEW_ID,
        consolePolicy: 'disabled',
        get label() {
          return getSettingsLabel();
        },
        useViewLabelForTab: true,
        icon: Cog,
        order: 10,
        render: (context) => <SettingsWorkbenchView pluginContext={context} />,
      },
    ],
  },
});

export function createAppSettingsPlugin() {
  return appSettingsPlugin;
}
