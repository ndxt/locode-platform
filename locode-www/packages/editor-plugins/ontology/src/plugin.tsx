import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Alert, Button } from 'antd';
import { ArrowLeft, SlidersHorizontal } from 'lucide-react';
import {
  defineEditorPlugin,
  getPluginStorageAccess,
  type EditorPluginManifest,
  type CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { useJsonDocumentSession } from '@shenbi/editor-ui/json-document-editor';
import { ModelReview } from './ModelReview';
import { ModelGraph } from './ModelGraph';
import { ModelInspector } from './ModelInspector';
import { ModelDialogs, type ModelDialog } from './ModelDialogs';
import { PropertyDrawer } from './PropertyDrawer';
import { OntologySessionStore } from './session-store';
import { record } from './model-graph';
import './ontology.css';

export function ModelEditor({
  file,
  content,
  document,
  surface,
  environment,
  canvasHost,
  store,
}: CanvasRendererRenderContext & { store: OntologySessionStore }) {
  const fileId = file.id ?? 'untitled';
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<ModelDialog>();
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const session = useMemo(() => store.acquire(fileId), [store, fileId]);
  const state = useSyncExternalStore(store.subscribe, session.get);
  const readOnlyReason = surface.readOnly
    ? '当前模型只读'
    : busy
      ? '正在核对后台草稿，请稍候'
      : undefined;
  const doc = useJsonDocumentSession({ content, document, readOnlyReason });
  const model = record(doc.parsed) ? doc.parsed : undefined;
  const requestInspector = canvasHost?.interaction?.requestInspectorTab;
  const onInspector = useCallback(
    () => requestInspector?.('ontology-properties', { minCanvasWidth: 600 }),
    [requestInspector],
  );
  const onReveal = useCallback(
    (target: string) => {
      doc.commitEdit();
      const [collection, index, child, property] = target.split(':');
      if (!['objects', 'links', 'actions', 'policies'].includes(collection ?? '')) {
        session.update({ view: 'json' });
        return;
      }
      session.update((previous) => ({
        view: 'graph',
        layer:
          collection === 'actions' ? 'actions' : collection === 'policies' ? 'policies' : 'objects',
        selected: [`${collection}:${index}`],
        selectedByLayer: { ...previous.selectedByLayer, [previous.layer]: previous.selected },
        ...(child === 'properties'
          ? {
              drawer: {
                object: Number(index),
                ...(property !== undefined ? { property: Number(property) } : {}),
              },
            }
          : {}),
        reveal: { target, sequence: (previous.reveal?.sequence ?? 0) + 1 },
      }));
      onInspector();
    },
    [doc.commitEdit, session, onInspector],
  );
  const onJSON = useCallback(() => {
    doc.commitEdit();
    session.update({ view: 'json' });
  }, [doc.commitEdit, session]);
  const onChange = useCallback(
    (value: object) => doc.change(JSON.stringify(value, null, 2)),
    [doc.change],
  );
  const openDialog = useCallback(
    (next: ModelDialog) => {
      doc.commitEdit();
      dialogTrigger.current =
        window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
      setDialog(next);
    },
    [doc.commitEdit],
  );
  const editFields = useCallback(
    (object: number) => {
      doc.commitEdit();
      session.update({
        view: 'graph',
        layer: 'objects',
        selected: [`objects:${object}`],
        drawer: { object },
      });
      onInspector();
    },
    [doc.commitEdit, session, onInspector],
  );
  const drawerHeight = useCallback(
    (height: number) => {
      if (session.get().drawerHeight !== height) session.update({ drawerHeight: height });
    },
    [session],
  );
  useEffect(() => {
    onInspector();
  }, [onInspector]);
  useLayoutEffect(() => {
    store.setInspector(
      fileId,
      model ? (
        <ModelInspector
          model={model}
          selected={state.selected[0]}
          readOnly={doc.readOnly}
          onChange={onChange}
          onEditFields={editFields}
          onDialog={openDialog}
          onReveal={onReveal}
          onJSON={onJSON}
          beginEdit={doc.beginEdit}
          commitEdit={doc.commitEdit}
        />
      ) : (
        <Alert type="error" title="请先修正 JSON 格式" />
      ),
    );
  }, [
    store,
    fileId,
    model,
    state.selected,
    doc.readOnly,
    doc.beginEdit,
    doc.commitEdit,
    onChange,
    editFields,
    openDialog,
    onReveal,
    onJSON,
  ]);
  useEffect(() => () => store.setInspector(fileId, null), [store, fileId]);
  const commands = environment?.pluginContext?.commands;
  const backend = environment?.pluginContext?.backend;
  const refresh = useCallback(async () => {
    doc.commitEdit();
    const result = await commands?.execute?.('workspace.refreshRemote');
    if (
      !result ||
      typeof result !== 'object' ||
      !('refreshed' in result) ||
      result.refreshed !== true
    )
      throw new Error('当前宿主未完成远端同步，请通过文件同步入口刷新后再校验');
  }, [commands, doc.commitEdit]);
  return (
    <div className="ontology-editor ontology-ui">
      {doc.error && <Alert type="error" showIcon title={`JSON 格式错误：${doc.error}`} />}
      {state.view === 'graph' && model ? (
        <div className="ontology-workspace">
          <ModelGraph
            model={model}
            state={state}
            session={session}
            readOnly={doc.readOnly}
            onReveal={onReveal}
            onDialog={openDialog}
            onInspector={onInspector}
            onJSON={onJSON}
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
          />
          {state.drawer && state.layer === 'objects' && (
            <PropertyDrawer
              model={model}
              objectIndex={state.drawer.object}
              propertyIndex={state.drawer.property}
              height={state.drawerHeight}
              readOnly={doc.readOnly}
              onChange={onChange}
              onHeightChange={drawerHeight}
              onDialog={openDialog}
              onClose={() => {
                doc.commitEdit();
                session.update({ drawer: undefined });
              }}
            />
          )}
        </div>
      ) : (
        <div className="ontology-json">
          <div className="ontology-toolbar">
            <Button
              size="small"
              icon={<ArrowLeft size={14} />}
              disabled={!model}
              onClick={() => {
                doc.commitEdit();
                session.update({ view: 'graph' });
              }}
            >
              返回模型画布
            </Button>
            <span>高级规则 · JSON</span>
            {doc.readOnly && <span>{readOnlyReason}</span>}
          </div>
          <textarea
            aria-label="文档 JSON"
            spellCheck={false}
            value={doc.source}
            readOnly={doc.readOnly}
            onFocus={doc.beginEdit}
            onBlur={doc.commitEdit}
            onChange={(event) => {
              doc.beginEdit();
              doc.change(event.target.value);
            }}
          />
        </div>
      )}
      <ModelReview
        content={doc.source}
        fileId={file.id}
        isDirty={file.isDirty}
        readOnly={Boolean(surface.readOnly)}
        backend={backend}
        onBusy={setBusy}
        onReveal={onReveal}
        onRefresh={commands?.execute ? refresh : undefined}
      />
      {dialog && model && (
        <ModelDialogs
          dialog={dialog}
          model={model}
          readOnly={doc.readOnly}
          onChange={(value) => {
            doc.commitEdit();
            onChange(value);
            if (dialog.kind === 'delete') session.update({ selected: [], drawer: undefined });
            if (dialog.kind === 'delete-property')
              session.update({ drawer: { object: dialog.object } });
          }}
          onClose={() => {
            setDialog(undefined);
            requestAnimationFrame(() => {
              if (dialogTrigger.current?.isConnected)
                dialogTrigger.current.focus({ preventScroll: true });
            });
          }}
          onReveal={onReveal}
        />
      )}
    </div>
  );
}
function OntologyInspector({ store, fileId }: { store: OntologySessionStore; fileId: string }) {
  return useSyncExternalStore(store.subscribeInspector, () => store.getInspector(fileId));
}
export function createOntologyStudioPlugin(
  store = new OntologySessionStore(),
): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.ontology-studio',
    name: 'Ontology Model',
    version: '0.1.0',
    contributes: {
      inspectorTabs: [
        {
          id: 'ontology-properties',
          label: '属性',
          icon: SlidersHorizontal,
          fileTypes: ['ontology'],
          order: 10,
          render: (context) =>
            context.file ? (
              <OntologyInspector store={store} fileId={context.file.id ?? 'untitled'} />
            ) : null,
        },
      ],
      canvasRenderers: [
        {
          id: 'ontology-model',
          fileTypes: ['ontology'],
          render: (context) => (
            <ModelEditor key={`${store.identity}:${context.file.id}`} {...context} store={store} />
          ),
        },
      ],
    },
  });
}
