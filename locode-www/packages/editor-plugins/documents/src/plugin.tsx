import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { BookText } from 'lucide-react';
import { DocumentsPage } from './DocumentsShell';
import type { CreateDocumentsPluginOptions } from './types';

export function createDocumentsPlugin(
  options: CreateDocumentsPluginOptions = {},
): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.documents',
    name: 'Documents',
    version: '0.1.0',
    contributes: {
      workbenchViews: [
        {
          id: 'documents.workspace',
          modeId: 'documents',
          label: '帮助文档',
          icon: BookText,
          order: 10,
          render: (context) => (
            <DocumentsPage
              applicationId={context.backend?.applicationId ?? options.applicationId}
              backend={context.backend}
            />
          ),
        },
      ],
      commands: [
        {
          id: 'documents.refresh',
          title: '刷新帮助文档',
          category: 'Documents',
          execute: () => ({ refreshed: true }),
        },
      ],
    },
  });
}
