import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText, OntologyUiError, ontologyErrorText } from './i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
  Handle,
  Position,
  MarkerType,
  applyNodeChanges,
  SelectionMode,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Alert, AutoComplete, Button, Dropdown, Input, Select, Tooltip } from 'antd';
import {
  Database,
  Ellipsis,
  KeyRound,
  Plus,
  Search,
  SlidersHorizontal,
  Play,
  ShieldCheck,
  Pencil,
  LocateFixed,
  Trash2,
} from 'lucide-react';
import { CanvasToolRail, CanvasZoomHud } from '@shenbi/editor-ui/canvas-controls';
import { label, objectSemantics, record, rows, type ModelEntry } from './model-graph';
import { unifiedGraph } from './unified-graph';
import { CreationPicker, creationMime } from './CreationPicker';
import { missingDefinitionFields, positionKey, type CreationRequest } from './model-creation';
import { searchModel } from './model-edit';
import { selectedDefinitions } from './model-selection';
import type { useModelLayout } from './useModelLayout';
import type { OntologySession, OntologyViewState } from './session-store';
import type { ModelDialog } from './ModelDialogs';
import './ontology.css';

type ModelNode = Node<{
  object?: ModelEntry;
  entry?: ModelEntry;
  collection?: string;
  missing?: string[];
  onAdd?: (event: React.MouseEvent) => void;
  label?: string;
  count?: string;
  onField?: (index: number) => void;
  highlight?: number;
  query?: string;
}>;
function ObjectCard({ data, selected }: NodeProps<ModelNode>) {
  useCurrentLocale();
  const object = data.object!;
  const keys =
    record(object.key) && Array.isArray(object.key.properties) ? object.key.properties : [];
  return (
    <div className={`ontology-node ${selected ? 'is-selected' : ''}`}>
      <Handle type="target" position={Position.Left} />
      <div className="ontology-node__header">
        <Database size={16} />
        <div>
          <strong>
            {label(object.displayName) ||
              label(object.id) ||
              ontologyText('modelGraph.ObjectCard.unnamedObject')}
          </strong>
          <span>{label(object.id)}</span>
        </div>
        {data.onAdd && (
          <Button
            className="nodrag nopan ontology-node-add"
            size="small"
            type="text"
            aria-label={ontologyText('modelGraph.objectAddAria', { id: label(object.id) })}
            icon={<Plus size={14} />}
            onClick={data.onAdd}
          />
        )}
      </div>
      {!!data.missing?.length && (
        <div className="ontology-node-pending">
          {ontologyText('modelGraph.ObjectCard.incomplete')}
          {data.missing.join('、')}
        </div>
      )}
      <div className="ontology-node__fields">
        {rows(object.properties).map((property, index) => (
          <button
            type="button"
            className={`ontology-node__field nodrag nopan ${data.highlight === index ? 'is-highlighted' : ''}`}
            key={index}
            title={ontologyText('modelGraph.fieldEditTitle', {
              name: label(property.displayName),
              id: label(property.id),
            })}
            onClick={(event) => {
              event.stopPropagation();
              data.onField?.(index);
            }}
          >
            <span className="ontology-node__key">
              {keys.includes(property.id) && (
                <KeyRound
                  size={11}
                  aria-label={ontologyText('modelGraph.ObjectCard.aria-label.primaryKey')}
                />
              )}
            </span>
            <span className="ontology-node__name">
              {label(property.displayName) || label(property.id)}
              {property.required === true && (
                <sup aria-label={ontologyText('modelGraph.ObjectCard.aria-label.required')}>*</sup>
              )}
            </span>
            <span className="ontology-node__type">
              {label(property.type)}
              {typeof property.scale === 'number' ? `(${property.scale})` : ''}
            </span>
          </button>
        ))}
        {!rows(object.properties).length && (
          <div className="ontology-node__empty">
            {ontologyText('modelGraph.ObjectCard.doubleClickTheObjectToAddAProperty')}
          </div>
        )}
      </div>
      <div className="ontology-node__footer">{data.count}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
function SemanticCard({ data, selected }: NodeProps<ModelNode>) {
  useCurrentLocale();
  const entry = data.entry!;
  const action = data.collection === 'actions';
  const Icon = action ? Play : ShieldCheck;
  const missing = data.missing ?? [];
  return (
    <div className={`ontology-node ontology-semantic-card ${selected ? 'is-selected' : ''}`}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="ontology-node__header">
        <Icon size={16} />
        <div>
          <strong>{label(entry.displayName) || label(entry.id)}</strong>
          <span>
            {action
              ? ontologyText('modelGraph.SemanticCard.businessActions')
              : ontologyText('modelGraph.SemanticCard.permissionPolicies')}{' '}
            · {label(entry.id)}
          </span>
        </div>
      </div>
      <div className="ontology-node__footer">
        {action
          ? label(entry.kind) || ontologyText('modelGraph.SemanticCard.selectAType')
          : Array.isArray(entry.operations)
            ? entry.operations.join(' · ')
            : ontologyText('modelGraph.SemanticCard.selectAnOperationScope')}
      </div>
      {!!missing.length && (
        <div className="ontology-node-pending">
          {ontologyText('modelGraph.SemanticCard.incomplete')}
          {missing.join('、')}
        </div>
      )}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
function BusinessEdge(props: EdgeProps) {
  useCurrentLocale();
  const [path, x, y] = getBezierPath(props);
  const actions = props.data as
    | { edit?: () => void; locate?: () => void; remove?: () => void; readOnly?: boolean }
    | undefined;
  return (
    <g className="ontology-business-edge">
      <BaseEdge
        id={props.id}
        path={path}
        {...(props.markerEnd ? { markerEnd: props.markerEnd } : {})}
        style={props.style}
      />
      <EdgeLabelRenderer>
        <div
          className="ontology-edge-label nodrag nopan"
          style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
        >
          <span>{props.label}</span>
          <div className="ontology-edge-actions">
            <Button
              size="small"
              type="text"
              aria-label={ontologyText('modelGraph.BusinessEdge.aria-label.editRelation')}
              icon={<Pencil size={12} />}
              onClick={actions?.edit}
            />
            <Button
              size="small"
              type="text"
              aria-label={ontologyText(
                'modelGraph.BusinessEdge.aria-label.locateRelationEndpoints',
              )}
              icon={<LocateFixed size={12} />}
              onClick={actions?.locate}
            />
            <Button
              size="small"
              type="text"
              danger
              disabled={Boolean(actions?.readOnly)}
              aria-label={ontologyText('modelGraph.BusinessEdge.aria-label.deleteRelation')}
              icon={<Trash2 size={12} />}
              onClick={actions?.remove}
            />
          </div>
        </div>
      </EdgeLabelRenderer>
    </g>
  );
}
const edgeTypes = { business: BusinessEdge };
const nodeTypes = { businessObject: ObjectCard, semantic: SemanticCard };
const isInput = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  Boolean(
    target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"],[role="grid"]'),
  );

export function ModelGraph({
  model,
  state,
  session,
  onReveal,
  onCreate,
  onDialog,
  onInspector,
  onJSON,
  readOnly,
  layout,
}: {
  model: ModelEntry;
  state: OntologyViewState;
  session: OntologySession;
  readOnly: boolean;
  onReveal: (target: string) => void;
  onCreate: (request: CreationRequest) => void;
  onDialog: (dialog: ModelDialog) => void;
  onInspector: () => void;
  onJSON: () => void;
  layout: ReturnType<typeof useModelLayout>;
}) {
  const locale = useCurrentLocale();
  const graph = useMemo(() => unifiedGraph(model), [model, locale]);
  useEffect(() => {
    const ids = new Set([
      ...graph.nodes.map((node) => node.id),
      ...graph.edges.map((edge) => edge.id),
    ]);
    const selected = state.selected.filter((id) => ids.has(id));
    if (selected.length !== state.selected.length) session.update({ selected });
  }, [graph, state.selected, session]);
  const [picker, setPicker] = useState<{
    at: { x: number; y: number };
    position?: { x: number; y: number };
    object?: number;
    relationOnly?: boolean;
  }>();
  const closePicker = React.useCallback(() => setPicker(undefined), []);
  const [flow, setFlow] = useState<ReactFlowInstance<ModelNode>>();
  const [mode, setMode] = useState<'select' | 'pan'>('select');
  const [space, setSpace] = useState(false);
  const [snap, setSnap] = useState(true);
  const [scale, setScale] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<Error | string>('');
  const menuRef = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [nodes, setNodes] = useState<ModelNode[]>([]);
  const restoring = useRef(true);
  const restoreKey = useRef('');
  const currentLayer = useRef(state.layer);
  currentLayer.current = state.layer;
  const positions = state.positions;
  useEffect(() => {
    const next: ModelNode[] = graph.nodes
      .filter(
        (node) =>
          state.layer === 'all' ||
          node.data.collection === 'objects' ||
          node.data.collection === state.layer ||
          state.selected.includes(node.id),
      )
      .map((node, index) => {
        const object = node.data.entry;
        const objectNode = node.data.collection === 'objects';
        const key = positionKey(model, node.id);
        const semantics = objectNode ? objectSemantics(model, label(object.id)) : undefined;
        return {
          id: node.id,
          type: objectNode ? 'businessObject' : 'semantic',
          selected: state.selected.includes(node.id),
          position: positions[key] ??
            (objectNode ? positions[label(object.id)] : undefined) ?? {
              x: (index % 3) * 360,
              y: Math.floor(index / 3) * 400,
            },
          data: {
            entry: object,
            collection: node.data.collection,
            missing: missingDefinitionFields(node.data.collection, object, model),
            ...(objectNode
              ? {
                  object,
                  count: ontologyText('modelGraph.semanticCounts', {
                    actions: semantics!.actions.length,
                    lifecycles: semantics!.lifecycles.length,
                    policies: semantics!.policies.length,
                  }),
                  onField: (property: number) => onReveal(`${node.id}:properties:${property}`),
                  ...(!readOnly
                    ? {
                        onAdd: (event: React.MouseEvent) => {
                          event.stopPropagation();
                          setPicker({
                            at: { x: event.clientX, y: event.clientY },
                            object: Number(node.id.split(':')[1]),
                          });
                        },
                      }
                    : {}),
                  ...(state.selected.includes(node.id) &&
                  state.drawer?.object === Number(node.id.split(':')[1]) &&
                  state.drawer.property !== undefined
                    ? { highlight: state.drawer.property }
                    : {}),
                }
              : {}),
          },
        };
      });
    setNodes(next);
  }, [
    graph,
    model,
    positions,
    state.layer,
    state.selected,
    state.drawer,
    onReveal,
    readOnly,
    locale,
  ]);
  const fit = () => {
    void flow?.fitView({ padding: 0.18, maxZoom: 1, duration: 160 });
  };
  const center = (selection = false) => {
    const selectedNodes = new Set(state.selected);
    graph.edges
      .filter((edge) => state.selected.includes(edge.id))
      .forEach((edge) => {
        selectedNodes.add(edge.source);
        selectedNodes.add(edge.target);
      });
    const visible =
      flow?.getNodes().filter((node) => !selection || selectedNodes.has(node.id)) ?? [];
    if (!visible.length || !flow) return;
    const minX = Math.min(...visible.map((node) => node.position.x));
    const maxX = Math.max(
      ...visible.map((node) => node.position.x + (node.measured?.width ?? 280)),
    );
    const minY = Math.min(...visible.map((node) => node.position.y));
    const maxY = Math.max(
      ...visible.map((node) => node.position.y + (node.measured?.height ?? 120)),
    );
    void flow.setCenter((minX + maxX) / 2, (minY + maxY) / 2, {
      zoom: flow.getZoom(),
      duration: 160,
    });
  };
  useEffect(() => {
    if (!flow || !layout.loaded || !nodes.length) return;
    const key = state.layer;
    if (restoreKey.current === key) return;
    restoreKey.current = key;
    restoring.current = true;
    const viewport = session.get().viewports[key];
    const frame = requestAnimationFrame(() => {
      const result = viewport
        ? flow.setViewport(viewport)
        : flow.fitView({ padding: 0.18, maxZoom: 1 });
      void result.then(() => {
        restoring.current = false;
        setScale(flow.getZoom());
        session.update({ viewports: { ...session.get().viewports, [key]: flow.getViewport() } });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [flow, layout.loaded, state.layer, nodes.length, session]);
  useEffect(() => {
    if (!flow || !state.reveal || !nodes.length) return;
    const node = nodes.find(
      (item) => item.id === state.reveal!.target.split(':').slice(0, 2).join(':'),
    );
    if (!node) return;
    const frame = requestAnimationFrame(() => {
      const zoom = flow.getZoom();
      void flow
        .setCenter(node.position.x + 140, node.position.y + 80, {
          zoom,
          duration: 180,
        })
        .then(() => {
          if (session.get().reveal?.sequence === state.reveal?.sequence)
            session.update({ reveal: undefined });
        });
    });
    return () => cancelAnimationFrame(frame);
  }, [state.reveal, state.layer, flow, nodes.length, session]);
  useEffect(() => {
    const release = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpace(false);
    };
    const blur = () => setSpace(false);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blur);
    };
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(selectedDefinitions(model, state.selected), null, 2),
      );
      setError('');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new OntologyUiError('modelGraph.copy.cannotAccessClipboard'),
      );
    }
  };
  const paste = async () => {
    try {
      const fragment: unknown = JSON.parse(await navigator.clipboard.readText());
      if (
        !record(fragment) ||
        Object.keys(fragment).some(
          (key) => !['objects', 'links', 'actions', 'policies'].includes(key),
        ) ||
        ['objects', 'links', 'actions', 'policies'].some(
          (key) =>
            fragment[key] !== undefined &&
            (!Array.isArray(fragment[key]) || !fragment[key].every(record)),
        )
      )
        throw new OntologyUiError('modelGraph.paste.theClipboardMustContainADefinitionFragmentFor');
      onDialog({ kind: 'paste', fragment });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new OntologyUiError('modelGraph.paste.cannotReadClipboard'),
      );
    }
  };
  const arrange = (horizontal: boolean) => {
    const next = { ...session.get().positions };
    const ranks: Record<string, number> = { objects: 0, actions: 1, policies: 2 };
    const offsets: Record<number, number> = {};
    graph.nodes.forEach((node, index) => {
      const rank = horizontal ? (ranks[node.data.collection] ?? 0) : index % 3;
      const y = offsets[rank] ?? 0;
      next[positionKey(model, node.id)] = { x: rank * 370, y };
      offsets[rank] =
        y +
        180 +
        (node.data.collection === 'objects' ? rows(node.data.entry.properties).length * 28 : 0);
    });
    layout.changed({ positions: next });
    requestAnimationFrame(() => requestAnimationFrame(fit));
  };
  const locked = readOnly;
  const disabledReason = readOnly
    ? ontologyText('modelGraph.disabledReason.thisModelIsReadOnly')
    : '';
  const create = (request: CreationRequest) => {
    const bounds = root.current?.querySelector('.ontology-flow')?.getBoundingClientRect();
    const position =
      request.position ??
      picker?.position ??
      (bounds && flow
        ? flow.screenToFlowPosition({
            x: bounds.left + bounds.width / 2 - 140,
            y: bounds.top + bounds.height / 2 - 80,
          })
        : { x: 0, y: 0 });
    layout.touch();
    onCreate({ ...request, position });
    layout.changed({});
  };
  const visibleIds = new Set(nodes.map((node) => node.id));
  return (
    <div
      className="ontology-model"
      ref={root}
      tabIndex={0}
      aria-label={ontologyText('modelGraph.ModelGraph.aria-label.ontologyCanvas')}
      onPointerDownCapture={() => {
        layout.touch();
        if (!layout.loaded && flow) {
          restoring.current = false;
          session.update({
            viewports: { ...session.get().viewports, [state.layer]: flow.getViewport() },
          });
        }
      }}
      onKeyDown={(event) => {
        if (isInput(event.target)) return;
        layout.touch();
        if (!layout.loaded) restoring.current = false;
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && key === 'c' && state.selected.length) {
          event.preventDefault();
          void copy();
        } else if ((event.ctrlKey || event.metaKey) && key === 'v' && !locked) {
          event.preventDefault();
          void paste();
        } else if (event.ctrlKey || event.metaKey || event.altKey) return;
        else if ((key === 'delete' || key === 'backspace') && !locked && state.selected.length) {
          event.preventDefault();
          onDialog({ kind: 'delete', targets: state.selected });
        } else if (key === 'v') setMode('select');
        else if (key === 'h') setMode('pan');
        else if (key === ' ') {
          event.preventDefault();
          setSpace(true);
        } else if (key === 'escape') {
          session.update({ drawer: undefined, selected: [] });
        } else if (event.shiftKey && event.code === 'Digit1') {
          event.preventDefault();
          fit();
        } else if (event.shiftKey && event.code === 'Digit2') {
          event.preventDefault();
          center();
        } else if (event.shiftKey && event.code === 'Digit3') {
          event.preventDefault();
          center(true);
        }
      }}
    >
      <div
        className="ontology-toolbar"
        role="toolbar"
        aria-label={ontologyText('modelGraph.ModelGraph.aria-label.modelToolbar')}
      >
        <Button
          size="small"
          disabled={locked}
          icon={<Plus size={14} />}
          onClick={(event) =>
            setPicker({
              at: {
                x: event.currentTarget.getBoundingClientRect().left,
                y: event.currentTarget.getBoundingClientRect().bottom + 4,
              },
              ...(state.selected[0]?.startsWith('objects:')
                ? { object: Number(state.selected[0].split(':')[1]) }
                : {}),
            })
          }
        >
          {ontologyText('modelGraph.ModelGraph.add')}
        </Button>
        <AutoComplete
          className="ontology-search"
          aria-label={ontologyText('modelGraph.ModelGraph.aria-label.findAnObjectOrProperty')}
          value={state.search}
          onChange={(search) => session.update({ search })}
          options={searchModel(model, state.search).map((result) => ({
            value: result.target,
            label: (
              <span>
                <small>{result.kind}</small> {result.label}
              </span>
            ),
          }))}
          onSelect={(target) => {
            const query = state.search;
            onReveal(target);
            session.update({ search: query });
          }}
        >
          <Input
            size="small"
            prefix={<Search size={13} />}
            placeholder={ontologyText(
              'modelGraph.ModelGraph.placeholder.searchObjectsFieldsActionsAndPermissions',
            )}
            aria-label={ontologyText('modelGraph.ModelGraph.aria-label.findAnObjectOrProperty')}
          />
        </AutoComplete>
        <Select
          size="small"
          className="ontology-layer-filter"
          aria-label={ontologyText('modelGraph.ModelGraph.aria-label.semanticLayer')}
          value={state.layer}
          onChange={(layer) => session.update({ layer })}
          options={[
            {
              value: 'all',
              get label() {
                return ontologyText('modelGraph.ModelGraph.options.label.allTypes');
              },
            },
            {
              value: 'objects',
              get label() {
                return ontologyText('modelGraph.ModelGraph.options.label.objectsAndRelations');
              },
            },
            {
              value: 'actions',
              get label() {
                return ontologyText('modelGraph.ModelGraph.options.label.businessActions');
              },
            },
            {
              value: 'policies',
              get label() {
                return ontologyText('modelGraph.ModelGraph.options.label.permissionLinks');
              },
            },
          ]}
        />
        <Tooltip title={ontologyText('modelGraph.ModelGraph.title.openPropertiesPanel')}>
          <Button
            size="small"
            aria-label={ontologyText('modelGraph.ModelGraph.aria-label.openPropertiesPanel')}
            icon={<SlidersHorizontal size={14} />}
            onClick={onInspector}
          />
        </Tooltip>
        <Dropdown
          menu={{
            items: [
              {
                key: 'copy',
                get label() {
                  return ontologyText(
                    'modelGraph.ModelGraph.menu.items.label.copySelectedDefinitions',
                  );
                },
                disabled: !state.selected.length,
                onClick: () => {
                  void copy();
                },
              },
              {
                key: 'paste',
                get label() {
                  return ontologyText('modelGraph.ModelGraph.menu.items.label.pasteDefinitions');
                },
                disabled: locked,
                onClick: () => {
                  void paste();
                },
              },
              {
                key: 'delete',
                get label() {
                  return ontologyText(
                    'modelGraph.ModelGraph.menu.items.label.deleteSelectedDefinitions',
                  );
                },
                danger: true,
                disabled: locked || !state.selected.length,
                onClick: () => onDialog({ kind: 'delete', targets: state.selected }),
              },
              { type: 'divider' },
              {
                key: 'layout',
                get label() {
                  return ontologyText(
                    'modelGraph.ModelGraph.menu.items.label.automaticHorizontalLayout',
                  );
                },
                onClick: () => arrange(true),
              },
              {
                key: 'reset',
                get label() {
                  return ontologyText('modelGraph.ModelGraph.menu.items.label.resetLayout');
                },
                onClick: () => arrange(false),
              },
              {
                key: 'snap',
                label: ontologyText('modelGraph.snapLabel', { mark: snap ? '✓ ' : '' }),
                onClick: () => setSnap((value) => !value),
              },
              {
                key: 'json',
                get label() {
                  return ontologyText('modelGraph.ModelGraph.menu.items.label.advancedRulesJson');
                },
                onClick: onJSON,
              },
            ],
          }}
          trigger={['click']}
        >
          <Button
            size="small"
            aria-label={ontologyText('modelGraph.ModelGraph.aria-label.moreActions')}
            icon={<Ellipsis size={16} />}
          />
        </Dropdown>
      </div>
      {picker && (
        <CreationPicker
          model={model}
          at={picker.at}
          object={picker.object}
          relationOnly={picker.relationOnly}
          onCreate={create}
          onClose={closePicker}
        />
      )}
      {state.layer !== 'all' &&
        nodes.some(
          (node) => node.data.collection !== 'objects' && node.data.collection !== state.layer,
        ) && (
          <div className="ontology-layer-notice">
            {ontologyText('modelGraph.ModelGraph.theSelectedElementIsTemporarilyVisibleTheCurrent')}
          </div>
        )}
      {(error || layout.error) && (
        <Alert
          type="error"
          showIcon
          title={ontologyErrorText(error || layout.error)}
          closable
          onClose={() => setError('')}
          action={
            layout.error ? (
              <Button size="small" onClick={layout.save}>
                {ontologyText('modelGraph.ModelGraph.action.retrySavingLayout')}
              </Button>
            ) : undefined
          }
        />
      )}
      {disabledReason && (
        <div className="ontology-layer-notice" role="status">
          {disabledReason}
        </div>
      )}
      <div
        className="ontology-flow"
        onPointerDown={() => root.current?.focus({ preventScroll: true })}
      >
        <ReactFlow<ModelNode>
          nodes={nodes}
          edges={graph.edges
            .filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target))
            .map((edge) => ({
              ...edge,
              ...(edge.id.startsWith('links:')
                ? {
                    type: 'business',
                    data: {
                      readOnly,
                      edit: () => onReveal(edge.id),
                      locate: () => {
                        void flow?.fitView({
                          nodes: [{ id: edge.source }, { id: edge.target }],
                          maxZoom: flow.getZoom(),
                          padding: 0.2,
                        });
                      },
                      remove: () => onDialog({ kind: 'delete', targets: [edge.id] }),
                    },
                  }
                : {}),
              selected: state.selected.includes(edge.id),
              markerEnd: { type: MarkerType.ArrowClosed },
              style: {
                strokeDasharray: edge.id.startsWith('links:')
                  ? undefined
                  : edge.id.includes(':policy')
                    ? '3 4'
                    : '7 4',
                stroke: state.selected.includes(edge.id)
                  ? 'var(--color-primary)'
                  : 'var(--text-secondary)',
              },
              labelStyle: { fill: 'var(--text-primary)', fontSize: 11 },
              labelBgStyle: { fill: 'var(--bg-panel)' },
            }))}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={(instance) => {
            restoreKey.current = '';
            setFlow(instance);
          }}
          onNodesChange={(changes) => {
            setNodes((previous) => applyNodeChanges(changes, previous));
            const selections = changes.filter((change) => change.type === 'select');
            if (selections.length) {
              const selected = new Set(session.get().selected);
              selections.forEach((change) => {
                if (change.selected) selected.add(change.id);
                else selected.delete(change.id);
              });
              if ([...selected].join('|') !== session.get().selected.join('|'))
                session.update({ selected: [...selected] });
            }
          }}
          onNodeClick={() => onInspector()}
          onEdgeClick={(_, edge) => {
            if (edge.id.startsWith('links:')) {
              session.update({ selected: [edge.id] });
              onInspector();
            }
          }}
          onPaneClick={() => session.update({ selected: [] })}
          onNodeDoubleClick={(_, node) => {
            if (node.id.startsWith('objects:')) onReveal(`${node.id}:properties`);
          }}
          onNodeDragStop={(_, _node, dragged) => {
            const next = { ...session.get().positions };
            dragged.forEach((node) => {
              const id = positionKey(model, node.id);
              if (id) next[id] = node.position;
            });
            layout.changed({ positions: next });
          }}
          onConnect={(connection) => {
            if (locked) return;
            const from = graph.objects[Number(connection.source.split(':')[1])];
            const to = graph.objects[Number(connection.target.split(':')[1])];
            if (from && to)
              create({
                kind: 'relation',
                object: Number(connection.source.split(':')[1]),
                to: label(to.id),
              });
          }}
          onPaneContextMenu={(event) => {
            event.preventDefault();
            if (!locked && flow)
              setPicker({
                at: { x: event.clientX, y: event.clientY },
                position: flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }),
              });
          }}
          onConnectEnd={(event, connection) => {
            if (
              locked ||
              connection.isValid ||
              !connection.fromNode?.id.startsWith('objects:') ||
              connection.toNode
            )
              return;
            const point = 'changedTouches' in event ? event.changedTouches[0] : event;
            if (point && flow)
              setPicker({
                at: { x: point.clientX, y: point.clientY },
                position: flow.screenToFlowPosition({ x: point.clientX, y: point.clientY }),
                object: Number(connection.fromNode.id.split(':')[1]),
                relationOnly: true,
              });
          }}
          onDragOver={(event) => {
            if (!locked && event.dataTransfer.types.includes(creationMime)) {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={(event) => {
            const source = event.dataTransfer.getData(creationMime);
            if (!source || locked || !flow) return;
            event.preventDefault();
            try {
              const request: unknown = JSON.parse(source);
              if (record(request) && ['object', 'action', 'policy'].includes(label(request.kind)))
                create({
                  kind: request.kind as CreationRequest['kind'],
                  ...(typeof request.object === 'number' ? { object: request.object } : {}),
                  position: flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }),
                });
            } catch {
              setError(new OntologyUiError('modelGraph.ModelGraph.onDrop.invalidCreationDragData'));
            }
            setPicker(undefined);
          }}
          onMove={(event, viewport) => {
            if (event) restoring.current = false;
            setScale(viewport.zoom);
            if (!restoring.current)
              session.update({
                viewports: { ...session.get().viewports, [currentLayer.current]: viewport },
              });
          }}
          onMoveEnd={(_, viewport) => {
            if (!restoring.current)
              layout.changed({
                viewports: { ...session.get().viewports, [currentLayer.current]: viewport },
              });
          }}
          nodesDraggable={mode === 'select' && !space}
          nodesConnectable={!locked && mode === 'select' && !space}
          panOnDrag={mode === 'pan' || space ? true : [1, 2]}
          selectionOnDrag={mode === 'select' && !space}
          selectionMode={SelectionMode.Partial}
          multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
          deleteKeyCode={null}
          selectionKeyCode={null}
          panActivationKeyCode={null}
          snapToGrid={snap}
          snapGrid={[16, 16]}
          minZoom={0.15}
          maxZoom={2}
          fitView={false}
        >
          <Background gap={16} color="var(--border-ide)" />
        </ReactFlow>
        {!nodes.length && (
          <div className="ontology-empty">
            <Database size={32} />
            <strong>{ontologyText('modelGraph.ModelGraph.startBuildingABusinessModel')}</strong>
            <span>
              {ontologyText('modelGraph.ModelGraph.addObjectsThenDefineFieldsAndRelationsBetween')}
            </span>
            <Button type="primary" disabled={locked} onClick={() => create({ kind: 'object' })}>
              {ontologyText('modelGraph.ModelGraph.addObject')}
            </Button>
          </div>
        )}
        <CanvasToolRail
          activeTool={mode}
          spacePanActive={space}
          focusSelectionDisabled={!state.selected.length}
          onSelectTool={() => setMode('select')}
          onPanTool={() => setMode('pan')}
          onFit={fit}
          onCenter={() => center()}
          onFocusSelection={() => center(true)}
        />
        <CanvasZoomHud
          scale={scale}
          menuOpen={menuOpen}
          menuRef={menuRef}
          onZoomIn={() => {
            void flow?.zoomIn();
          }}
          onZoomOut={() => {
            void flow?.zoomOut();
          }}
          onToggleMenu={() => setMenuOpen((value) => !value)}
          onSelectScale={(zoom) => {
            void flow?.zoomTo(zoom);
            setMenuOpen(false);
          }}
          onFit={fit}
          showMinimap={false}
        />
        {layout.status && (
          <span className="ontology-layout-status" role="status">
            {layout.status}
          </span>
        )}
      </div>
    </div>
  );
}
