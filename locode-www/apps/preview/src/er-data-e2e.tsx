// Dev-only fixture: the real ER canvas and data panel, backed exclusively by memory.
// This HTML entry is deliberately absent from vite.config.ts production inputs.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, theme as antdTheme } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';
import { ErConsoleFixture } from './er-console-fixture';
import { createDatabaseSchemaBundle } from '../../../packages/editor-plugins/database-er/src/adapters';
import { computePhysicalDrift } from '../../../packages/editor-plugins/database-er/src/compare';
import { useDatabaseErStore } from '../../../packages/editor-plugins/database-er/src/store';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import type {
  ColumnDef,
  DatabaseERDocument,
  DraftTableSnapshot,
} from '../../../packages/editor-plugins/database-er/src/types';

const FILE_ID = 'fixture-er-data-file';
const RESOURCE_ID = 'fixture-er-data-resource';
const delayMs = Math.max(0, Number(new URLSearchParams(location.search).get('delay') ?? 2000) || 0);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const customerColumns: ColumnDef[] = [
  {
    name: 'TENANT_CODE',
    propertyName: 'tenantCode',
    type: 'VARCHAR',
    length: 24,
    label: '租户代码',
    isPrimaryKey: true,
    notNull: true,
  },
  {
    name: 'CUSTOMER_ID',
    propertyName: 'customerId',
    type: 'VARCHAR',
    length: 24,
    label: '客户编号',
    isPrimaryKey: true,
    notNull: true,
  },
  {
    name: 'CUSTOMER_NAME',
    propertyName: 'customerName',
    type: 'VARCHAR',
    length: 80,
    label: '客户名称',
    notNull: true,
  },
  {
    name: 'BALANCE',
    propertyName: 'balance',
    type: 'DECIMAL',
    length: 16,
    scale: 2,
    label: '账户余额',
  },
  { name: 'JOIN_DATE', propertyName: 'joinDate', type: 'DATE', label: '登记日期' },
  { name: 'ENABLED', propertyName: 'enabled', type: 'BOOLEAN', label: '是否启用' },
  { name: '备注', propertyName: 'remark', type: 'VARCHAR', length: 200, label: '备注' },
  { name: 'PROFILE', propertyName: 'profile', type: 'JSON', label: '客户配置' },
];
const orderColumns: ColumnDef[] = [
  {
    name: 'ORDER_ID',
    propertyName: 'orderId',
    type: 'BIGINT',
    label: '订单主键',
    isPrimaryKey: true,
    autoIncrement: true,
    notNull: true,
  },
  {
    name: 'ORDER_NAME',
    propertyName: 'orderName',
    type: 'VARCHAR',
    length: 80,
    label: '订单名称',
    notNull: true,
  },
  {
    name: 'AMOUNT',
    propertyName: 'amount',
    type: 'DECIMAL',
    length: 18,
    scale: 2,
    label: '订单金额',
  },
  { name: 'CREATED_AT', propertyName: 'createdAt', type: 'DATETIME', label: '创建时间' },
  { name: 'NOTE', propertyName: 'note', type: 'VARCHAR', length: 200, label: '说明' },
];
const draftTables: DraftTableSnapshot[] = [
  {
    id: 'draft-customer-11',
    tableName: 'CUSTOMER_ACCOUNT',
    tableLabelName: '客户账户（蓝色·复合主键）',
    publishStatus: 'S',
    columns: customerColumns,
    position: { x: 70, y: 150 },
  },
  {
    id: 'draft-order-22',
    tableName: 'BIZ_ORDERS',
    tableLabelName: '业务订单（黄色·可编辑数据）',
    publishStatus: 'W',
    columns: orderColumns,
    position: { x: 610, y: 150 },
  },
];
const metadata = {
  id: RESOURCE_ID,
  name: '内存验收库',
  tables: draftTables.map((table, index) => ({
    ...table,
    id: index === 0 ? 'metadata-customer-901' : 'metadata-order-902',
    tableName: table.tableName.toUpperCase(),
    columns: table.columns.map((column) =>
      index === 1 && column.name === 'AMOUNT' ? { ...column, scale: 4 } : { ...column },
    ),
  })),
};
const physical = {
  ...metadata,
  tables: metadata.tables.map((table) => ({ ...table, id: `physical-${table.id}` })),
};
const bundle = createDatabaseSchemaBundle({
  draft: { id: RESOURCE_ID, name: '内存草稿', tables: draftTables },
  metadata,
  physical,
  physicalDrift: computePhysicalDrift(metadata, physical),
});
const cachedBundle = structuredClone(bundle);
if (new URLSearchParams(location.search).get('stale') === '1') {
  cachedBundle.metadata.tables.forEach((table) => {
    table.id = `stale-${table.id}`;
  });
}
const initialDocument: DatabaseERDocument = {
  id: FILE_ID,
  name: '数据库数据操作验收',
  databaseType: 'mysql',
  groups: [],
  edges: [],
  locodeResource: {
    applicationId: 'fixture-app',
    serviceId: RESOURCE_ID,
    moduleId: 'fixture-module',
    serviceName: '内存验收库',
  },
  nodes: draftTables.map((table, index) => ({
    id: `canvas-node-${index + 1}`,
    type: 'table',
    position: table.position ?? { x: 0, y: 0 },
    data: {
      tableName: table.tableName,
      tableLabelName: table.tableLabelName,
      columns: table.columns,
    },
  })),
  viewport: { x: 0, y: 0, zoom: 0.82 },
};
type Row = Record<string, unknown>;
function freshRows(): Record<string, Row[]> {
  return {
    'metadata-customer-901': Array.from({ length: 45 }, (_, index) => ({
      tenantCode: index % 2 === 0 ? '江苏' : '浙江',
      customerId: `C${String(index + 1).padStart(3, '0')}`,
      customerName: ['南京星河有限公司', '苏州山水商贸', '杭州远航科技'][index % 3],
      balance: `${1200 + index * 31}.50`,
      joinDate: '2026-09-22',
      enabled: index % 3 !== 0,
      remark: index % 2 === 0 ? null : '中文字段内容，可修改为 NULL 或空字符串',
      profile: '{"region":"华东","externalId":9007199254740993}',
    })),
    'metadata-order-902': Array.from({ length: 26 }, (_, index) => ({
      orderId: String(1001 + index),
      orderName: `采购订单 ${index + 1}`,
      amount: `${99 + index}.2500`,
      createdAt: '2026-09-22 10:30:00',
      note: index % 2 ? null : '黄色表仍可维护元数据对应的记录',
    })),
  };
}
function clearCanvasStore() {
  useDatabaseErStore.setState({
    activeDatabaseId: undefined,
    documentsByFileId: {},
    selectedGroupByFileId: {},
    compareResultsByFileId: {},
    comparePanelOpenByFileId: {},
    compareFiltersByFileId: {},
    focusedCompareTableByFileId: {},
  });
}
function filterRows(rows: Row[], filters: Record<string, unknown>): Row[] {
  return rows.filter((row) =>
    Object.entries(filters).every(([key, value]) => {
      const match = /^(.*?)(?:\[(.*?)\])?$/.exec(key);
      const suffix = /_(lk|nv|nn)$/.exec(key);
      const field = suffix ? key.slice(0, -3) : (match?.[1] ?? key);
      const operator = suffix
        ? { lk: 'like', nv: 'null', nn: 'notNull' }[suffix[1]! as 'lk' | 'nv' | 'nn']
        : (match?.[2] ?? 'eq');
      const current = row[field];
      if (operator === 'isNull' || operator === 'null') return current === null;
      if (operator === 'notNull') return current !== null && current !== undefined;
      if (operator === 'like')
        return String(current ?? '').includes(String(value).replaceAll('%', ''));
      if (operator === 'gt') return Number(current) > Number(value);
      if (operator === 'lt') return Number(current) < Number(value);
      if (operator === 'ge') return Number(current) >= Number(value);
      if (operator === 'le') return Number(current) <= Number(value);
      return String(current ?? '') === String(value);
    }),
  );
}

function Fixture() {
  const [dark, setDark] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [notice, setNotice] = useState(
    '点击表标题打开控制台设计，在“表数据”中验证查询、新增、编辑和删除。',
  );
  const [lastRequest, setLastRequest] = useState('尚未发起命令');
  const [mutations, setMutations] = useState<
    { command: string; payload: Record<string, unknown> }[]
  >([]);
  const mutationCount = useRef(0);
  const failNext = useRef(new URLSearchParams(location.search).get('fail') === '1');
  const rows = useRef(freshRows());
  useEffect(() => {
    document.documentElement.classList.toggle('theme-dark', dark);
    document.documentElement.classList.toggle('theme-light', !dark);
  }, [dark]);
  const context = useMemo(
    () =>
      ({
        file: { id: FILE_ID, name: initialDocument.name, type: 'db' },
        content: structuredClone(initialDocument),
        surface: {},
        environment: {
          pluginContext: {
            commands: {
              execute: async (command: string, raw?: unknown) => {
                const payload = (raw ?? {}) as Record<string, unknown>;
                if (command === 'locode.database.listFieldTypeLabels')
                  return { int: '整数', varchar: '文本', decimal: '小数' };
                setLastRequest(`${command}\n${JSON.stringify(payload, null, 2)}`);
                if (command === 'locode.database.openResourceDraft') {
                  await sleep(delayMs);
                  if (failNext.current) {
                    failNext.current = false;
                    throw new Error('模拟结构读取超时，请点击重试');
                  }
                  return {
                    resource: { serviceId: RESOURCE_ID, serviceName: '内存验收库' },
                    fileId: FILE_ID,
                    document: structuredClone(initialDocument),
                    schemaBundle: structuredClone(cachedBundle),
                    schemaBundleSource: 'module',
                  };
                }
                if (command === 'locode.database.enqueueDiffScan') {
                  await sleep(400);
                  return { status: 'success', message: '内存数据检查完成' };
                }
                if (command === 'locode.database.readCachedSchemaBundle')
                  return structuredClone(cachedBundle);
                if (command === 'locode.database.persistTableDesign') return undefined;
                if (command === 'locode.database.listResources')
                  return {
                    resources: [{ serviceId: RESOURCE_ID, serviceName: '内存验收库' }],
                  };
                if (command === 'locode.database.resolveTableDataSource') {
                  await sleep(200);
                  if (payload.resourceId !== RESOURCE_ID)
                    throw new Error('模拟后端：数据库资源身份不匹配');
                  return structuredClone(
                    metadata.tables.find(
                      (item) =>
                        item.tableName.toUpperCase() ===
                        String(payload.tableName ?? '')
                          .trim()
                          .toUpperCase(),
                    ) ?? null,
                  );
                }
                const tableId = String(payload.tableId ?? '');
                const table = metadata.tables.find((item) => item.id === tableId);
                if (!table || !rows.current[tableId])
                  throw new Error(`模拟后端拒绝非元数据表 ID：${tableId}`);
                await sleep(350);
                const data = rows.current[tableId]!;
                if (command === 'locode.database.readTableData') {
                  const pageNo = Number(payload.pageNo ?? 1),
                    pageSize = Number(payload.pageSize ?? 20);
                  const filtered = filterRows(
                    data,
                    (payload.filters ?? {}) as Record<string, unknown>,
                  );
                  return {
                    rows: structuredClone(
                      filtered.slice((pageNo - 1) * pageSize, pageNo * pageSize),
                    ),
                    pageNo,
                    pageSize,
                    total: filtered.length,
                  };
                }
                const values = (payload.values ?? {}) as Row;
                mutationCount.current += 1;
                setMutations((current) => [...current, { command, payload }]);
                if (
                  mutationCount.current ===
                  Number(new URLSearchParams(location.search).get('mutationFailure'))
                ) {
                  throw new Error('模拟字段校验失败');
                }
                const keyColumns = table.columns
                  .filter((column) => column.isPrimaryKey)
                  .map((column) => column.propertyName || column.name);
                if (command === 'locode.database.createTableData') {
                  const next: Row = Object.fromEntries(
                    table.columns.map((column) => [column.propertyName || column.name, null]),
                  );
                  Object.assign(next, values);
                  if (tableId === 'metadata-order-902')
                    next.orderId = String(
                      Math.max(1000, ...data.map((row) => Number(row.orderId))) + 1,
                    );
                  if (
                    keyColumns.some(
                      (key) => next[key] === null || next[key] === undefined || next[key] === '',
                    )
                  )
                    throw new Error('模拟后端：主键不能为空');
                  if (
                    data.some((row) =>
                      keyColumns.every((key) => String(row[key]) === String(next[key])),
                    )
                  )
                    throw new Error('模拟后端：主键重复');
                  data.push(next);
                  return structuredClone(next);
                }
                const primaryKey = (payload.primaryKey ?? {}) as Row;
                if (keyColumns.some((key) => primaryKey[key] === undefined))
                  throw new Error('模拟后端：必须提交完整主键');
                const index = data.findIndex((row) =>
                  keyColumns.every((key) => String(row[key]) === String(primaryKey[key])),
                );
                if (index < 0) throw new Error('记录不存在或已删除');
                if (command === 'locode.database.updateTableData') {
                  if (keyColumns.some((key) => Object.hasOwn(values, key)))
                    throw new Error('模拟后端：禁止修改主键');
                  data[index] = { ...data[index], ...values };
                  return { affectedRows: 1 };
                }
                if (command === 'locode.database.deleteTableData') {
                  data.splice(index, 1);
                  return { affectedRows: 1 };
                }
                throw new Error(`验收页不支持此操作：${command}`);
              },
            },
            notifications: { warning: setNotice, error: setNotice, success: setNotice },
          },
        },
        canvasHost: {
          selection: {},
          editing: {},
          overlay: {},
          interaction: { onRuntimeReady: () => {} },
        },
        document: {
          markDirty: () => {},
          replaceDocument: () => {},
          onSaveRequest: () => () => {},
          onUndoRequest: () => () => {},
          onRedoRequest: () => () => {},
          reportUndoRedoState: () => {},
        },
      }) as unknown as CanvasRendererRenderContext,
    [generation],
  );
  const reload = (fail: boolean) => {
    failNext.current = fail;
    clearCanvasStore();
    setGeneration((value) => value + 1);
    setNotice(
      fail
        ? '本次首次加载会失败，点击画布重试可恢复。'
        : '重新加载资源：等待两秒，内存业务记录保留。',
    );
  };
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{ algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm }}
    >
      <main
        style={{
          height: '100vh',
          display: 'flex',
          flexDirection: 'column',
          background: dark ? '#151923' : '#f5f7fb',
          color: dark ? '#e2e8f0' : '#1e293b',
        }}
      >
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            padding: '8px 12px',
            borderBottom: '1px solid #64748b55',
          }}
        >
          <strong>ER 隔离验收 · 内存数据</strong>
          <button type="button" onClick={() => setDark((value) => !value)}>
            {dark ? '切换浅色' : '切换深色'}
          </button>
          <button type="button" onClick={() => reload(false)}>
            重载（2 秒）
          </button>
          <button type="button" onClick={() => reload(true)}>
            模拟首次失败
          </button>
          <button
            type="button"
            onClick={() => {
              rows.current = freshRows();
              reload(false);
            }}
          >
            重置内存数据
          </button>
          <details>
            <summary>查看模拟请求</summary>
            <pre style={{ maxHeight: 160, overflow: 'auto', fontSize: 11 }}>{lastRequest}</pre>
            <pre
              data-testid="mutation-log"
              style={{ maxHeight: 100, overflow: 'auto', fontSize: 11 }}
            >
              {JSON.stringify(mutations)}
            </pre>
          </details>
        </header>
        <div role="status" style={{ padding: '5px 12px', fontSize: 12 }}>
          {notice}
        </div>
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <ErConsoleFixture key={generation} context={context} />
        </div>
      </main>
    </ConfigProvider>
  );
}

clearCanvasStore();
document.documentElement.classList.add('theme-light');
createRoot(document.getElementById('root')!).render(<Fixture />);
