import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText, OntologyUiError, ontologyErrorText } from './i18n';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Alert, Button, Empty } from 'antd';
import { ArrowLeft, SlidersHorizontal, TableProperties, ShieldCheck } from 'lucide-react';
import {
  defineEditorPlugin,
  getPluginStorageAccess,
  type EditorPluginManifest,
  type BottomPanelTabRenderContext,
  type CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { useJsonDocumentSession } from '@shenbi/editor-ui/json-document-editor';
import { ModelReview } from './ModelReview';
import { ModelGraph } from './ModelGraph';
import { useModelLayout } from './useModelLayout';
import { ModelInspector } from './ModelInspector';
import { ModelDialogs, type ModelDialog } from './ModelDialogs';
import { PropertyDrawer } from './PropertyDrawer';
import { OntologySessionStore } from './session-store';
import { label, record, rows } from './model-graph';
import {
  createModelDraft,
  positionKey,
  vacantPosition,
  type CreationRequest,
} from './model-creation';
import {
  clearBrokenSources,
  confirmInferredElements,
  removeLifecycleTransitions,
} from './model-edit';
import { loadModelSources } from './model-sources';
import { canonical, createOntologyValidationProvider } from './validation-report';
import type { OntologyDiagnostic } from './validation-report';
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
  const locale = useCurrentLocale();
  const fileId = file.id ?? 'untitled';
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<ModelDialog>();
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const session = useMemo(() => store.acquire(fileId), [store, fileId]);
  const state = useSyncExternalStore(store.subscribe, session.get);
  const backend = environment?.pluginContext?.backend;
  const storageAccess = environment?.pluginContext
    ? getPluginStorageAccess(environment.pluginContext)
    : undefined;
  const layout = useModelLayout(
    session,
    storageAccess?.persistence,
    backend?.topUnit && backend.applicationId && backend.userCode
      ? JSON.stringify([backend.topUnit, backend.applicationId, backend.userCode, file.id])
      : undefined,
  );
  const readOnlyReason = surface.readOnly
    ? ontologyText('plugin.readOnlyReason.thisModelIsReadOnly')
    : busy
      ? ontologyText('plugin.readOnlyReason.checkingTheBackendDraftPleaseWait')
      : undefined;
  const doc = useJsonDocumentSession({ content, document, readOnlyReason });
  const model = record(doc.parsed) ? doc.parsed : undefined;
  const requestBottomPanel = canvasHost?.interaction?.requestBottomPanelTab;
  const [creationError, setCreationError] = useState<Error | string>('');
  const fieldCommit = useRef<(() => void) | undefined>(undefined);
  const requestInspector = canvasHost?.interaction?.requestInspectorTab;
  const onInspector = useCallback(
    () => requestInspector?.('ontology-properties'),
    [requestInspector],
  );
  const onReveal = useCallback(
    (target: string, diagnostic?: OntologyDiagnostic) => {
      doc.commitEdit();
      const [collection, index, child, property] = target.split(':');
      // Lifecycles have no graph node of their own; `lifecycles:{index}` targets
      // open the advanced JSON view where transitions are actually editable.
      if (
        collection === 'lifecycles' ||
        !['objects', 'links', 'actions', 'policies'].includes(collection ?? '')
      ) {
        session.update({ view: 'json' });
        return;
      }
      session.update((previous) => ({
        view: 'graph',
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
        diagnostic: diagnostic
          ? {
              target,
              path: diagnostic.localPath ?? diagnostic.path,
              code: diagnostic.code,
              message: diagnostic.message,
              source: diagnostic.source,
              sequence: (previous.diagnostic?.sequence ?? 0) + 1,
              validationFileId: fileId,
            }
          : undefined,
      }));
      onInspector();
      if (child === 'properties') requestBottomPanel?.('ontology-fields');
    },
    [doc.commitEdit, session, onInspector, requestBottomPanel, fileId],
  );
  const onJSON = useCallback(() => {
    doc.commitEdit();
    session.update({ view: 'json' });
  }, [doc.commitEdit, session]);
  const diagnosticContent = useRef(doc.source);
  useEffect(() => {
    if (diagnosticContent.current !== doc.source) {
      diagnosticContent.current = doc.source;
      session.update({ diagnostic: undefined });
    }
  }, [doc.source, session]);
  const onChange = useCallback(
    (value: object) => doc.change(JSON.stringify(value, null, 2)),
    [doc.change],
  );
  const onClearSources = useCallback(
    (containerPaths: string[]) => {
      if (!model || doc.readOnly || !containerPaths.length) return;
      const { model: next, removed } = clearBrokenSources(model, containerPaths);
      if (removed > 0) onChange(next);
    },
    [model, doc.readOnly, onChange],
  );
  const onRemoveTransitions = useCallback(
    (selectors: Parameters<typeof removeLifecycleTransitions>[1]) => {
      if (!model || doc.readOnly || !selectors.length) return;
      const { model: next, removed } = removeLifecycleTransitions(model, selectors);
      if (removed > 0) onChange(next);
    },
    [model, doc.readOnly, onChange],
  );
  const onConfirmInferred = useCallback(
    (keys: Parameters<typeof confirmInferredElements>[1]) => {
      if (!model || doc.readOnly || !keys.length) return;
      const { model: next, confirmed } = confirmInferredElements(model, keys);
      if (confirmed > 0) onChange(next);
    },
    [model, doc.readOnly, onChange],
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
        selected: [`objects:${object}`],
        drawer: { object },
      });
      onInspector();
      requestBottomPanel?.('ontology-fields');
    },
    [doc.commitEdit, session, onInspector, requestBottomPanel],
  );
  const onCreate = useCallback(
    (request: CreationRequest) => {
      if (!model || doc.readOnly) return;
      try {
        fieldCommit.current?.();
        doc.commitEdit();
        const result = createModelDraft(model, request);
        onChange(result.model);
        const positions = { ...session.get().positions };
        const owner =
          request.object === undefined ? undefined : rows(model.objects)[request.object];
        const ownerPosition = owner
          ? (positions[`objects:${label(owner.id)}`] ?? positions[label(owner.id)])
          : undefined;
        let nextPosition =
          request.position ??
          (ownerPosition ? { x: ownerPosition.x + 360, y: ownerPosition.y } : { x: 0, y: 0 });
        for (const target of result.added) {
          if (target.startsWith('links:') || target.includes(':properties:')) continue;
          nextPosition = vacantPosition(nextPosition, Object.values(positions));
          positions[positionKey(result.model, target)] = nextPosition;
        }
        layout.changed({ positions });
        onReveal(result.target);
        if (request.kind === 'field') requestBottomPanel?.('ontology-fields');
        else
          requestAnimationFrame(() =>
            window.document
              .querySelector<HTMLInputElement>('.ontology-inspector [data-primary-input]')
              ?.focus(),
          );
        setCreationError('');
      } catch (cause) {
        setCreationError(
          cause instanceof Error ? cause : new OntologyUiError('plugin.onCreate.creationFailed'),
        );
      }
    },
    [
      model,
      doc.readOnly,
      doc.commitEdit,
      onChange,
      session,
      onReveal,
      requestBottomPanel,
      layout.changed,
    ],
  );
  const registerFieldCommit = useCallback((commit: () => void) => {
    fieldCommit.current = commit;
    return () => {
      if (fieldCommit.current === commit) fieldCommit.current = undefined;
    };
  }, []);
  useLayoutEffect(
    () =>
      store.registerEdit(fileId, () => {
        fieldCommit.current?.();
        doc.commitEdit();
      }),
    [store, fileId, doc.commitEdit],
  );
  const renderReview = useCallback(
    (view: React.ReactNode, count?: number) => store.setPanel(fileId, 'review', view, count),
    [store, fileId],
  );
  useLayoutEffect(() => {
    const selectedObject = state.selected.find((target) => target.startsWith('objects:'));
    const objectIndex = selectedObject ? Number(selectedObject.split(':')[1]) : undefined;
    store.setPanel(
      fileId,
      'fields',
      model && objectIndex !== undefined ? (
        <PropertyDrawer
          model={model}
          objectIndex={objectIndex}
          propertyIndex={state.drawer?.object === objectIndex ? state.drawer?.property : undefined}
          readOnly={doc.readOnly}
          onChange={onChange}
          onDialog={openDialog}
          onAdd={() => onCreate({ kind: 'field', object: objectIndex })}
          registerCommit={registerFieldCommit}
        />
      ) : (
        <div className="ontology-panel-empty">
          <Empty
            description={ontologyText(
              'plugin.ModelEditor.description.selectAnObjectToEditItsFields',
            )}
          />
        </div>
      ),
    );
  }, [
    store,
    fileId,
    model,
    state.drawer,
    state.selected,
    doc.readOnly,
    onChange,
    openDialog,
    onCreate,
    registerFieldCommit,
    locale,
  ]);
  useEffect(() => () => store.clearPanels(fileId), [store, fileId]);
  useEffect(() => {
    onInspector();
  }, [onInspector]);
  useLayoutEffect(() => {
    const checkedSource = state.diagnostic?.validationFileId
      ? store
          .validation(state.diagnostic.validationFileId)
          .getSnapshot()
          .report?.sources.find((source) => source.fileId === fileId)
      : undefined;
    const diagnosticStale = Boolean(
      state.diagnostic &&
      (!checkedSource || canonical(checkedSource.definition) !== canonical(model)),
    );
    store.setInspector(
      fileId,
      model ? (
        <ModelInspector
          fileId={fileId}
          model={model}
          selected={state.selected[0]}
          diagnostic={diagnosticStale ? undefined : state.diagnostic}
          diagnosticStale={diagnosticStale}
          readOnly={doc.readOnly}
          onChange={onChange}
          onCreate={onCreate}
          commands={environment?.pluginContext?.commands}
          pluginContext={environment?.pluginContext}
          onEditFields={editFields}
          onDialog={openDialog}
          onReveal={onReveal}
          onJSON={onJSON}
          onSave={
            environment?.pluginContext?.commands
              ? () => environment.pluginContext!.commands!.execute('file.saveSchema')
              : undefined
          }
          beginEdit={doc.beginEdit}
          commitEdit={doc.commitEdit}
        />
      ) : (
        <Alert
          type="error"
          title={ontologyText('plugin.ModelEditor.title.correctTheJsonFormatFirst')}
        />
      ),
    );
  }, [
    store,
    fileId,
    model,
    state.selected,
    state.diagnostic,
    doc.readOnly,
    doc.beginEdit,
    doc.commitEdit,
    onChange,
    editFields,
    onCreate,
    environment?.pluginContext,
    openDialog,
    onReveal,
    onJSON,
    locale,
  ]);
  useEffect(() => () => store.setInspector(fileId, null), [store, fileId]);
  const loadSources = useCallback(() => {
    if (!model) throw new OntologyUiError('plugin.loadSources.correctTheModelJsonFirst');
    return loadModelSources(environment?.pluginContext, fileId, model);
  }, [environment?.pluginContext, fileId, model]);
  const onRevealExternal = useCallback(
    async (targetFile: string, target?: string, diagnostic?: OntologyDiagnostic) => {
      if (!environment?.pluginContext?.commands?.execute) {
        setCreationError(new OntologyUiError('plugin.fileOpenUnsupported', { file: targetFile }));
        return;
      }
      try {
        await environment.pluginContext.commands.execute('file.openSchema', { fileId: targetFile });
      } catch (cause) {
        setCreationError(
          new OntologyUiError('plugin.fileRevealFailed', {
            reason: cause instanceof Error ? cause.message : targetFile,
          }),
        );
        return;
      }
      const next = store.acquire(targetFile);
      // `lifecycles:{index}` targets have no graph node; open the JSON view.
      const graphTarget = target && !target.startsWith('json') && !target.startsWith('lifecycles');
      next.update({
        view: graphTarget ? 'graph' : 'json',
        diagnostic:
          graphTarget && diagnostic
            ? {
                target: target!,
                path: diagnostic.localPath ?? diagnostic.path,
                code: diagnostic.code,
                message: diagnostic.message,
                sequence: (next.get().diagnostic?.sequence ?? 0) + 1,
                validationFileId: fileId,
              }
            : undefined,
        ...(graphTarget
          ? {
              selected: [target!.split(':').slice(0, 2).join(':')],
              reveal: { target: target!, sequence: (next.get().reveal?.sequence ?? 0) + 1 },
              ...(target!.includes(':properties:')
                ? {
                    drawer: {
                      object: Number(target!.split(':')[1]),
                      property: Number(target!.split(':')[3]),
                    },
                  }
                : {}),
            }
          : {}),
      });
      if (diagnostic && graphTarget) onInspector();
    },
    [environment?.pluginContext, store, onInspector, fileId],
  );
  const commands = environment?.pluginContext?.commands;
  const refresh = useCallback(async () => {
    doc.commitEdit();
    const result = await commands?.execute?.('workspace.refreshRemote');
    if (
      !result ||
      typeof result !== 'object' ||
      !('refreshed' in result) ||
      result.refreshed !== true
    )
      throw new OntologyUiError('plugin.refresh.theHostHasNotSynchronizedRemoteContentRefresh');
  }, [commands, doc.commitEdit]);
  const openVersionWorkbench = useCallback(async () => {
    doc.commitEdit();
    await commands?.execute?.('workbench.openView', { viewId: 'project-version.git' });
  }, [commands, doc.commitEdit]);
  return (
    <div className="ontology-editor ontology-ui">
      {creationError && (
        <Alert
          type="error"
          showIcon
          title={ontologyErrorText(creationError)}
          closable
          onClose={() => setCreationError('')}
        />
      )}
      {doc.error && (
        <Alert
          type="error"
          showIcon
          title={ontologyText('plugin.jsonError', { reason: doc.error })}
        />
      )}
      {state.view === 'graph' && model ? (
        <div className="ontology-workspace">
          <ModelGraph
            model={model}
            state={state}
            session={session}
            readOnly={doc.readOnly}
            onCreate={onCreate}
            onReveal={onReveal}
            onDialog={openDialog}
            onInspector={onInspector}
            onJSON={onJSON}
            layout={layout}
          />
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
              {ontologyText('plugin.ModelEditor.returnToModelCanvas')}
            </Button>
            <span>{ontologyText('plugin.ModelEditor.advancedRulesJson')}</span>
            {doc.readOnly && <span>{readOnlyReason}</span>}
          </div>
          <textarea
            aria-label={ontologyText('plugin.ModelEditor.aria-label.documentJson')}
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
        onRender={renderReview}
        validation={store.validation(fileId)}
        onRevealExternal={(targetFile, target, diagnostic) => {
          void onRevealExternal(targetFile, target, diagnostic);
        }}
        onClearSources={onClearSources}
        onRemoveTransitions={onRemoveTransitions}
        onConfirmInferred={onConfirmInferred}
        content={doc.source}
        fileId={file.id}
        isDirty={file.isDirty}
        readOnly={Boolean(surface.readOnly)}
        backend={backend}
        filesystem={storageAccess?.filesystem}
        onBusy={setBusy}
        onReveal={onReveal}
        onRefresh={commands?.execute ? refresh : undefined}
        onOpenVersionWorkbench={commands?.execute ? openVersionWorkbench : undefined}
      />
      {dialog && model && (
        <ModelDialogs
          key={JSON.stringify(dialog)}
          dialog={dialog}
          fileId={fileId}
          loadSources={loadSources}
          onRevealExternal={(targetFile, target) => {
            void onRevealExternal(targetFile, target);
          }}
          model={model}
          readOnly={doc.readOnly}
          onChange={(value) => {
            doc.commitEdit();
            onChange(value);
            if (dialog.kind === 'rename' && record(value)) {
              const oldKey = positionKey(model, dialog.target);
              const newKey = positionKey(value, dialog.target);
              const positions = { ...session.get().positions };
              const oldId = label(
                rows(model[dialog.target.split(':')[0]!])[Number(dialog.target.split(':')[1])]?.id,
              );
              const oldPosition =
                positions[oldKey] ??
                (dialog.target.startsWith('objects:') ? positions[oldId] : undefined);
              if (oldPosition) {
                positions[newKey] = oldPosition;
                delete positions[oldKey];
                delete positions[oldId];
                layout.changed({ positions });
              }
            }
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
function OntologyBottom({
  store,
  fileId,
  tab,
}: {
  store: OntologySessionStore;
  fileId: string;
  tab: 'fields' | 'review';
}) {
  useCurrentLocale();
  return useSyncExternalStore(store.subscribeInspector, () => store.getPanel(fileId, tab));
}
function OntologyInspector({ store, fileId }: { store: OntologySessionStore; fileId: string }) {
  useCurrentLocale();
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
      diagnosticProviders: [createOntologyValidationProvider(store)],
      bottomPanelTabs: [
        ...(['fields', 'review'] as const).map((tab) => ({
          id: `ontology-${tab}`,
          get label() {
            return tab === 'fields'
              ? ontologyText(
                  'plugin.createOntologyStudioPlugin.contributes.bottomPanelTabs.label.design',
                )
              : ontologyText(
                  'plugin.createOntologyStudioPlugin.contributes.bottomPanelTabs.label.validationAndPublication',
                );
          },
          icon: tab === 'fields' ? TableProperties : ShieldCheck,
          order: tab === 'fields' ? 10 : 20,
          fileTypes: ['ontology'],
          subscribe: store.subscribeBadges,
          badgeCount: ({ file }: BottomPanelTabRenderContext) =>
            tab === 'review' && file?.id ? store.getReviewCount(file.id) : undefined,
          onDeactivate: ({ file }: BottomPanelTabRenderContext) => {
            if (file?.id) store.commitEdit(file.id);
          },
          render: ({ file }: BottomPanelTabRenderContext) =>
            file ? <OntologyBottom store={store} fileId={file.id ?? 'untitled'} tab={tab} /> : null,
        })),
      ],
      inspectorTabs: [
        {
          id: 'ontology-properties',
          get label() {
            return ontologyText(
              'plugin.createOntologyStudioPlugin.contributes.inspectorTabs.label.property',
            );
          },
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
