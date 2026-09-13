import React from 'react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { JsonDocumentEditor } from '@shenbi/editor-ui/json-document-editor';
import { ModelForm } from './ModelForm';

/** 模型通过文件标签编辑；按实际需要在此扩展模型维护。 */
export function createOntologyStudioPlugin(): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.ontology-studio',
    name: 'Ontology Model',
    version: '0.1.0',
    contributes: {
      canvasRenderers: [
        {
          id: 'ontology-model',
          fileTypes: ['ontology'],
          render: ({ file, content, document, surface }) => (
            <JsonDocumentEditor
              key={file.id}
              content={content}
              document={document}
              readOnlyReason={surface.readOnly ? '当前模型只读' : undefined}
              renderForm={(value, onChange, readOnly) => (
                <ModelForm value={value} onChange={onChange} readOnly={readOnly} />
              )}
            />
          ),
        },
      ],
    },
  });
}
