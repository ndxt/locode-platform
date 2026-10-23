import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createRoot } from 'react-dom/client';
import { Button, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { Bot } from 'lucide-react';
import { AppShell } from '@shenbi/editor-ui';
import { validateOntologySources } from '@shenbi/schema/ontology';
import type { FileTabState, FileContent } from '@shenbi/editor-core';
import {
  defineEditorPlugin,
  type PluginBackendService,
  type PluginFileSystemService,
} from '@shenbi/editor-plugin-api';
import { createOntologyStudioPlugin, OntologySessionStore } from '@shenbi/editor-plugin-ontology';
import { databaseErPlugin } from '@shenbi/editor-plugin-database-er';
import { createGatewayPlugin } from '@shenbi/editor-plugin-gateway';
import { createProjectVersionPlugin } from '@shenbi/editor-plugin-app-settings';
import { useWorkbenchAntdTheme } from './useWorkbenchAntdTheme';
import '../../../packages/editor-ui/src/styles/editor-ui.css';
import 'antd/dist/reset.css';
import './ontology-e2e.css';

const model = {
  $schema: 'locode.business-ontology/v1',
  ontologyId: 'inventory',
  displayName: '库存管理业务模型',
  description: '出库申请与明细的业务定义',
  scope: { topUnit: 'e2e', applicationId: 'inventory', moduleId: 'sales' },
  version: { number: 1, baseVersion: 0, state: 'draft' },
  valueTypes: [
    {
      id: 'approvalStatus',
      type: 'enum',
      values: [
        { id: 'draft', label: '草稿' },
        { id: 'submitted', label: '待审批' },
      ],
    },
  ],
  objects: [
    {
      id: 'outboundRequest',
      displayName: '出库申请单',
      description: '记录库存出库申请与审批状态',
      key: { properties: ['id'] },
      properties: [
        { id: 'id', displayName: '申请单号', type: 'string', required: true },
        { id: 'applicant', displayName: '申请人', type: 'string', required: true },
        { id: 'department', displayName: '申请部门', type: 'string' },
        { id: 'createdAt', displayName: '申请时间', type: 'datetime' },
        { id: 'status', displayName: '审批状态', type: 'enum', enumRef: 'approvalStatus' },
      ],
    },
    {
      id: 'outboundLine',
      displayName: '出库申请明细',
      key: { properties: ['id'] },
      properties: [
        { id: 'id', displayName: '明细主键', type: 'string', required: true },
        { id: 'requestId', displayName: '所属申请单', type: 'objectKey', required: true },
        { id: 'product', displayName: '产品名称', type: 'string', required: true },
        { id: 'specification', displayName: '规格', type: 'string' },
        {
          id: 'quantity',
          displayName: '申请数量',
          type: 'number',
          scale: 2,
          unit: '升',
          required: true,
          'x-custom': { preserved: true },
        },
        { id: 'unit', displayName: '计量单位', type: 'string' },
      ],
    },
  ],
  links: [
    {
      id: 'requestLines',
      displayName: '申请明细',
      from: 'outboundRequest',
      to: 'outboundLine',
      cardinality: 'one-to-many',
    },
  ],
  actions: [
    {
      id: 'submit',
      kind: 'command',
      target: 'outboundRequest',
      displayName: '提交审批',
      description: '提交当前出库申请，必须处于草稿状态',
      preconditions: [{ expression: 'status == "draft"' }],
      security: { policy: 'owner' },
    },
  ],
  policies: [
    {
      id: 'owner',
      object: 'outboundRequest',
      condition: 'applicant == currentUser',
      roles: ['applicant'],
    },
  ],
  lifecycles: [
    {
      id: 'approval',
      object: 'outboundRequest',
      stateProperty: 'status',
      initial: 'draft',
      states: ['draft', 'submitted'],
      transitions: [
        { id: 'submitForApproval', from: ['draft'], to: 'submitted', action: 'submit' },
      ],
    },
  ],
};
const er = {
  id: 'database',
  name: '库存数据库',
  databaseType: 'mysql',
  nodes: model.objects.map((object, index) => ({
    id: object.id,
    type: 'table',
    position: { x: 100 + index * 390, y: 100 },
    data: {
      tableName: object.id,
      tableLabelName: object.displayName,
      columns: object.properties.map((property) => ({
        name: property.id,
        label: property.displayName,
        type: property.type === 'number' ? 'DECIMAL' : 'VARCHAR',
        length: 64,
        isPrimaryKey: property.id === 'id',
        notNull: property.required ?? false,
      })),
    },
  })),
  edges: [],
  groups: [],
};
const api = {
  id: 'api',
  name: '出库审批接口',
  type: 'api-gateway',
  nodes: [
    { id: 'start-1', kind: 'start', label: '开始', position: { x: 180, y: 150 }, config: {} },
  ],
  edges: [],
};
const tab = (
  fileId: string,
  fileType: FileTabState['fileType'],
  fileName: string,
): FileTabState => ({
  kind: 'file',
  fileId,
  fileType,
  fileName,
  filePath: `/${fileId}.${fileType}.json`,
  isDirty: false,
});
const initialTabs = [
  tab('ontology', 'ontology', '库存本体论'),
  tab('ontology-2', 'ontology', '第二个模型'),
  tab('database', 'db', '库存 ER'),
  tab('api', 'api', '出库接口'),
];
// Every acceptance source lives in this in-memory workspace; no native business data is read.
const groupDocument = {
  'x-ontology-group': 'shared',
  scope: model.scope,
  objects: [{ id: 'external', displayName: '出库申请单', properties: [] }],
};
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
};
const reviewContent = (value: Record<string, unknown>) => {
  const copy = structuredClone(value);
  delete copy['x-design-review'];
  if (copy.version && typeof copy.version === 'object')
    delete (copy.version as Record<string, unknown>).state;
  return canonical(copy);
};
function AssistantFixture() {
  const [text, setText] = useState('验收会话保持不变');
  return (
    <div style={{ padding: 16 }}>
      <h3>AI Agents</h3>
      <textarea
        aria-label="AI 会话"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </div>
  );
}
type ObservationStore = { value: string; listeners: Set<() => void> };
function WorkspaceObservations({ store }: { store: ObservationStore }) {
  const subscribe = useCallback(
    (listener: () => void) => {
      store.listeners.add(listener);
      return () => {
        store.listeners.delete(listener);
      };
    },
    [store],
  );
  const snapshot = useCallback(() => store.value, [store]);
  const observations = useSyncExternalStore(subscribe, snapshot, snapshot);
  return <output data-testid="ontology-workspace-observations">{observations}</output>;
}
function Fixture() {
  const [tabs, setTabs] = useState(initialTabs);
  const [active, setActive] = useState('ontology');
  const [version, setVersion] = useState(0);
  const [readOnly, setReadOnly] = useState(false);
  const [status, setStatus] = useState('隔离测试数据');
  const [groupEnabled, setGroupEnabled] = useState(false);
  const [readFailure, setReadFailure] = useState(false);
  const fixtureOptions = useRef({ groupEnabled: false, readFailure: false });
  const reads = useRef<Record<string, number>>({});
  const backendRequests = useRef<string[]>([]);
  const observationStore = useMemo<ObservationStore>(
    () => ({ value: '{}', listeners: new Set() }),
    [],
  );
  const subscribers = useRef(new Set<() => void>());
  const observe = useCallback(() => {
    observationStore.value = JSON.stringify({
      reads: reads.current,
      backendRequests: backendRequests.current,
    });
    observationStore.listeners.forEach((listener) => listener());
  }, [observationStore]);
  const documents = useRef<Record<string, FileContent>>({
    ontology: structuredClone(model),
    'ontology-2': { ...structuredClone(model), scope: { ...model.scope, moduleId: 'secondary' } },
    external: groupDocument,
    database: er,
    api,
  });
  const savedDocuments = useRef(structuredClone(documents.current));
  const filesystem = useMemo<PluginFileSystemService>(
    () => ({
      listTree: async () => [
        ...initialTabs.map((item) => ({
          id: item.fileId,
          name: item.fileName,
          type: 'file' as const,
          fileType: item.fileType,
          path: item.filePath,
          remoteId: item.fileId === 'api' ? 'api-runtime' : item.fileId,
          remoteContentRevision: String(
            (savedDocuments.current[item.fileId] as { version?: { number?: number } })?.version
              ?.number ?? 1,
          ),
          syncStatus: 'synced',
        })),
        ...(fixtureOptions.current.groupEnabled
          ? [
              {
                id: 'external',
                name: '其他分组',
                type: 'file' as const,
                fileType: 'ontology',
                path: '/external.ontology.json',
                remoteId: 'external',
                remoteContentRevision: '1',
                syncStatus: 'synced',
              },
            ]
          : []),
      ],
      readFile: async (id) => {
        reads.current[id] = (reads.current[id] ?? 0) + 1;
        observe();
        if (fixtureOptions.current.readFailure && id === 'external')
          throw new Error('隔离工作区：分组正文读取失败');
        const value = savedDocuments.current[id];
        if (value === undefined) throw new Error('隔离工作区：文件不存在');
        return structuredClone(value) as string | Record<string, unknown>;
      },
      subscribe: (listener) => {
        subscribers.current.add(listener);
        return () => {
          subscribers.current.delete(listener);
        };
      },
      createFile: async () => {
        throw new Error('验收文件仅在内存维护');
      },
      writeFile: async () => {
        throw new Error('验收不写远端文件');
      },
      deleteFile: async () => {
        throw new Error('验收不删除远端文件');
      },
    }),
    [observe],
  );
  const validationBackend = useMemo<PluginBackendService>(
    () => ({
      applicationId: 'inventory',
      topUnit: 'e2e',
      userCode: 'fixture',
      captureProjectGeneration: () => '7',
      request: async <T,>(path: string, options?: { method?: string; body?: unknown }) => {
        backendRequests.current.push(path);
        observe();
        const rootId = path.endsWith('/secondary') ? 'ontology-2' : 'ontology';
        const includeGroup = rootId === 'ontology' && fixtureOptions.current.groupEnabled;
        const revisions = { '': 1, ...(includeGroup ? { shared: 1 } : {}) };
        if (path.includes('/draft/revisions/')) return revisions as T;
        if (path.includes('/draft/stage/')) {
          const body = options?.body as
            | { expectedRevisions?: unknown; expectedDefinition?: Record<string, unknown> }
            | undefined;
          const saved = validateOntologySources([
            { fileId: rootId, name: rootId, group: '', definition: savedDocuments.current[rootId] },
            ...(includeGroup
              ? [
                  {
                    fileId: 'external',
                    name: '其他分组',
                    group: 'shared',
                    definition: savedDocuments.current.external,
                  },
                ]
              : []),
          ]).definition;
          if (
            !body?.expectedDefinition ||
            canonical(body.expectedRevisions) !== canonical(revisions) ||
            reviewContent(body.expectedDefinition) !== reviewContent(saved)
          )
            throw new Error('ONT-VER-301 已检查正文与隔离保存内容不一致');
          return {
            reviewId: 'isolated-review',
            status: 'staged',
            contentHash: reviewContent(saved),
            draftRevisions: revisions,
          } as T;
        }
        throw new Error(`隔离验收禁止后台校验或额外请求：${path}`);
      },
    }),
    [observe],
  );
  const histories = useRef(
    new Map<string, { current: string; undoStack: string[]; redoStack: string[] }>(),
  );
  const open = useRef(new Set(initialTabs.map((item) => item.fileId)));
  const store = useMemo(() => new OntologySessionStore(() => open.current), []);
  useEffect(() => {
    open.current = new Set(tabs.map((item) => item.fileId));
    store.retainOpenFiles();
  }, [tabs, store]);
  const plugins = useMemo(
    () => [
      createOntologyStudioPlugin(store),
      databaseErPlugin,
      createGatewayPlugin(),
      createProjectVersionPlugin(),
      defineEditorPlugin({
        id: 'e2e.ai',
        name: '隔离 AI 面板',
        contributes: {
          auxiliaryPanels: [
            {
              id: 'e2e.ai.panel',
              label: 'AI Agents',
              defaultOpen: true,
              defaultWidth: 360,
              floatable: true,
              titleBarButton: { icon: Bot, title: 'AI Agents' },
              render: () => <AssistantFixture />,
            },
          ],
        },
      }),
    ],
    [store],
  );
  const dispatch = useRef<{ save: () => Promise<void>; undo: () => void; redo: () => void } | null>(
    null,
  );
  const getContent = useCallback((id: string) => documents.current[id], []);
  const changed = useCallback((id: string, value: FileContent) => {
    documents.current[id] = value;
    setVersion((previous) => previous + 1);
  }, []);
  const dirty = useCallback(
    (id: string, value: boolean) =>
      setTabs((previous) =>
        previous.map((item) =>
          item.fileId === id && item.isDirty !== value ? { ...item, isDirty: value } : item,
        ),
      ),
    [],
  );
  const saveCurrentFile = useCallback(async () => {
    await dispatch.current?.save();
    savedDocuments.current[active] = structuredClone(documents.current[active]!);
    subscribers.current.forEach((listener) => listener());
    dirty(active, false);
    setStatus('已保存隔离模型');
  }, [active, dirty]);
  const theme = useWorkbenchAntdTheme();
  return (
    <ConfigProvider locale={zhCN} theme={theme} button={{ autoInsertSpace: false }}>
      <div className="ontology-e2e-controls">
        <span>本体论交互验收</span>
        <select
          aria-label="验收主题"
          onChange={(event) => {
            document.documentElement.classList.remove(
              'theme-light',
              'theme-dark',
              'theme-cursor',
              'theme-webstorm-dark',
            );
            document.documentElement.classList.add(`theme-${event.target.value}`);
          }}
          defaultValue="light"
        >
          {['light', 'dark', 'cursor', 'webstorm-dark'].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={readOnly}
            onChange={(event) => setReadOnly(event.target.checked)}
          />
          只读验收
        </label>
        <Button size="small" onClick={() => dispatch.current?.undo()}>
          验收撤销
        </Button>
        <Button size="small" onClick={() => dispatch.current?.redo()}>
          验收重做
        </Button>
        <Button
          size="small"
          onClick={() => {
            void saveCurrentFile().catch((error) => setStatus(String(error)));
          }}
        >
          验收保存
        </Button>
        <span role="status">{status}</span>
        <details>
          <summary>验收工作区</summary>
          <label>
            <input
              type="checkbox"
              checked={groupEnabled}
              onChange={(event) => {
                const value = event.target.checked;
                setGroupEnabled(value);
                fixtureOptions.current.groupEnabled = value;
                subscribers.current.forEach((listener) => listener());
              }}
            />
            验收分组诊断
          </label>
          <label>
            <input
              type="checkbox"
              checked={readFailure}
              onChange={(event) => {
                const value = event.target.checked;
                setReadFailure(value);
                fixtureOptions.current.readFailure = value;
                subscribers.current.forEach((listener) => listener());
              }}
            />
            验收分组读取失败
          </label>
          <WorkspaceObservations store={observationStore} />
        </details>
        <Button
          size="small"
          onClick={() => {
            documents.current.ontology = structuredClone(savedDocuments.current.ontology!);
            histories.current.delete('ontology');
            setTabs((previous) =>
              previous.some((item) => item.fileId === 'ontology')
                ? previous
                : [...previous, tab('ontology', 'ontology', '库存本体论')],
            );
            setActive('ontology');
            setVersion((previous) => previous + 1);
          }}
        >
          验收重开已保存模型
        </Button>
      </div>
      <AppShell
        pluginContext={{
          ...(new URLSearchParams(window.location.search).has('validation')
            ? { backend: validationBackend }
            : {}),
          commands: {
            execute: async (id, payload) => {
              if (id === 'file.saveSchema') return saveCurrentFile();
              if (id === 'locode.admin.authorization.list')
                return [{ roleCode: 'applicant', roleName: '申请人' }];
              if (
                id === 'file.openSchema' &&
                payload &&
                typeof payload === 'object' &&
                'fileId' in payload
              )
                setActive(String(payload.fileId));
            },
          },
          filesystem,
        }}
        workspaceId="ontology-isolated-e2e"
        title="库存管理系统 · 编辑器对照验收"
        plugins={plugins}
        tabs={tabs}
        activeTabId={active}
        canvasReadOnly={readOnly}
        onActivateTab={setActive}
        onCloseTab={(id) => {
          setTabs((previous) => previous.filter((item) => item.fileId !== id));
          setActive('ontology-2');
        }}
        getRendererContent={getContent}
        rendererContentVersion={version}
        onCanvasDocumentSchemaChange={changed}
        onCanvasDocumentDirtyChange={dirty}
        getRendererHistory={(id) => histories.current.get(id)}
        setRendererHistory={(id, snapshot) => histories.current.set(id, snapshot)}
        onRendererDocumentDispatchChange={(value) => {
          dispatch.current = value;
        }}
      >
        <div />
      </AppShell>
    </ConfigProvider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
