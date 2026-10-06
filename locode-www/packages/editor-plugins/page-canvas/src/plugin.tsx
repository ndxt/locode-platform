import { i18n } from '@shenbi/i18n';
// ---------------------------------------------------------------------------
// Page Canvas Plugin Manifest
// ---------------------------------------------------------------------------

import React from 'react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { PageCanvasRenderer } from './PageCanvasRenderer';

export function createPageCanvasPlugin(): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.page-canvas',
    get name() {
      return i18n.t('pageCanvasPluginName', { ns: 'editorUi' });
    },
    contributes: {
      canvasRenderers: [
        {
          id: 'page-canvas',
          fileTypes: ['page', 'mobile'],
          order: 0, // Default renderer, lowest priority
          render: (context) => <PageCanvasRenderer {...context} />,
        },
      ],
    },
  });
}
