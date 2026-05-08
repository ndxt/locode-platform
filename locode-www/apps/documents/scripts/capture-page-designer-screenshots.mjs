import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const scriptDir = path.dirname(__filename);
const documentsDir = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(documentsDir, '..', '..');
const screenshotsRoot = path.join(documentsDir, 'docs', 'public', 'screenshots');
const outputDir = path.join(screenshotsRoot, 'page-designer');

const host = process.env.PREVIEW_HOST ?? '127.0.0.1';
const port = Number(process.env.PREVIEW_PORT ?? '4173');
const baseUrl = `http://${host}:${port}`;
const projectId = 'local-docs-page-designer';
const fileId = 'docs-page-designer-main';
const now = 1_778_212_800_000;

const screenshotSpecs = {
  overview: { x: 0, y: 0, width: 1600, height: 1000 },
  topBar: { x: 0, y: 0, width: 1600, height: 120 },
  projectMenu: { x: 0, y: 0, width: 520, height: 480 },
  activityBar: { x: 0, y: 40, width: 76, height: 760 },
  fileTree: { x: 0, y: 40, width: 390, height: 540 },
  databaseSidebar: { x: 0, y: 40, width: 320, height: 560 },
  workbenchPanel: { x: 0, y: 40, width: 980, height: 720 },
  auxiliaryPanel: { x: 1130, y: 40, width: 470, height: 920 },
  consolePanel: { x: 540, y: 650, width: 1060, height: 350 },
  leftPanel: { x: 0, y: 74, width: 760, height: 926 },
  canvasTools: { x: 300, y: 112, width: 1300, height: 888 },
  inspector: { x: 1110, y: 74, width: 490, height: 926 },
};

const demoSchema = {
  id: 'docs-page-designer-demo',
  name: '考勤申请审批列表',
  params: {
    departmentId: { type: 'string', description: '所属部门 ID' },
    status: { type: 'string', description: '审批状态' },
  },
  state: {
    applicant: { default: '' },
    selectedDepartment: { default: undefined },
    approvalStatus: { default: undefined },
    dateRange: { default: [] },
    loading: { default: false },
    selectedRowKeys: { default: [] },
    tableData: {
      default: [
        {
          id: 'REQ-2026-001',
          applicant: '张明',
          department: '研发部',
          type: '年假',
          range: '2026-05-11 至 2026-05-12',
          status: '待审批',
        },
        {
          id: 'REQ-2026-002',
          applicant: '李娜',
          department: '运营部',
          type: '调休',
          range: '2026-05-13 上午',
          status: '已通过',
        },
      ],
    },
    pagination: { default: { current: 1, pageSize: 10, total: 45 } },
    currentRecord: { default: null },
    drawerOpen: { default: false },
    modalOpen: { default: false },
  },
  computed: {
    hasSelection: {
      deps: ['state.selectedRowKeys'],
      expr: '{{state.selectedRowKeys.length > 0}}',
    },
  },
  methods: {
    searchApplications: {
      body: [
        { type: 'setState', key: 'loading', value: true },
        { type: 'fetch', datasource: 'approvalList' },
        { type: 'setState', key: 'loading', value: false },
      ],
    },
    resetFilters: {
      body: [
        { type: 'setState', key: 'applicant', value: '' },
        { type: 'setState', key: 'selectedDepartment', value: undefined },
        { type: 'setState', key: 'approvalStatus', value: undefined },
        { type: 'setState', key: 'dateRange', value: [] },
      ],
    },
    openCreateModal: {
      body: [
        { type: 'setState', key: 'modalOpen', value: true },
        { type: 'modal', id: 'createApplicationModal', open: true },
      ],
    },
    openDetailDrawer: {
      params: ['record'],
      body: [
        { type: 'setState', key: 'currentRecord', value: '{{params.record}}' },
        { type: 'setState', key: 'drawerOpen', value: true },
        { type: 'drawer', id: 'applicationDetailDrawer', open: true, payload: '{{params.record}}' },
      ],
    },
  },
  dataSources: {
    approvalList: {
      api: {
        method: 'GET',
        url: '/api/attendance/applications',
        params: {
          applicant: '{{state.applicant}}',
          departmentId: '{{state.selectedDepartment}}',
          status: '{{state.approvalStatus}}',
        },
      },
    },
  },
  effects: {
    onMounted: [{ type: 'callMethod', name: 'searchApplications' }],
  },
  routeSync: {
    query: ['departmentId', 'status'],
  },
  body: {
    component: 'Container',
    id: 'pageRoot',
    props: {
      direction: 'column',
      gap: 16,
      style: { padding: 32, background: '#f5f7fb', minHeight: 760 },
    },
    children: [
      {
        component: 'Card',
        id: 'heroCard',
        props: {
          style: { borderRadius: 16 },
        },
        children: [
          {
            component: 'Typography.Text',
            id: 'breadcrumbText',
            props: { type: 'secondary' },
            children: '首页 / 考勤管理 / 申请审批列表',
          },
          {
            component: 'Space',
            id: 'titleActions',
            props: { style: { width: '100%', justifyContent: 'space-between', marginTop: 16 } },
            children: [
              {
                component: 'Typography.Title',
                id: 'pageTitle',
                props: { level: 1, style: { margin: 0 } },
                children: '考勤申请审批列表',
              },
              {
                component: 'Button',
                id: 'createButton',
                props: { type: 'primary', size: 'large' },
                events: {
                  onClick: [{ type: 'callMethod', name: 'openCreateModal' }],
                },
                children: '新建申请',
              },
            ],
          },
        ],
      },
      {
        component: 'Card',
        id: 'filterCard',
        props: { title: '查询筛选' },
        children: [
          {
            component: 'Space',
            id: 'filterRowOne',
            props: { wrap: true, size: 16 },
            children: [
              {
                component: 'Input',
                id: 'applicantInput',
                props: {
                  placeholder: '请输入申请人姓名',
                  value: '{{state.applicant}}',
                  style: { width: 260 },
                },
              },
              {
                component: 'Select',
                id: 'departmentSelect',
                props: {
                  placeholder: '请选择部门',
                  value: '{{state.selectedDepartment}}',
                  style: { width: 240 },
                  options: [
                    { label: '研发部', value: 'rd' },
                    { label: '运营部', value: 'ops' },
                    { label: '人事部', value: 'hr' },
                  ],
                },
              },
              {
                component: 'Select',
                id: 'statusSelect',
                props: {
                  placeholder: '请选择状态',
                  value: '{{state.approvalStatus}}',
                  style: { width: 220 },
                  options: [
                    { label: '待审批', value: 'pending' },
                    { label: '已通过', value: 'approved' },
                    { label: '已拒绝', value: 'rejected' },
                  ],
                },
              },
              {
                component: 'Button',
                id: 'resetButton',
                events: { onClick: [{ type: 'callMethod', name: 'resetFilters' }] },
                children: '重置',
              },
              {
                component: 'Button',
                id: 'searchButton',
                props: { type: 'primary' },
                events: { onClick: [{ type: 'callMethod', name: 'searchApplications' }] },
                children: '查询',
              },
            ],
          },
        ],
      },
      {
        component: 'Card',
        id: 'tableCard',
        props: { title: '考勤申请列表' },
        children: [
          {
            component: 'Table',
            id: 'approvalTable',
            props: {
              rowKey: 'id',
              dataSource: '{{state.tableData}}',
              pagination: '{{state.pagination}}',
              columns: [
                { title: '申请单号', dataIndex: 'id', key: 'id' },
                { title: '申请人', dataIndex: 'applicant', key: 'applicant' },
                { title: '部门', dataIndex: 'department', key: 'department' },
                { title: '类型', dataIndex: 'type', key: 'type' },
                { title: '时间范围', dataIndex: 'range', key: 'range' },
                { title: '状态', dataIndex: 'status', key: 'status' },
              ],
            },
            events: {
              onRow: [
                {
                  type: 'callMethod',
                  name: 'openDetailDrawer',
                  params: { record: '{{record}}' },
                },
              ],
            },
          },
        ],
      },
    ],
  },
  dialogs: [
    {
      id: 'applicationDetailDrawer',
      component: 'Drawer',
      props: {
        open: '{{state.drawerOpen}}',
        title: '申请详情',
        width: 520,
      },
      children: [
        {
          component: 'Descriptions',
          id: 'detailDescriptions',
          props: { column: 1, bordered: true },
          children: [
            {
              component: 'Descriptions.Item',
              id: 'detailApplicant',
              props: { label: '申请人' },
              children: '{{dialogPayload?.applicant ?? "-"}}',
            },
            {
              component: 'Descriptions.Item',
              id: 'detailRange',
              props: { label: '时间范围' },
              children: '{{dialogPayload?.range ?? "-"}}',
            },
          ],
        },
      ],
    },
    {
      id: 'createApplicationModal',
      component: 'Modal',
      props: {
        open: '{{state.modalOpen}}',
        title: '新建考勤申请',
        width: 640,
      },
      children: [
        {
          component: 'Form',
          id: 'createApplicationForm',
          children: [
            {
              component: 'Input',
              id: 'modalReasonInput',
              props: { placeholder: '请输入申请原因' },
            },
          ],
        },
      ],
    },
  ],
};

async function waitForServer(url, timeoutMs = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Server is not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Preview dev server did not become ready: ${url}`);
}

async function ensurePreviewServer() {
  try {
    await waitForServer(baseUrl, 2000);
    console.log(`[screenshots] Reusing preview dev server at ${baseUrl}`);
    return undefined;
  } catch {
    console.log(`[screenshots] Starting @shenbi/preview dev server at ${baseUrl}`);
  }

  const child = spawn(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    ['--filter', '@shenbi/preview', 'dev', '--host', host, '--port', String(port), '--strictPort'],
    {
      cwd: repoRoot,
      env: { ...process.env, BROWSER: 'none' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  child.stdout.on('data', (chunk) => process.stdout.write(`[preview] ${chunk}`));
  child.stderr.on('data', (chunk) => process.stderr.write(`[preview] ${chunk}`));

  try {
    await waitForServer(baseUrl);
    return child;
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function seedProject(page) {
  const seedRoute = '**/__docs_seed__';
  await page.route(seedRoute, (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html><head><title>docs seed</title></head><body>seed</body></html>',
    });
  });
  await page.goto(`${baseUrl}/__docs_seed__`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(
    async ({
      demoSchema: schema,
      fileId: seededFileId,
      now: seededNow,
      projectId: seededProjectId,
    }) => {
      function openDatabase(name, version, upgrade) {
        return new Promise((resolve, reject) => {
          const request = indexedDB.open(name, version);
          request.onupgradeneeded = () => upgrade(request.result);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      }

      function completeTransaction(transaction) {
        return new Promise((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () =>
            reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
        });
      }

      const projects = [
        {
          id: seededProjectId,
          vfsProjectId: seededProjectId,
          projectName: '考勤管理系统',
          displayName: '考勤管理系统',
          applicationId: 'attendance-admin',
          createdAt: seededNow,
          lastOpenedAt: seededNow,
        },
        {
          id: 'local-docs-ai-agent',
          vfsProjectId: 'local-docs-ai-agent',
          projectName: '测试AI-Agent',
          displayName: '测试AI-Agent',
          applicationId: 'ai-agent-demo',
          createdAt: seededNow - 50_000,
          lastOpenedAt: seededNow - 50_000,
        },
        {
          id: 'local-docs-database-er',
          vfsProjectId: 'local-docs-database-er',
          projectName: '新增 Database ER',
          displayName: '新增 Database ER',
          createdAt: seededNow - 100_000,
          lastOpenedAt: seededNow - 100_000,
        },
      ];
      const project = projects[0];

      const nodes = [
        {
          id: 'docs-folder-leave',
          name: '请假/加班',
          type: 'directory',
          parentId: null,
          path: '/请假/加班',
          sortOrder: 1000,
        },
        {
          id: seededFileId,
          name: '我的申请',
          type: 'file',
          fileType: 'page',
          parentId: 'docs-folder-leave',
          path: '/请假/加班/我的申请.page.json',
          sortOrder: 1000,
          size: JSON.stringify(schema).length,
        },
        {
          id: 'docs-folder-hr',
          name: '人事相关',
          type: 'directory',
          parentId: null,
          path: '/人事相关',
          sortOrder: 2000,
        },
        {
          id: 'docs-page-monthly-attendance',
          name: '月度考勤明细统计',
          type: 'file',
          fileType: 'page',
          parentId: 'docs-folder-hr',
          path: '/人事相关/月度考勤明细统计.page.json',
          sortOrder: 1000,
          size: JSON.stringify(schema).length,
        },
        {
          id: 'docs-folder-calendar',
          name: '我的日历',
          type: 'directory',
          parentId: null,
          path: '/我的日历',
          sortOrder: 3000,
        },
        {
          id: 'docs-page-calendar-home',
          name: '日历首页',
          type: 'file',
          fileType: 'page',
          parentId: 'docs-folder-calendar',
          path: '/我的日历/日历首页.page.json',
          sortOrder: 1000,
          size: JSON.stringify(schema).length,
        },
        {
          id: 'docs-folder-api',
          name: '后台接口',
          type: 'directory',
          parentId: null,
          path: '/后台接口',
          sortOrder: 4000,
        },
        {
          id: 'docs-api-user-info',
          name: '获取用户信息',
          type: 'file',
          fileType: 'api',
          parentId: 'docs-folder-api',
          path: '/后台接口/获取用户信息.api.json',
          sortOrder: 1000,
          size: 300,
        },
        {
          id: 'docs-flow-approval',
          name: '考勤审批流程',
          type: 'file',
          fileType: 'flow',
          parentId: 'docs-folder-leave',
          path: '/请假/加班/考勤审批流程.flow.json',
          sortOrder: 2000,
          size: 300,
        },
      ];

      const pageFiles = ['docs-page-monthly-attendance', 'docs-page-calendar-home'];
      const apiDocument = {
        id: 'docs-api-user-info',
        name: '获取用户信息',
        type: 'api-gateway',
        nodes: [],
        edges: [],
      };
      const flowDocument = {
        id: 'docs-flow-approval',
        name: '考勤审批流程',
        type: 'workflow-flow',
        attrs: {
          flowName: '考勤审批流程',
          flowDesc: '考勤申请提交后的审批流程',
          expireOpt: 'O',
        },
        nodes: [
          {
            id: 'start-1',
            type: 'start',
            x: 120,
            y: 180,
            properties: { nodeName: '开始', nodeType: 'A', label: '开始' },
          },
          {
            id: 'approve-1',
            type: 'commonly',
            x: 360,
            y: 180,
            properties: {
              nodeName: '主管审批',
              nodeType: 'C',
              label: '交互操作',
              noticeType: 'N',
              optRunType: 'A',
              limitType: 'N',
              expireOpt: 'O',
            },
          },
          {
            id: 'end-1',
            type: 'end',
            x: 640,
            y: 180,
            properties: { nodeName: '结束', nodeType: 'F', label: '结束' },
          },
        ],
        edges: [
          {
            id: 'edge-start-approve',
            sourceNodeId: 'start-1',
            targetNodeId: 'approve-1',
            type: 'customLine',
            properties: {},
          },
          {
            id: 'edge-approve-end',
            sourceNodeId: 'approve-1',
            targetNodeId: 'end-1',
            type: 'customLine',
            properties: {},
          },
        ],
        variables: [
          { varName: 'applicantId', varType: 'S', varDesc: '申请人 ID', defaultValue: '' },
        ],
        stages: [
          {
            stageCode: 'approval',
            stageName: '主管审批',
            timeLimit: '2D',
            expireOpt: 'N',
            stageOrder: 10,
          },
        ],
        roles: [{ roleCode: 'dept_manager', roleName: '部门主管', roleOrder: 10 }],
        organizes: [{ roleCode: 'hr', roleName: '人事组织', roleOrder: 20 }],
      };

      const backendApplications = [
        {
          applicationId: 'attendance-admin',
          appName: '考勤管理系统',
          appType: '后台应用',
          appStatus: 'normal',
          createTime: '2026-05-01 10:00:00',
          lastUpdateTime: '2026-05-08 09:30:00',
        },
        {
          applicationId: 'ai-agent-demo',
          appName: '测试AI-Agent',
          appType: '后台应用',
          appStatus: 'normal',
          createTime: '2026-05-02 10:00:00',
          lastUpdateTime: '2026-05-07 09:30:00',
        },
        {
          applicationId: 'platform-app',
          appName: '乐扣平台应用',
          appType: '后台应用',
          appStatus: 'cloud',
          createTime: '2026-05-03 10:00:00',
          lastUpdateTime: '2026-05-06 09:30:00',
        },
      ];

      localStorage.setItem(
        'shenbi-docs-screenshot-backend-applications',
        JSON.stringify(backendApplications),
      );
      localStorage.setItem(
        'shenbi:workspace:shenbi-docs-screenshots:preferences:workbench',
        JSON.stringify({ theme: 'light', locale: 'zh-CN' }),
      );

      project.displayName = '考勤管理系统';
      project.projectName = '考勤管理系统';

      const activeProject = {
        ...project,
        lastOpenedAt: seededNow + 1,
      };

      const normalizedProjects = projects.map((entry) => ({
        ...entry,
        id: entry.id ?? entry.vfsProjectId,
      }));

      const seededProject = {
        ...activeProject,
        id: seededProjectId,
        vfsProjectId: seededProjectId,
      };

      const seedProjectRecord = {
        ...seededProject,
        displayName: '考勤管理系统',
      };

      const projectRecords = normalizedProjects.map((entry) =>
        entry.id === seededProjectId ? seedProjectRecord : entry,
      );

      const projectRecord = seedProjectRecord;

      const registryDb = await openDatabase('shenbi-project-registry', 1, (db) => {
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      });
      const registryTx = registryDb.transaction(['projects', 'meta'], 'readwrite');
      const projectStore = registryTx.objectStore('projects');
      projectStore.clear();
      for (const entry of projectRecords) {
        projectStore.put(entry);
      }
      registryTx.objectStore('meta').put({ key: 'active_project', value: projectRecord });
      await completeTransaction(registryTx);
      registryDb.close();

      const vfsDb = await openDatabase(`shenbi-vfs-${seededProjectId}`, 1, (db) => {
        if (!db.objectStoreNames.contains('fs_nodes')) {
          const nodeStore = db.createObjectStore('fs_nodes', { keyPath: 'id' });
          nodeStore.createIndex('by-parent', 'parentId', { unique: false });
          nodeStore.createIndex('by-path', 'path', { unique: true });
        }
        if (!db.objectStoreNames.contains('fs_content')) {
          db.createObjectStore('fs_content', { keyPath: 'fileId' });
        }
      });

      const vfsTx = vfsDb.transaction(['fs_nodes', 'fs_content'], 'readwrite');
      const nodeStore = vfsTx.objectStore('fs_nodes');
      const contentStore = vfsTx.objectStore('fs_content');
      nodeStore.clear();
      contentStore.clear();
      for (const node of nodes) {
        nodeStore.put({
          createdAt: seededNow,
          updatedAt: seededNow,
          ...node,
        });
      }
      contentStore.put({
        fileId: seededFileId,
        content: schema,
        updatedAt: seededNow,
      });
      for (const pageFileId of pageFiles) {
        contentStore.put({
          fileId: pageFileId,
          content: { ...schema, id: pageFileId },
          updatedAt: seededNow,
        });
      }
      contentStore.put({
        fileId: 'docs-api-user-info',
        content: apiDocument,
        updatedAt: seededNow,
      });
      contentStore.put({
        fileId: 'docs-flow-approval',
        content: flowDocument,
        updatedAt: seededNow,
      });
      await completeTransaction(vfsTx);
      vfsDb.close();
    },
    { demoSchema, fileId, now, projectId },
  );
  await page.unroute(seedRoute);
}

async function installScreenshotAppRoute(page) {
  await page.route('**/__docs_screenshot__*', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: [
        '<!doctype html>',
        '<html lang="zh-CN">',
        '<head>',
        '<meta charset="UTF-8" />',
        '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        '<title>Locode docs screenshots</title>',
        '<script type="module">',
        'import RefreshRuntime from "/@react-refresh";',
        'RefreshRuntime.injectIntoGlobalHook(window);',
        'window.$RefreshReg$ = () => {};',
        'window.$RefreshSig$ = () => (type) => type;',
        'window.__vite_plugin_react_preamble_installed__ = true;',
        '</script>',
        '</head>',
        '<body>',
        '<div id="root"></div>',
        '<script type="module" src="/src/docs-screenshot-entry.tsx"></script>',
        '</body>',
        '</html>',
      ].join(''),
    });
  });
}

async function stabilize(page) {
  await page.evaluate(async () => {
    await document.fonts?.ready;
  });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(600);
}

async function clickLeftTab(page, label) {
  const tabX = {
    组件: 340,
    大纲: 403,
    子视图: 466,
    上下文: 532,
  }[label];
  if (!tabX) {
    throw new Error(`Unknown left tab: ${label}`);
  }
  await page.mouse.click(tabX, 129);
  await stabilize(page);
}

async function clickInspectorTab(page, index) {
  const inspector = page.locator('[data-shenbi-shortcut-area="inspector"]').first();
  const box = await inspector.boundingBox();
  if (!box) {
    throw new Error('Inspector panel is not visible');
  }
  await page.mouse.click(box.x + box.width * ((index + 0.5) / 4), box.y + 16);
  await stabilize(page);
}

async function selectCanvasComponent(page) {
  await page.mouse.click(1208, 304);
  await stabilize(page);
}

async function clickActivity(page, label) {
  await page.locator(`button[aria-label="${label}"]`).first().click({ timeout: 30_000 });
  await stabilize(page);
}

async function clickConsoleTab(page, label) {
  await page.getByText(label, { exact: true }).last().click({ timeout: 30_000 });
  await stabilize(page);
}

async function openFileFromTree(page, folderName, fileName) {
  await clickActivity(page, '文件');
  const file = page.getByText(fileName, { exact: true }).first();
  if (!(await file.isVisible().catch(() => false))) {
    const folder = page.getByText(folderName, { exact: true }).first();
    const box = await folder.boundingBox();
    if (box) {
      await page.mouse.click(Math.max(4, box.x - 18), box.y + box.height / 2);
      await stabilize(page);
    }
    if (!(await file.isVisible().catch(() => false))) {
      await folder.click({ timeout: 30_000 });
      await stabilize(page);
    }
  }
  await file.click({ timeout: 30_000 });
  await stabilize(page);
}

async function openProjectMenu(page) {
  await page.getByRole('button', { name: /考勤管理系统|文档截图演示项目/ }).first().click({
    timeout: 30_000,
  });
  await stabilize(page);
}

async function saveScreenshot(page, name, clip, group = 'page-designer') {
  const targetDir = path.join(screenshotsRoot, group);
  await mkdir(targetDir, { recursive: true });
  const target = path.join(targetDir, `${name}.png`);
  await page.screenshot({ path: target, clip });
  console.log(`[screenshots] wrote ${path.relative(repoRoot, target)}`);
}

async function runStep(page, name, fn) {
  try {
    await fn();
  } catch (error) {
    const debugPath = path.join(outputDir, `debug-${name}.png`);
    await page.screenshot({ path: debugPath, fullPage: true }).catch(() => undefined);
    console.error(`[screenshots] failed at step "${name}"`);
    console.error(`[screenshots] debug screenshot: ${debugPath}`);
    throw error;
  }
}

async function main() {
  await mkdir(outputDir, { recursive: true });
  const server = await ensurePreviewServer();
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    page.on('console', (message) => {
      const text = message.text();
      if (message.type() === 'error' || text.includes('Error')) {
        console.log(`[browser:${message.type()}] ${text}`);
      }
    });
    page.on('pageerror', (error) => {
      console.log(`[browser:pageerror] ${error.message}`);
    });
    await runStep(page, 'seed-project', async () => {
      await seedProject(page);
      await installScreenshotAppRoute(page);
      await page.goto(`${baseUrl}/__docs_screenshot__?id=${projectId}`, {
        waitUntil: 'domcontentloaded',
      });
      await page.getByText('请假/加班', { exact: true }).first().click({ timeout: 60_000 });
      await page.getByText('我的申请', { exact: true }).first().click({ timeout: 60_000 });
      await page.locator('.device-preview-bar').waitFor({ state: 'visible', timeout: 60_000 });
      await stabilize(page);
    });

    await runStep(page, 'top-bar', async () => {
      await saveScreenshot(page, 'top-bar', screenshotSpecs.topBar, 'ide-shell');
    });

    await runStep(page, 'project-menu', async () => {
      await openProjectMenu(page);
      await saveScreenshot(page, 'project-menu', screenshotSpecs.projectMenu, 'ide-shell');
      await page.keyboard.press('Escape');
      await stabilize(page);
    });

    await runStep(page, 'file-tree', async () => {
      await clickActivity(page, '文件');
      await saveScreenshot(page, 'file-tree', screenshotSpecs.fileTree, 'project-resources');
    });

    await runStep(page, 'activity-bar', async () => {
      await saveScreenshot(page, 'activity-bar', screenshotSpecs.activityBar, 'ide-shell');
    });

    await runStep(page, 'api-gateway-panels', async () => {
      await openFileFromTree(page, '后台接口', '获取用户信息');
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'components-panel', screenshotSpecs.leftPanel, 'api-gateway');
      await clickLeftTab(page, '大纲');
      await saveScreenshot(page, 'outline-panel', screenshotSpecs.leftPanel, 'api-gateway');
      await clickLeftTab(page, '上下文');
      await saveScreenshot(page, 'context-panel', screenshotSpecs.leftPanel, 'api-gateway');
      await saveScreenshot(page, 'canvas', screenshotSpecs.canvasTools, 'api-gateway');
    });

    await runStep(page, 'flow-management-panels', async () => {
      await clickActivity(page, '流程管理');
      await saveScreenshot(page, 'management-panel', screenshotSpecs.workbenchPanel, 'workflow');
      await openFileFromTree(page, '请假/加班', '考勤审批流程');
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'components-panel', screenshotSpecs.leftPanel, 'workflow');
      await clickLeftTab(page, '大纲');
      await saveScreenshot(page, 'outline-panel', screenshotSpecs.leftPanel, 'workflow');
      await clickLeftTab(page, '上下文');
      await saveScreenshot(page, 'context-panel', screenshotSpecs.leftPanel, 'workflow');
      await saveScreenshot(page, 'canvas', screenshotSpecs.canvasTools, 'workflow');
    });

    await runStep(page, 'restore-page-designer', async () => {
      await openFileFromTree(page, '请假/加班', '我的申请');
      await page.locator('.device-preview-bar').waitFor({ state: 'visible', timeout: 60_000 });
      await stabilize(page);
    });

    await runStep(page, 'overview', async () => {
      await saveScreenshot(page, 'overview', screenshotSpecs.overview);
    });

    await runStep(page, 'components-panel', async () => {
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'components-panel', screenshotSpecs.leftPanel);
    });

    await runStep(page, 'outline-panel', async () => {
      await clickLeftTab(page, '大纲');
      await saveScreenshot(page, 'outline-panel', screenshotSpecs.leftPanel);
    });

    await runStep(page, 'subviews-panel', async () => {
      await clickLeftTab(page, '子视图');
      await saveScreenshot(page, 'subviews-panel', screenshotSpecs.leftPanel);
    });

    await runStep(page, 'context-panel', async () => {
      await clickLeftTab(page, '上下文');
      await saveScreenshot(page, 'context-panel', screenshotSpecs.leftPanel);
    });

    await runStep(page, 'canvas-tools', async () => {
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'canvas-tools', screenshotSpecs.canvasTools);
    });

    await runStep(page, 'inspector-props', async () => {
      await selectCanvasComponent(page);
      await clickInspectorTab(page, 0);
      await saveScreenshot(page, 'inspector-props', screenshotSpecs.inspector);
    });

    await runStep(page, 'inspector-events', async () => {
      await clickInspectorTab(page, 1);
      await saveScreenshot(page, 'inspector-events', screenshotSpecs.inspector);
    });

    await runStep(page, 'inspector-logic', async () => {
      await clickInspectorTab(page, 2);
      await saveScreenshot(page, 'inspector-logic', screenshotSpecs.inspector);
    });

    await runStep(page, 'inspector-style', async () => {
      await clickInspectorTab(page, 3);
      await saveScreenshot(page, 'inspector-style', screenshotSpecs.inspector);
    });

    await runStep(page, 'api-logs', async () => {
      await clickConsoleTab(page, '接口日志');
      await saveScreenshot(page, 'api-logs', screenshotSpecs.consolePanel, 'runtime-debug');
    });

    await runStep(page, 'file-resources', async () => {
      await clickConsoleTab(page, '文件资源');
      await saveScreenshot(page, 'file-resources', screenshotSpecs.consolePanel, 'project-resources');
    });

    await runStep(page, 'dictionary-center', async () => {
      await clickActivity(page, '数据字典');
      await saveScreenshot(page, 'dictionary-center', screenshotSpecs.workbenchPanel, 'data-permission');
    });

    await runStep(page, 'permission-center', async () => {
      await clickActivity(page, '权限管理');
      await saveScreenshot(page, 'permission-center', screenshotSpecs.workbenchPanel, 'data-permission');
    });

    await runStep(page, 'database-sidebar', async () => {
      await clickActivity(page, '数据库');
      await saveScreenshot(page, 'database-sidebar', screenshotSpecs.databaseSidebar, 'data-permission');
    });

    await runStep(page, 'settings-panel', async () => {
      await clickActivity(page, '设置');
      await saveScreenshot(page, 'settings-panel', screenshotSpecs.workbenchPanel, 'ide-shell');
    });

    await runStep(page, 'ai-assistant', async () => {
      await page.locator('button[aria-label="AI Assistant"]').first().click({ timeout: 30_000 });
      await stabilize(page);
      await saveScreenshot(page, 'ai-assistant', screenshotSpecs.auxiliaryPanel, 'ai');
    });
  } finally {
    await browser.close();
    if (server) {
      server.kill();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
