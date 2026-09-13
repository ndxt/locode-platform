import React, { useCallback, useState } from 'react';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { JsonDocumentEditor } from '@shenbi/editor-ui/json-document-editor';
import { ModelForm } from './ModelForm';
import { ModelReview } from './ModelReview';

function ModelEditor({
  file,
  content,
  document,
  surface,
  environment,
}: CanvasRendererRenderContext) {
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<{ target: string; requestId: number }>();
  const onReveal = useCallback(
    (target: string) =>
      setReveal((previous) => ({ target, requestId: (previous?.requestId ?? 0) + 1 })),
    [],
  );
  const commands = environment?.pluginContext?.commands;
  const refresh = useCallback(async () => {
    const result = await commands?.execute?.('workspace.refreshRemote');
    if (
      !result ||
      typeof result !== 'object' ||
      !('refreshed' in result) ||
      result.refreshed !== true
    )
      throw new Error('当前宿主未完成远端同步，请通过文件同步入口刷新后再校验');
  }, [commands]);
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <JsonDocumentEditor
        content={content}
        document={document}
        formActivation={reveal?.requestId}
        readOnlyReason={
          surface.readOnly ? '当前模型只读' : busy ? '正在核对后台草稿，请稍候' : undefined
        }
        renderForm={(value, onChange, readOnly) => (
          <ModelForm value={value} onChange={onChange} readOnly={readOnly} reveal={reveal} />
        )}
      />
      <ModelReview
        content={content}
        fileId={file.id}
        isDirty={file.isDirty}
        readOnly={Boolean(surface.readOnly)}
        backend={environment?.pluginContext?.backend}
        onBusy={setBusy}
        onReveal={onReveal}
        onRefresh={commands?.execute ? refresh : undefined}
      />
    </div>
  );
}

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
          render: (context) => <ModelEditor key={context.file.id} {...context} />,
        },
      ],
    },
  });
}
