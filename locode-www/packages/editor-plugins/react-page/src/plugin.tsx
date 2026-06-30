import React from 'react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { ReactPageEditor } from './ReactPageEditor';
import {
  createReactPageFileContextPanels,
  createReactPageInspectorTabs,
} from './ReactPagePanels';

export function createReactPagePlugin(): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.react-page',
    name: 'React 页面',
    contributes: {
      fileContextPanels: createReactPageFileContextPanels(),
      inspectorTabs: createReactPageInspectorTabs(),
      canvasRenderers: [
        {
          id: 'react-page-canvas',
          fileTypes: ['react-page'],
          order: 10,
          render: (context) => <ReactPageEditor {...context} />,
        },
      ],
    },
  });
}
