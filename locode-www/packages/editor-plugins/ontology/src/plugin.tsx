import React, { useCallback, useState } from 'react';
import {
  defineEditorPlugin,
  getPluginStorageAccess,
  type EditorPluginManifest,
  type CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { JsonDocumentEditor } from '@shenbi/editor-ui/json-document-editor';
import { ModelForm } from './ModelForm';
import { ModelReview } from './ModelReview';
import { ModelGraph } from './ModelGraph';

function ModelEditor({
  file,
  content,
  document,
  surface,
  environment,
}: CanvasRendererRenderContext) {
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'graph' | 'form'>('graph');
  const [reveal, setReveal] = useState<{ target: string; requestId: number }>();
  const onReveal = useCallback(
    (target: string) =>
      setReveal((previous) => ({ target, requestId: (previous?.requestId ?? 0) + 1 })),
    [],
  );
  const commands = environment?.pluginContext?.commands;
  const backend = environment?.pluginContext?.backend;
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
        formLabel="业务模型"
        document={document}
        formActivation={reveal?.requestId}
        readOnlyReason={
          surface.readOnly ? '当前模型只读' : busy ? '正在核对后台草稿，请稍候' : undefined
        }
        renderForm={(value, onChange, readOnly) => (
          <>
            <div className="flex gap-3" role="group" aria-label="业务模型视图">
              <button aria-pressed={view === 'graph'} onClick={() => setView('graph')}>
                逻辑视图
              </button>
              <button aria-pressed={view === 'form'} onClick={() => setView('form')}>
                属性表单
              </button>
            </div>
            {view === 'graph' ? (
              <ModelGraph
                value={value}
                onChange={onChange}
                readOnly={readOnly}
                persistence={
                  environment?.pluginContext
                    ? getPluginStorageAccess(environment.pluginContext).persistence
                    : undefined
                }
                layoutKey={
                  backend?.topUnit && backend.applicationId && backend.userCode
                    ? JSON.stringify([
                        backend.topUnit,
                        backend.applicationId,
                        backend.userCode,
                        file.id,
                      ])
                    : undefined
                }
                reveal={reveal}
                onEdit={(target) => {
                  setView('form');
                  if (target) onReveal(target);
                }}
              />
            ) : (
              <ModelForm value={value} onChange={onChange} readOnly={readOnly} reveal={reveal} />
            )}
          </>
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
