import { i18n } from '@shenbi/i18n';
import './i18n';
import React from 'react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { ReactPageEditor } from './ReactPageEditor';
import { ReactPageModuleEditor } from './ReactPageModuleEditor';
import { createReactPageInspectorTabs } from './ReactPagePanels';

export function createReactPagePlugin(): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.react-page',
    get name() {
      return i18n.t('pluginName', { ns: 'pluginReactPage' });
    },
    contributes: {
      canvasRenderers: [
        {
          id: 'react-page-canvas',
          fileTypes: ['react-page'],
          order: 10,
          render: (context) => <ReactPageEditor {...context} />,
        },
        {
          id: 'react-page-module-editor',
          fileTypes: ['react-page-module'],
          order: 10,
          render: (context) => <ReactPageModuleEditor {...context} />,
        },
      ],
      inspectorTabs: createReactPageInspectorTabs(),
    },
  });
}
