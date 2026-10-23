import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { Bot } from 'lucide-react';
import { AppShell } from '@shenbi/editor-ui';
import type { FileTabState, FileContent } from '@shenbi/editor-core';
import { defineEditorPlugin, type PluginBackendService } from '@shenbi/editor-plugin-api';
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
      target: 'outboundRequest',
      displayName: '提交审批',
      description: '提交当前出库申请',
      preconditions: [{ expression: 'status == "draft"', message: '必须处于草稿状态' }],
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
      states: [
        { id: 'draft', label: '草稿' },
        { id: 'submitted', label: '待审批' },
      ],
      transitions: [{ from: ['draft'], to: 'submitted', action: 'submit' }],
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
// Only the validation acceptance cases opt into this intercepted, isolated transport.
// This URL never reaches native application APIs or real business data.
const validationBackend: PluginBackendService = {
  applicationId: 'inventory',
  topUnit: 'e2e',
  userCode: 'fixture',
  captureProjectGeneration: () => '7',
  request: async <T,>(path: string, options?: { method?: string; body?: unknown }) => {
    const response = await fetch(`/__ontology-fixture__${path}`, {
      method: options?.method ?? 'GET',
      headers: { 'Content-Type': 'application/json' },
      ...(options?.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    if (!response.ok) throw new Error('Isolated validation transport unavailable');
    return response.json() as Promise<T>;
  },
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
function Fixture() {
  const [tabs, setTabs] = useState(initialTabs);
  const [active, setActive] = useState('ontology');
  const [version, setVersion] = useState(0);
  const [readOnly, setReadOnly] = useState(false);
  const [status, setStatus] = useState('隔离测试数据');
  const documents = useRef<Record<string, FileContent>>({
    ontology: structuredClone(model),
    'ontology-2': { ...structuredClone(model), scope: { ...model.scope, moduleId: 'secondary' } },
    database: er,
    api,
  });
  const savedDocuments = useRef(structuredClone(documents.current));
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
          filesystem: {
            listTree: async () =>
              tabs
                .filter((tab) => tab.fileType === 'ontology')
                .map((tab) => ({
                  id: tab.fileId,
                  name: tab.fileName,
                  type: 'file' as const,
                  fileType: 'ontology',
                  path: tab.fileName,
                })),
            readFile: async (id) => documents.current[id] as Record<string, unknown>,
            createFile: async () => {
              throw new Error('验收文件仅在内存维护');
            },
            writeFile: async () => {
              throw new Error('验收不写远端文件');
            },
            deleteFile: async () => {
              throw new Error('验收不删除远端文件');
            },
          },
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
