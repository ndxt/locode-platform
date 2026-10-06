import { i18n, useCurrentLocale } from '@shenbi/i18n';
import './i18n';
import React from 'react';
import type {
  FileContextPanelContribution,
  InspectorTabContribution,
  InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { SetterPanel } from '@shenbi/editor-plugin-setter';
import {
  getBuiltinContractForSurface,
  type ComponentContract,
  type SchemaNode,
} from '@shenbi/schema';
import { Braces, Code2, MousePointer2, Palette, Plus, SlidersHorizontal } from 'lucide-react';
import {
  insertReactPageComponent,
  patchReactPageSelectedChildren,
  patchReactPageSelectedEvents,
  patchReactPageSelectedProps,
  patchReactPageSelectedStyle,
  selectReactPageNode,
  subscribeReactPageFiles,
  useReactPageFileState,
} from './react-page-state';
import {
  findReactPageJsxNode,
  flattenReactPageJsxOutline,
  type ReactPageJsxNode,
} from './react-page-jsx';

const REACT_PAGE_COMPONENTS = [
  {
    type: 'Card',
    get label() {
      return i18n.t('palette.card', { ns: 'pluginReactPage' });
    },
  },
  {
    type: 'Button',
    get label() {
      return i18n.t('palette.button', { ns: 'pluginReactPage' });
    },
  },
  {
    type: 'Typography.Text',
    get label() {
      return i18n.t('palette.text', { ns: 'pluginReactPage' });
    },
  },
  {
    type: 'Space',
    get label() {
      return i18n.t('palette.space', { ns: 'pluginReactPage' });
    },
  },
  {
    type: 'Divider',
    get label() {
      return i18n.t('palette.divider', { ns: 'pluginReactPage' });
    },
  },
];

const COMMON_REACT_EVENT_NAMES = [
  'onClick',
  'onChange',
  'onSubmit',
  'onMouseEnter',
  'onMouseLeave',
];

function getFileId(context: InspectorTabRenderContext): string | undefined {
  return context.file?.type === 'react-page' ? context.file.id : undefined;
}

function createSchemaNodeFromJsx(node: ReactPageJsxNode): SchemaNode {
  const props = { ...node.props };
  delete props.style;
  for (const eventName of Object.keys(node.events)) {
    delete props[eventName];
  }
  return {
    id: node.id,
    component: node.tagName,
    props: props as NonNullable<SchemaNode['props']>,
    ...(node.style ? { style: node.style as SchemaNode['style'] } : {}),
    ...(node.textChildren ? { children: node.textChildren } : {}),
  };
}

function getContract(node: ReactPageJsxNode | undefined): ComponentContract | undefined {
  if (!node || node.tagName.toLowerCase() === node.tagName) {
    return undefined;
  }
  return getBuiltinContractForSurface('page', node.tagName);
}

function EmptyReactPagePanel({ children }: { children: React.ReactNode }) {
  return <div className="p-3 text-[12px] leading-5 text-text-secondary">{children}</div>;
}

function ReactPageOutlineNode({
  fileId,
  node,
  selectedNodeId,
  depth,
}: {
  fileId: string;
  node: ReactPageJsxNode;
  selectedNodeId?: string | undefined;
  depth: number;
}) {
  const selected = selectedNodeId === node.id;
  return (
    <div>
      <button
        type="button"
        className={`flex h-7 w-full items-center gap-1.5 rounded px-2 text-left text-[12px] ${
          selected ? 'bg-primary/10 text-primary' : 'text-text-primary hover:bg-bg-hover'
        }`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => selectReactPageNode(fileId, node.id)}
        title={`${node.tagName} (${node.line}:${node.column})`}
      >
        <Braces size={13} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{node.label}</span>
        <span className="shrink-0 font-mono text-[10px] text-text-muted">{node.line}</span>
      </button>
      {node.children.map((child) => (
        <ReactPageOutlineNode
          key={child.id}
          fileId={fileId}
          node={child}
          selectedNodeId={selectedNodeId}
          depth={depth + 1}
        />
      ))}
    </div>
  );
}

function ReactPageOutlinePanel({ fileId }: { fileId?: string | undefined }) {
  useCurrentLocale();
  const state = useReactPageFileState(fileId);
  if (!fileId || state.outline.length === 0) {
    return (
      <EmptyReactPagePanel>
        {i18n.t('outline.empty', { ns: 'pluginReactPage' })}
      </EmptyReactPagePanel>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-panel">
      <div className="shrink-0 border-b border-border-ide px-3 py-2 text-[12px] text-text-secondary">
        {i18n.t('outline.hint', { ns: 'pluginReactPage' })}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-1.5">
        {state.outline.map((node) => (
          <ReactPageOutlineNode
            key={node.id}
            fileId={fileId}
            node={node}
            selectedNodeId={state.selectedNodeId}
            depth={0}
          />
        ))}
      </div>
    </div>
  );
}

function ReactPageComponentsPanel({ fileId }: { fileId?: string | undefined }) {
  useCurrentLocale();
  const state = useReactPageFileState(fileId);
  const selected = findReactPageJsxNode(state.outline, state.selectedNodeId);
  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-panel">
      <div className="shrink-0 border-b border-border-ide px-3 py-2 text-[12px] leading-5 text-text-secondary">
        {i18n.t('palette.hint', { ns: 'pluginReactPage' })}
      </div>
      <div className="grid gap-1.5 p-2">
        {REACT_PAGE_COMPONENTS.map((item) => (
          <button
            key={item.type}
            type="button"
            className="flex h-8 items-center gap-2 rounded border border-border-ide bg-bg-canvas px-2 text-left text-[12px] text-text-primary hover:border-primary/60 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!fileId || !selected}
            onClick={() => insertReactPageComponent(fileId, item.type)}
          >
            <Plus size={13} className="text-primary" />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ReactPageContextPanel({ fileId }: { fileId?: string | undefined }) {
  useCurrentLocale();
  const state = useReactPageFileState(fileId);
  const selected = findReactPageJsxNode(state.outline, state.selectedNodeId);
  const flatNodes = flattenReactPageJsxOutline(state.outline);
  return (
    <div className="space-y-3 p-3 text-[12px] leading-5 text-text-primary">
      <section className="rounded border border-border-ide bg-bg-canvas p-2">
        <div className="mb-1 font-medium">
          {i18n.t('context.compileStatus', { ns: 'pluginReactPage' })}
        </div>
        <div className={state.compile?.ok ? 'text-green-500' : 'text-red-500'}>
          {state.compile
            ? state.compile.ok
              ? i18n.t('compiled', { ns: 'pluginReactPage' })
              : state.compile.error
            : i18n.t('context.waiting', { ns: 'pluginReactPage' })}
        </div>
      </section>
      <section className="rounded border border-border-ide bg-bg-canvas p-2">
        <div className="mb-1 font-medium">
          {i18n.t('context.structure', { ns: 'pluginReactPage' })}
        </div>
        <div>
          {i18n.t('context.elements', { ns: 'pluginReactPage' })}
          {flatNodes.length}
        </div>
        <div>
          {i18n.t('context.selection', { ns: 'pluginReactPage' })}
          {selected?.tagName ?? i18n.t('none', { ns: 'pluginReactPage' })}
        </div>
      </section>
      <section className="rounded border border-border-ide bg-bg-canvas p-2">
        <div className="mb-1 font-medium">
          {i18n.t('context.dependencies', { ns: 'pluginReactPage' })}
        </div>
        <div className="font-mono text-[11px] text-text-secondary">
          React / antd / icons / locode
        </div>
      </section>
    </div>
  );
}

function ReactPageRawSelection({ node }: { node: ReactPageJsxNode | undefined }) {
  useCurrentLocale();
  if (!node) {
    return (
      <EmptyReactPagePanel>
        {i18n.t('inspector.selectOutline', { ns: 'pluginReactPage' })}
      </EmptyReactPagePanel>
    );
  }
  return (
    <div className="space-y-3 p-3 text-[12px] leading-5 text-text-primary">
      <section className="rounded border border-border-ide bg-bg-canvas p-2">
        <div className="mb-1 font-medium">
          {i18n.t('inspector.element', { ns: 'pluginReactPage' })}
        </div>
        <div className="font-mono">{node.tagName}</div>
        <div className="text-text-secondary">
          {node.line}:{node.column}
        </div>
      </section>
      <section className="rounded border border-border-ide bg-bg-canvas p-2">
        <div className="mb-1 font-medium">
          {i18n.t('inspector.props', { ns: 'pluginReactPage' })}
        </div>
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-mono text-[11px]">
          {JSON.stringify(node.props, null, 2)}
        </pre>
      </section>
    </div>
  );
}

function ReactPagePropsInspector({ context }: { context: InspectorTabRenderContext }) {
  useCurrentLocale();
  const fileId = getFileId(context);
  const state = useReactPageFileState(fileId);
  const selected = findReactPageJsxNode(state.outline, state.selectedNodeId);
  const contract = getContract(selected);

  if (!selected) {
    return (
      <EmptyReactPagePanel>
        {i18n.t('inspector.selectOutline', { ns: 'pluginReactPage' })}
      </EmptyReactPagePanel>
    );
  }
  if (!contract) {
    return <ReactPageRawSelection node={selected} />;
  }

  return (
    <SetterPanel
      activeTab="props"
      selectedNode={createSchemaNodeFromJsx(selected)}
      contract={contract}
      onPatchProps={(patch) => patchReactPageSelectedProps(fileId, patch)}
      onPatchChildren={(children) => patchReactPageSelectedChildren(fileId, children)}
      {...(context.environment?.pluginContext
        ? { pluginContext: context.environment.pluginContext }
        : {})}
    />
  );
}

function ReactPageStyleInspector({ context }: { context: InspectorTabRenderContext }) {
  useCurrentLocale();
  const fileId = getFileId(context);
  const state = useReactPageFileState(fileId);
  const selected = findReactPageJsxNode(state.outline, state.selectedNodeId);
  const contract = getContract(selected);

  if (!selected) {
    return (
      <EmptyReactPagePanel>
        {i18n.t('inspector.selectOutline', { ns: 'pluginReactPage' })}
      </EmptyReactPagePanel>
    );
  }
  if (!contract) {
    return <ReactPageRawSelection node={selected} />;
  }

  return (
    <SetterPanel
      activeTab="style"
      selectedNode={createSchemaNodeFromJsx(selected)}
      contract={contract}
      onPatchProps={(patch) => patchReactPageSelectedProps(fileId, patch)}
      onPatchStyle={(patch) => patchReactPageSelectedStyle(fileId, patch)}
    />
  );
}

function ReactPageEventExpressionField({
  fileId,
  eventName,
  value,
  description,
}: {
  fileId?: string | undefined;
  eventName: string;
  value: string;
  description?: string | undefined;
}) {
  useCurrentLocale();
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => {
    setDraft(value);
  }, [eventName, value]);

  const commit = React.useCallback(() => {
    if (draft === value) {
      return;
    }
    patchReactPageSelectedEvents(fileId, { [eventName]: draft });
  }, [draft, eventName, fileId, value]);

  return (
    <section className="rounded border border-border-ide bg-bg-canvas p-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono text-[12px] text-text-primary">{eventName}</div>
          {description ? (
            <div className="truncate text-[11px] text-text-secondary" title={description}>
              {description}
            </div>
          ) : null}
        </div>
        {value ? (
          <button
            type="button"
            className="shrink-0 rounded border border-border-ide px-1.5 py-0.5 text-[10px] text-text-secondary hover:bg-bg-hover hover:text-text-primary"
            onClick={() => {
              setDraft('');
              patchReactPageSelectedEvents(fileId, { [eventName]: '' });
            }}
          >
            {i18n.t('events.clear', { ns: 'pluginReactPage' })}
          </button>
        ) : null}
      </div>
      <textarea
        aria-label={i18n.t('events.source', { ns: 'pluginReactPage', event: eventName })}
        value={draft}
        placeholder="() => {}"
        className="min-h-[76px] w-full resize-y rounded border border-border-ide bg-bg-panel px-2 py-1.5 font-mono text-[11px] leading-5 text-text-primary outline-none focus:border-primary/60"
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            commit();
          }
        }}
      />
    </section>
  );
}

function ReactPageEventsInspector({ context }: { context: InspectorTabRenderContext }) {
  useCurrentLocale();
  const fileId = getFileId(context);
  const state = useReactPageFileState(fileId);
  const selected = findReactPageJsxNode(state.outline, state.selectedNodeId);
  const contract = getContract(selected);

  if (!selected) {
    return (
      <EmptyReactPagePanel>
        {i18n.t('inspector.selectCanvas', { ns: 'pluginReactPage' })}
      </EmptyReactPagePanel>
    );
  }

  const eventNames = Array.from(
    new Set([
      ...Object.keys(contract?.events ?? {}),
      ...Object.keys(selected.events),
      ...COMMON_REACT_EVENT_NAMES,
    ]),
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-panel">
      <div className="shrink-0 border-b border-border-ide px-3 py-2 text-[12px] leading-5 text-text-secondary">
        {i18n.t('events.hint', { ns: 'pluginReactPage' })}
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
        {eventNames.map((eventName) => (
          <ReactPageEventExpressionField
            key={eventName}
            fileId={fileId}
            eventName={eventName}
            value={
              selected.eventAttributes[eventName]?.expressionText ??
              selected.events[eventName] ??
              ''
            }
            description={contract?.events?.[eventName]?.description}
          />
        ))}
      </div>
    </div>
  );
}

function ReactPageSourceInspector({ context }: { context: InspectorTabRenderContext }) {
  useCurrentLocale();
  const fileId = getFileId(context);
  const state = useReactPageFileState(fileId);
  const selected = findReactPageJsxNode(state.outline, state.selectedNodeId);
  if (!selected) {
    return (
      <EmptyReactPagePanel>
        {i18n.t('inspector.selectOutline', { ns: 'pluginReactPage' })}
      </EmptyReactPagePanel>
    );
  }
  const sourceSlice = state.source.slice(selected.start, selected.end);
  return (
    <div className="flex h-full min-h-0 flex-col p-3 text-[12px]">
      <div className="mb-2 flex items-center gap-2 text-text-secondary">
        <Code2 size={14} />
        <span>
          {i18n.t('sourcePosition', {
            ns: 'pluginReactPage',
            tag: selected.tagName,
            line: selected.line,
            column: selected.column,
          })}
        </span>
      </div>
      <pre className="min-h-0 flex-1 overflow-auto rounded border border-border-ide bg-bg-canvas p-2 font-mono text-[11px] leading-5 text-text-primary">
        {sourceSlice}
      </pre>
    </div>
  );
}

export function createReactPageFileContextPanels(): FileContextPanelContribution[] {
  return [
    {
      id: 'react-page.components',
      get label() {
        return i18n.t('tabs.components', { ns: 'pluginReactPage' });
      },
      fileTypes: ['react-page'],
      defaultActive: true,
      order: 10,
      render: (context) => <ReactPageComponentsPanel fileId={context.file?.id} />,
    },
    {
      id: 'react-page.outline',
      get label() {
        return i18n.t('tabs.outline', { ns: 'pluginReactPage' });
      },
      fileTypes: ['react-page'],
      order: 20,
      render: (context) => <ReactPageOutlinePanel fileId={context.file?.id} />,
    },
    {
      id: 'react-page.context',
      get label() {
        return i18n.t('tabs.context', { ns: 'pluginReactPage' });
      },
      fileTypes: ['react-page'],
      order: 30,
      render: (context) => <ReactPageContextPanel fileId={context.file?.id} />,
    },
  ];
}

export function createReactPageInspectorTabs(): InspectorTabContribution[] {
  return [
    {
      id: 'react-page.props',
      get label() {
        return i18n.t('tabs.props', { ns: 'pluginReactPage' });
      },
      icon: SlidersHorizontal,
      fileTypes: ['react-page'],
      order: 10,
      subscribe: subscribeReactPageFiles,
      render: (context) => <ReactPagePropsInspector context={context} />,
    },
    {
      id: 'react-page.style',
      get label() {
        return i18n.t('tabs.style', { ns: 'pluginReactPage' });
      },
      icon: Palette,
      fileTypes: ['react-page'],
      order: 20,
      subscribe: subscribeReactPageFiles,
      render: (context) => <ReactPageStyleInspector context={context} />,
    },
    {
      id: 'react-page.events',
      get label() {
        return i18n.t('tabs.events', { ns: 'pluginReactPage' });
      },
      icon: MousePointer2,
      fileTypes: ['react-page'],
      order: 30,
      subscribe: subscribeReactPageFiles,
      render: (context) => <ReactPageEventsInspector context={context} />,
    },
    {
      id: 'react-page.source',
      get label() {
        return i18n.t('tabs.source', { ns: 'pluginReactPage' });
      },
      icon: Code2,
      fileTypes: ['react-page'],
      order: 40,
      subscribe: subscribeReactPageFiles,
      render: (context) => <ReactPageSourceInspector context={context} />,
    },
  ];
}
