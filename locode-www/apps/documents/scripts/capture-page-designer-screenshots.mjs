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
const applicationId = 'attendance-admin';
const topUnit = 'centit';
const fileId = 'docs-page-designer-main';
const now = 1_778_212_800_000;

const screenshotSpecs = {
  overview: { x: 0, y: 0, width: 1600, height: 972 },
  topBar: { x: 0, y: 0, width: 1600, height: 112 },
  projectMenu: { x: 0, y: 0, width: 540, height: 480 },
  activityBar: { x: 0, y: 32, width: 48, height: 940 },
  fileTree: { x: 0, y: 32, width: 350, height: 560 },
  workbenchPanel: { x: 0, y: 32, width: 1360, height: 820 },
  auxiliaryPanel: { x: 1060, y: 0, width: 540, height: 972 },
  consolePanel: { x: 300, y: 600, width: 1300, height: 372 },
  leftPanel: { x: 0, y: 74, width: 760, height: 898 },
  canvasTools: { x: 300, y: 74, width: 1300, height: 898 },
  inspector: { x: 1120, y: 74, width: 480, height: 898 },
};

const demoSchema = {
  id: 'docs-page-designer-demo',
  name: '考勤与出库申请审批列表',
  description: '查询并办理考勤与物资出库申请单，支持按部门和审批状态预填筛选。',
  state: {
    applicant: { default: '' },
    selectedDepartment: { default: 'rd' },
    approvalStatus: { default: 'pending' },
    loading: { default: false },
    selectedRowKeys: { default: [] },
    tableData: {
      default: [
        {
          id: 'CK-2026-0108',
          applicant: '张明',
          department: '研发部',
          type: '物资出库 · 三人会签',
          range: 'GPU 推理服务器 × 2 台',
          status: '待审批 (2/3)',
        },
        {
          id: 'KQ-2026-0215',
          applicant: '李娜',
          department: '运营部',
          type: '年假申请 · 逐层审批',
          range: '2026-05-18 至 2026-05-20',
          status: '已通过',
        },
        {
          id: 'CK-2026-0109',
          applicant: '林悦',
          department: '研发部',
          type: '光模块申领 · 或签快速放行',
          range: '100G 光模块 × 16 只',
          status: '待审批',
        },
      ],
    },
    pagination: { default: { current: 1, pageSize: 10, total: 36 } },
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
        { type: 'setState', key: 'selectedDepartment', value: '' },
        { type: 'setState', key: 'approvalStatus', value: '' },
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
        {
          type: 'drawer',
          id: 'applicationDetailDrawer',
          open: true,
          payload: '{{params.record}}',
        },
      ],
    },
  },
  dataSources: {
    approvalList: {
      api: {
        method: 'GET',
        url: '/api/outbound/applications',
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
  body: {
    component: 'Container',
    id: 'pageRoot',
    props: {
      direction: 'column',
      gap: 16,
      style: { padding: 28, background: '#f5f7fb', minHeight: 760 },
    },
    children: [
      {
        component: 'Card',
        id: 'heroCard',
        props: {
          style: { borderRadius: 12 },
        },
        children: [
          {
            component: 'Typography.Text',
            id: 'breadcrumbText',
            props: { type: 'secondary' },
            children: '工作台 / 流程与协同 / 考勤与出库申请审批列表',
          },
          {
            component: 'Space',
            id: 'titleActions',
            props: { style: { width: '100%', justifyContent: 'space-between', marginTop: 12 } },
            children: [
              {
                component: 'Typography.Title',
                id: 'pageTitle',
                props: { level: 3, style: { margin: 0 } },
                children: '考勤与出库申请审批列表',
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
            props: { wrap: true, size: 14 },
            children: [
              {
                component: 'Input',
                id: 'applicantInput',
                props: {
                  placeholder: '请输入申请人或单号',
                  value: '{{state.applicant}}',
                  style: { width: 230 },
                },
              },
              {
                component: 'Select',
                id: 'departmentSelect',
                props: {
                  placeholder: '选择申请部门',
                  value: '{{state.selectedDepartment}}',
                  style: { width: 200 },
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
                  placeholder: '选择审批状态',
                  value: '{{state.approvalStatus}}',
                  style: { width: 190 },
                  options: [
                    { label: '待审批', value: 'pending' },
                    { label: '已通过', value: 'approved' },
                    { label: '已驳回', value: 'rejected' },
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
        props: { title: '申请审批台账' },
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
                { title: '业务类型', dataIndex: 'type', key: 'type' },
                { title: '申请明细 / 时段', dataIndex: 'range', key: 'range' },
                { title: '当前状态', dataIndex: 'status', key: 'status' },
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
        title: '申请单审批详情',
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
              props: { label: '申请内容' },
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
        title: '新建考勤 / 出库申请',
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
              props: { placeholder: '请输入申请事由与规格说明' },
            },
          ],
        },
      ],
    },
  ],
};

const apiQueryDocument = {
  id: 'docs-api-user-info',
  name: '出库单分页查询与脱敏',
  type: 'api-gateway',
  meta: {
    moduleId: 'mod-warehouse',
    taskType: 'G',
    routeUrl: '/outbound/orders/query',
    optDesc: '分页查询部门出库申请列表，注入行级数据范围并对经办人手机号脱敏输出',
    logLevel: 3,
    apiTag: '仓储协同',
  },
  params: {
    departmentId: 'rd',
    status: 'pending',
    pageNo: 1,
    pageSize: 20,
  },
  extProps: {
    'x-agent': {
      execution: {
        effect: 'read',
      },
    },
  },
  nodes: [
    {
      id: 'start-1',
      kind: 'start',
      label: '接收查询请求',
      position: { x: 60, y: 180 },
      config: {},
    },
    {
      id: 'sql-query-1',
      kind: 'sql-query',
      label: '分页查询出库台账',
      position: { x: 310, y: 165 },
      config: {
        databaseId: 'mysql-warehouse-prod',
        querySql:
          'SELECT order_id, applicant_name, mobile, dept_code, item_name, approve_status FROM t_outbound_order o {t_outbound_order o} WHERE 1=1 [departmentId| AND o.dept_code = :departmentId] [status| AND o.approve_status = :status] ORDER BY o.created_at DESC',
      },
    },
    {
      id: 'desensitize-1',
      kind: 'desensitize',
      label: '经办手机号脱敏',
      position: { x: 600, y: 165 },
      config: {},
    },
    {
      id: 'end-1',
      kind: 'end',
      label: '返回分页结果',
      position: { x: 880, y: 180 },
      config: {},
    },
  ],
  edges: [
    {
      id: 'edge-q-1',
      source: 'start-1',
      sourceHandle: 'request',
      target: 'sql-query-1',
      targetHandle: 'params',
    },
    {
      id: 'edge-q-2',
      source: 'sql-query-1',
      sourceHandle: 'rows',
      target: 'desensitize-1',
      targetHandle: 'input',
    },
    {
      id: 'edge-q-3',
      source: 'desensitize-1',
      sourceHandle: 'output',
      target: 'end-1',
      targetHandle: 'result',
    },
  ],
  viewport: { x: 30, y: 40, zoom: 0.92 },
};

const apiDdeGovernanceDocument = {
  id: 'docs-api-dde-governance',
  name: '增量水位同步与质量门禁',
  type: 'api-gateway',
  meta: {
    moduleId: 'mod-warehouse',
    taskType: 'T',
    routeUrl: '/dde/jobs/warehouse-watermark-sync',
    taskCron: '0 */15 * * * ?',
    optDesc: '基于水位窗口抽取变更库存，执行 check + stat 质量门禁后 merge 入仓并触发下游报表作业',
    jobBusinessDateExpr: 'T',
    jobRetryCount: '2',
    jobTimeoutSeconds: '600',
  },
  nodes: [
    {
      id: 'start-sync',
      kind: 'start',
      label: '定时调度入口',
      position: { x: 40, y: 190 },
      config: {},
    },
    {
      id: 'sql-watermark',
      kind: 'sql-query',
      label: '抽取水位窗口增量',
      position: { x: 250, y: 175 },
      config: {
        databaseId: 'mysql-warehouse-prod',
        querySql:
          'SELECT sku_code, warehouse_id, available_qty, updated_at FROM ods_warehouse_stock WHERE updated_at >= :windowStart AND updated_at <= :windowEnd',
      },
    },
    {
      id: 'check-quality',
      kind: 'check',
      label: '库存非负与主键校验',
      position: { x: 490, y: 95 },
      config: {
        targetData: '{{rows}}',
        appendResult: true,
        appendMsg: true,
      },
    },
    {
      id: 'stat-profile',
      kind: 'stat',
      label: '质量剖析统计 (stat)',
      position: { x: 490, y: 270 },
      config: {
        targetData: '{{rows}}',
        profile: true,
      },
    },
    {
      id: 'branch-gate',
      kind: 'branch',
      label: '异常率 == 0 ?',
      position: { x: 740, y: 175 },
      config: {
        conditions: [
          { id: 'true', name: '校验通过', expression: 'invalidCount == 0', order: 1 },
          { id: 'false', name: '阻断告警', expression: 'invalidCount > 0', order: 2 },
        ],
      },
    },
    {
      id: 'sql-merge',
      kind: 'sql-write',
      label: 'Merge 写入目标仓表',
      position: { x: 980, y: 95 },
      config: {
        tableId: 't_warehouse_stock',
        writeType: 'merge',
        saveAsWhole: true,
        batchSize: 1000,
      },
    },
    {
      id: 'job-downstream',
      kind: 'job-submit',
      label: '触发下游库存汇总作业',
      position: { x: 980, y: 270 },
      config: {
        optApiId: 'job-daily-stock-mart',
        triggerType: 'UPSTREAM',
      },
    },
    {
      id: 'end-sync',
      kind: 'end',
      label: '提交新水位并结束',
      position: { x: 1230, y: 185 },
      config: {},
    },
  ],
  edges: [
    {
      id: 'e-dde-1',
      source: 'start-sync',
      sourceHandle: 'request',
      target: 'sql-watermark',
      targetHandle: 'params',
    },
    {
      id: 'e-dde-2',
      source: 'sql-watermark',
      sourceHandle: 'rows',
      target: 'check-quality',
      targetHandle: 'input',
    },
    {
      id: 'e-dde-3',
      source: 'check-quality',
      sourceHandle: 'output',
      target: 'stat-profile',
      targetHandle: 'input',
    },
    {
      id: 'e-dde-4',
      source: 'stat-profile',
      sourceHandle: 'output',
      target: 'branch-gate',
      targetHandle: 'condition',
    },
    {
      id: 'e-dde-5',
      source: 'branch-gate',
      sourceHandle: 'true',
      target: 'sql-merge',
      targetHandle: 'data',
    },
    {
      id: 'e-dde-6',
      source: 'sql-merge',
      sourceHandle: 'result',
      target: 'job-downstream',
      targetHandle: 'params',
    },
    {
      id: 'e-dde-7',
      source: 'job-downstream',
      sourceHandle: 'run',
      target: 'end-sync',
      targetHandle: 'result',
    },
  ],
  viewport: { x: 16, y: 55, zoom: 0.76 },
};

const flowDocument = {
  id: 'docs-flow-approval',
  name: '物资出库多级会签流程',
  type: 'workflow-flow',
  layout: {
    version: 1,
    direction: 'horizontal',
    engineVersion: '1.0.0',
  },
  attrs: {
    moduleId: 'mod-warehouse',
    flowCode: 'docs-flow-approval',
    flowName: '物资出库多级会签流程',
    flowDesc: '逐层主管初审 + 三人并行会签（S 模式）+ 自动写回库存台账状态',
    expireOpt: 'O',
    layoutDirection: 'horizontal',
  },
  nodes: [
    {
      id: 'start-1',
      type: 'start',
      x: 60,
      y: 120,
      properties: {
        nodeCode: 'START',
        nodeName: '提交出库单',
        nodeType: 'A',
        type: 'start',
        label: '开始',
      },
    },
    {
      id: 'approve-level',
      type: 'commonly',
      x: 240,
      y: 120,
      properties: {
        nodeCode: 'DEPT_LEVEL',
        nodeName: '部门逐层初审 (L)',
        nodeType: 'C',
        type: 'commonly',
        label: '交互操作',
        stageCode: 'dept_review',
        roleType: 'GW',
        roleCode: 'dept_manager',
        optType: 'A',
        optCode: 'docs-page-designer-main',
        optParam: JSON.stringify({
          mode: 'form',
          pageCode: 'docs-page-designer-main',
          approve: {
            mode: 'L',
            param: 'approverQueue',
            dedup: 'skip',
            reject: 'toStart',
          },
        }),
        noticeType: 'N',
        limitType: 'I',
        timeLimit: '1D',
        expireOpt: 'O',
      },
    },
    {
      id: 'branch-level',
      type: 'branch',
      x: 450,
      y: 120,
      properties: {
        nodeCode: 'DEPT_LEVEL_RESULT',
        nodeName: '初审结果路由',
        nodeType: 'R',
        routerType: 'D',
        optType: 'D',
        type: 'branch',
        label: '分支',
      },
    },
    {
      id: 'instance-countersign',
      type: 'instance',
      x: 240,
      y: 300,
      properties: {
        nodeCode: 'COUNTERSIGN_EXPAND',
        nodeName: '会签人并行展开',
        nodeType: 'R',
        routerType: 'G',
        optType: 'G',
        type: 'instance',
        label: '多实例',
        multiInstType: 'U',
        unitExp: 'D(U)',
        roleType: 'BJ',
        roleCode: 'warehouse_committee',
      },
    },
    {
      id: 'approve-countersign',
      type: 'commonly',
      x: 450,
      y: 300,
      properties: {
        nodeCode: 'COUNTERSIGN',
        nodeName: '三人并行会签 (S)',
        nodeType: 'C',
        type: 'commonly',
        label: '交互操作',
        stageCode: 'countersign',
        roleType: 'BJ',
        roleCode: 'warehouse_committee',
        optType: 'A',
        optCode: 'docs-page-designer-main',
        optParam: JSON.stringify({
          mode: 'form',
          pageCode: 'docs-page-designer-main',
          approve: {
            mode: 'S',
            dedup: 'skip',
            reject: 'end',
          },
        }),
        noticeType: 'N',
        limitType: 'I',
        timeLimit: '2D',
        expireOpt: 'X',
      },
    },
    {
      id: 'branch-countersign',
      type: 'branch',
      x: 660,
      y: 300,
      properties: {
        nodeCode: 'COUNTERSIGN_RESULT',
        nodeName: '会签汇聚判定',
        nodeType: 'R',
        routerType: 'D',
        optType: 'D',
        type: 'branch',
        label: '分支',
      },
    },
    {
      id: 'auto-writeback',
      type: 'auto',
      x: 660,
      y: 460,
      properties: {
        nodeCode: 'WRITE_APPROVED',
        nodeName: '写回已批准并扣减预占',
        nodeType: 'D',
        type: 'auto',
        label: '自动执行',
        optType: 'D',
        optCode: 'docs-api-user-info',
      },
    },
    {
      id: 'end-1',
      type: 'end',
      x: 860,
      y: 300,
      properties: {
        nodeCode: 'END',
        nodeName: '流程办结',
        nodeType: 'F',
        type: 'end',
        label: '结束',
      },
    },
  ],
  edges: [
    {
      id: 'e-flow-1',
      startNodeId: 'start-1',
      endNodeId: 'approve-level',
      type: 'customLine',
      properties: { label: '', limitType: 'I', canIgnore: 'F' },
    },
    {
      id: 'e-flow-2',
      startNodeId: 'approve-level',
      endNodeId: 'branch-level',
      type: 'customLine',
      properties: { label: '', limitType: 'I', canIgnore: 'F' },
    },
    {
      id: 'e-flow-3',
      startNodeId: 'branch-level',
      endNodeId: 'instance-countersign',
      type: 'customLine',
      properties: {
        transName: '初审通过',
        transCondition: "_approveResult_DEPT_LEVEL == 'agree'",
        limitType: 'I',
        canIgnore: 'F',
      },
    },
    {
      id: 'e-flow-4',
      startNodeId: 'branch-level',
      endNodeId: 'end-1',
      type: 'customLine',
      properties: {
        transName: '初审驳回',
        transCondition: 'else',
        limitType: 'I',
        canIgnore: 'F',
      },
    },
    {
      id: 'e-flow-5',
      startNodeId: 'instance-countersign',
      endNodeId: 'approve-countersign',
      type: 'customLine',
      properties: { label: '', limitType: 'I', canIgnore: 'F' },
    },
    {
      id: 'e-flow-6',
      startNodeId: 'approve-countersign',
      endNodeId: 'branch-countersign',
      type: 'customLine',
      properties: { label: '', limitType: 'I', canIgnore: 'F' },
    },
    {
      id: 'e-flow-7',
      startNodeId: 'branch-countersign',
      endNodeId: 'auto-writeback',
      type: 'customLine',
      properties: {
        transName: '全票通过',
        transCondition: "_approveResult_COUNTERSIGN == 'agree'",
        limitType: 'I',
        canIgnore: 'F',
      },
    },
    {
      id: 'e-flow-8',
      startNodeId: 'branch-countersign',
      endNodeId: 'end-1',
      type: 'customLine',
      properties: {
        transName: '会签否决',
        transCondition: 'else',
        limitType: 'I',
        canIgnore: 'F',
      },
    },
    {
      id: 'e-flow-9',
      startNodeId: 'auto-writeback',
      endNodeId: 'end-1',
      type: 'customLine',
      properties: { label: '', limitType: 'I', canIgnore: 'F' },
    },
  ],
  variables: [
    { varName: 'applicantId', varType: 'S', varDesc: '申请人账号', defaultValue: '' },
    { varName: 'approverQueue', varType: 'S', varDesc: '逐层初审队列', defaultValue: '' },
    {
      varName: '_approveResult_COUNTERSIGN',
      varType: 'S',
      varDesc: '会签持久结果变量',
      defaultValue: '',
    },
  ],
  stages: [
    {
      stageCode: 'dept_review',
      stageName: '部门逐层初审',
      timeLimit: '1D',
      expireOpt: 'O',
      stageOrder: 10,
    },
    {
      stageCode: 'countersign',
      stageName: '仓库委员会会签',
      timeLimit: '2D',
      expireOpt: 'X',
      stageOrder: 20,
    },
  ],
  roles: [
    { roleCode: 'warehouse_committee', roleName: '仓库会签专员组', roleOrder: 10 },
    { roleCode: 'dept_manager', roleName: '部门审批负责人', roleOrder: 20 },
  ],
  organizes: [{ roleCode: 'supply_org', roleName: '供应链保障中心', roleOrder: 10 }],
  viewport: { x: 24, y: 80, zoom: 0.72 },
};

const databaseErDocument = {
  type: 'database-er-module-table-design',
  format: 'unified',
  version: 1,
  docId: 'docs-db-warehouse',
  resourceId: 'mysql-warehouse-prod',
  resourceName: '仓储生产主库 (MySQL 8.0)',
  tables: [
    {
      id: 'tbl-outbound-order',
      tableName: 'T_OUTBOUND_ORDER',
      tableLabelName: '物资出库申请主表',
      sources: {
        draft: {
          id: 'draft-outbound-order',
          tableName: 'T_OUTBOUND_ORDER',
          tableLabelName: '物资出库申请主表',
          tableComment: '物资出库申请主表',
          position: { x: 40, y: 40 },
          groupIds: ['grp-outbound'],
          columns: [
            {
              name: 'ORDER_ID',
              label: '申请单号',
              type: 'VARCHAR',
              length: 32,
              isPrimaryKey: true,
              notNull: true,
            },
            {
              name: 'APPLICANT_CODE',
              label: '申请人账号',
              type: 'VARCHAR',
              length: 32,
              notNull: true,
            },
            { name: 'DEPT_CODE', label: '所属部门', type: 'VARCHAR', length: 32, notNull: true },
            {
              name: 'APPROVE_STATUS',
              label: '审批状态',
              type: 'VARCHAR',
              length: 16,
              notNull: true,
            },
            { name: 'FLOW_INST_ID', label: '流程实例ID', type: 'VARCHAR', length: 64 },
            { name: 'CREATED_AT', label: '创建时间', type: 'DATETIME', notNull: true },
          ],
        },
      },
    },
    {
      id: 'tbl-outbound-item',
      tableName: 'T_OUTBOUND_ITEM',
      tableLabelName: '出库申请物资明细表',
      sources: {
        draft: {
          id: 'draft-outbound-item',
          tableName: 'T_OUTBOUND_ITEM',
          tableLabelName: '出库申请物资明细表',
          tableComment: '出库申请物资明细表',
          position: { x: 460, y: 40 },
          groupIds: ['grp-outbound'],
          columns: [
            {
              name: 'ITEM_ID',
              label: '明细主键',
              type: 'VARCHAR',
              length: 32,
              isPrimaryKey: true,
              notNull: true,
            },
            {
              name: 'ORDER_ID',
              label: '所属申请单',
              type: 'VARCHAR',
              length: 32,
              isForeignKey: true,
              notNull: true,
            },
            {
              name: 'SKU_CODE',
              label: '物资SKU编码',
              type: 'VARCHAR',
              length: 64,
              isForeignKey: true,
              notNull: true,
            },
            {
              name: 'APPLY_QTY',
              label: '申领数量',
              type: 'DECIMAL',
              length: 12,
              scale: 2,
              notNull: true,
            },
          ],
        },
      },
    },
    {
      id: 'tbl-warehouse-stock',
      tableName: 'T_WAREHOUSE_STOCK',
      tableLabelName: '仓库实时库存台账表',
      sources: {
        draft: {
          id: 'draft-warehouse-stock',
          tableName: 'T_WAREHOUSE_STOCK',
          tableLabelName: '仓库实时库存台账表',
          tableComment: '仓库实时库存台账表',
          position: { x: 880, y: 40 },
          groupIds: ['grp-dde'],
          columns: [
            {
              name: 'SKU_CODE',
              label: '物资SKU编码',
              type: 'VARCHAR',
              length: 64,
              isPrimaryKey: true,
              notNull: true,
            },
            { name: 'WAREHOUSE_ID', label: '仓库编码', type: 'VARCHAR', length: 32, notNull: true },
            {
              name: 'AVAILABLE_QTY',
              label: '可用库存',
              type: 'DECIMAL',
              length: 14,
              scale: 2,
              notNull: true,
            },
            { name: 'UPDATED_AT', label: '最后同步时间', type: 'DATETIME', notNull: true },
          ],
        },
      },
    },
    {
      id: 'tbl-sync-watermark',
      tableName: 'DMP_SYNC_WATERMARK',
      tableLabelName: '增量同步水位状态表',
      sources: {
        draft: {
          id: 'draft-sync-watermark',
          tableName: 'DMP_SYNC_WATERMARK',
          tableLabelName: '增量同步水位状态表',
          tableComment: '增量同步水位状态表',
          position: { x: 460, y: 310 },
          groupIds: ['grp-dde'],
          columns: [
            {
              name: 'JOB_CODE',
              label: '同步作业编码',
              type: 'VARCHAR',
              length: 64,
              isPrimaryKey: true,
              notNull: true,
            },
            { name: 'LAST_WATERMARK', label: '最新提交水位', type: 'DATETIME', notNull: true },
            { name: 'OVERLAP_SECONDS', label: '回看窗口秒数', type: 'INT' },
          ],
        },
      },
    },
  ],
  graph: {
    tables: [
      { id: 'tbl-outbound-order', position: { x: 40, y: 40 }, groupIds: ['grp-outbound'] },
      { id: 'tbl-outbound-item', position: { x: 460, y: 40 }, groupIds: ['grp-outbound'] },
      { id: 'tbl-warehouse-stock', position: { x: 880, y: 40 }, groupIds: ['grp-dde'] },
      { id: 'tbl-sync-watermark', position: { x: 460, y: 310 }, groupIds: ['grp-dde'] },
    ],
    groups: [
      { id: 'grp-outbound', name: '出库审批域', order: 1 },
      { id: 'grp-dde', name: '数据治理域', order: 2 },
    ],
    relations: [
      {
        id: 'rel-order-items',
        source: 'tbl-outbound-order',
        target: 'tbl-outbound-item',
        data: {
          relationType: '1:N',
          relationName: '包含出库明细',
          relationDetail: { ORDER_ID: 'ORDER_ID' },
        },
      },
      {
        id: 'rel-stock-items',
        source: 'tbl-warehouse-stock',
        target: 'tbl-outbound-item',
        data: {
          relationType: '1:N',
          relationName: '关联库存SKU',
          relationDetail: { SKU_CODE: 'SKU_CODE' },
        },
      },
    ],
  },
};

const ontologyDocument = {
  $schema: 'locode.business-ontology/v1',
  ontologyId: 'warehouse-synergy',
  displayName: '智慧仓储业务本体模型',
  description: '统一定义出库申请单、申请明细与库存批次的业务语义、操作契约及状态生命周期',
  scope: { topUnit, applicationId, moduleId: 'outbound' },
  version: { number: 2, baseVersion: 1, state: 'draft' },
  valueTypes: [
    {
      id: 'outboundStatus',
      type: 'enum',
      values: [
        { id: 'draft', label: '草稿' },
        { id: 'reviewing', label: '初审中' },
        { id: 'countersigning', label: '并行会签中' },
        { id: 'approved', label: '已批准出库' },
      ],
    },
  ],
  objects: [
    {
      id: 'outboundOrder',
      displayName: '物资出库申请单',
      description: '承载部门物资申领、逐层初审与三人并行会签的核心业务单据',
      key: { properties: ['orderId'] },
      properties: [
        { id: 'orderId', displayName: '申请单号', type: 'string', required: true },
        { id: 'applicant', displayName: '申请人', type: 'string', required: true },
        { id: 'deptCode', displayName: '申请部门', type: 'string', required: true },
        { id: 'status', displayName: '单据状态', type: 'enum', enumRef: 'outboundStatus' },
        { id: 'createdAt', displayName: '提交时间', type: 'datetime' },
      ],
    },
    {
      id: 'outboundLine',
      displayName: '出库物资明细行',
      description: '记录单笔出库单下的 SKU 规格、申领数量与计量单位',
      key: { properties: ['lineId'] },
      properties: [
        { id: 'lineId', displayName: '明细主键', type: 'string', required: true },
        { id: 'orderId', displayName: '所属申请单', type: 'objectKey', required: true },
        { id: 'skuCode', displayName: '物资SKU', type: 'objectKey', required: true },
        {
          id: 'applyQty',
          displayName: '申领数量',
          type: 'number',
          scale: 2,
          unit: '台',
          required: true,
        },
      ],
    },
    {
      id: 'warehouseStock',
      displayName: '仓库库存台账',
      description: '由数据中台水位增量作业准实时同步的仓库可用库存',
      key: { properties: ['skuCode'] },
      properties: [
        { id: 'skuCode', displayName: '物资SKU', type: 'string', required: true },
        { id: 'warehouseName', displayName: '所属仓库', type: 'string', required: true },
        {
          id: 'availableQty',
          displayName: '可用库存量',
          type: 'number',
          scale: 2,
          unit: '台',
          required: true,
        },
      ],
    },
  ],
  links: [
    {
      id: 'orderHasLines',
      displayName: '包含申领明细',
      from: 'outboundOrder',
      to: 'outboundLine',
      cardinality: 'one-to-many',
    },
    {
      id: 'lineRefsStock',
      displayName: '核验实时库存',
      from: 'outboundLine',
      to: 'warehouseStock',
      cardinality: 'many-to-one',
    },
  ],
  actions: [
    {
      id: 'submitOutbound',
      kind: 'command',
      target: 'outboundOrder',
      displayName: '提交会签审批',
      description: '校验库存充足后发起部门初审与三人并行会签',
      preconditions: [{ expression: 'status == "draft"' }],
      security: { policy: 'deptApplicantPolicy' },
    },
    {
      id: 'approveCountersign',
      kind: 'command',
      target: 'outboundOrder',
      displayName: '执行会签表决',
      description: '会签委员会成员签署同意或退回意见',
      preconditions: [{ expression: 'status == "countersigning"' }],
    },
  ],
  policies: [
    {
      id: 'deptApplicantPolicy',
      object: 'outboundOrder',
      condition: 'applicant == currentUser || hasRole("warehouse_committee")',
      roles: ['applicant', 'warehouse_committee'],
    },
  ],
  lifecycles: [
    {
      id: 'outboundLifecycle',
      object: 'outboundOrder',
      stateProperty: 'status',
      initial: 'draft',
      states: ['draft', 'reviewing', 'countersigning', 'approved'],
      transitions: [
        { id: 'toReview', from: ['draft'], to: 'reviewing', action: 'submitOutbound' },
        {
          id: 'toApproved',
          from: ['countersigning'],
          to: 'approved',
          action: 'approveCountersign',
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
      shell: process.platform === 'win32',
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

async function installMockBackendRoutes(page) {
  await page.route('**/apis/locode/**', async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname.replace(/^\/apis\/locode/, '');
    const fulfillJson = (data) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, message: 'ok', data }),
      });

    if (pathname.includes('/app/module/list') || pathname.includes('/app/module')) {
      return fulfillJson([
        {
          moduleId: 'mod-warehouse',
          moduleName: '仓储与出库协同模块',
          applicationId,
          topUnit,
        },
        {
          moduleId: 'mod-attendance',
          moduleName: '企业考勤审批模块',
          applicationId,
          topUnit,
        },
      ]);
    }

    if (pathname.includes('/pm/issues/counts')) {
      return fulfillJson({ openCount: 6, closedCount: 18, totalCount: 24 });
    }
    if (pathname.includes('/pm/issues/capabilities')) {
      return fulfillJson({ userCode: 'u_zhangkai', canCreate: true, canManage: true });
    }
    if (pathname.includes('/pm/issues/label-suggestions')) {
      return fulfillJson(['审批流', '数据治理', '业务助手契约', '高优体验', '本体建模']);
    }
    if (pathname.includes('/dde/log/stats/app-summary')) {
      return fulfillJson({
        apiCount: 28,
        pageCount: 16,
        flowCount: 6,
        moduleCount: 4,
        weekSum: 1420,
        monthSum: 5860,
      });
    }
    if (pathname.includes('/dde/log/stats/top-active')) {
      return fulfillJson([
        { optApiId: 'docs-api-user-info', callSum: 680, taskName: '出库单分页查询与脱敏' },
        { optApiId: 'docs-api-dde-governance', callSum: 240, taskName: '增量水位同步与质量门禁' },
      ]);
    }
    if (pathname.includes('/dde/log/stats/top-failed')) {
      return fulfillJson([
        { optApiId: 'docs-api-dde-governance', callSum: 2, taskName: '增量水位同步与质量门禁' },
      ]);
    }
    if (pathname.includes('/dde/log/stats/app')) {
      return fulfillJson([
        { runBeginTime: '2026-05-09', successPieces: 310, errorPieces: 1 },
        { runBeginTime: '2026-05-10', successPieces: 428, errorPieces: 0 },
        { runBeginTime: '2026-05-11', successPieces: 512, errorPieces: 1 },
      ]);
    }
    if (/\/file\/library\/application\/[^/]+\/stat$/.test(pathname)) {
      return fulfillJson({ fileCount: 48, totalSize: 18432000 });
    }
    if (
      pathname.includes('/dde/info/draft/query') ||
      pathname.includes('/page/info/draft/query') ||
      pathname.includes('/flow/define/draft/query')
    ) {
      return fulfillJson({ objList: [], pageDesc: { totalRows: 2 } });
    }

    if (pathname.includes('/pm/issues/stats')) {
      return fulfillJson({
        openCount: 6,
        closedCount: 18,
        totalCount: 24,
        totals: {
          totalCount: 24,
          openCount: 6,
          closedCount: 18,
          unassignedCount: 1,
          mineCount: 3,
        },
        trend: [
          { date: '2026-05-09', created: 3, closed: 2 },
          { date: '2026-05-10', created: 2, closed: 4 },
          { date: '2026-05-11', created: 4, closed: 3 },
        ],
        byType: [
          { key: 'F', value: 12 },
          { key: 'T', value: 7 },
          { key: 'B', value: 5 },
        ],
        byPriority: [
          { key: 'H', value: 4, count: 4 },
          { key: 'M', value: 14, count: 14 },
          { key: 'L', value: 6, count: 6 },
        ],
      });
    }
    if (pathname.endsWith('/pm/issues') || pathname.includes('/pm/issues?')) {
      return fulfillJson({
        objList: [
          {
            taskId: 'ISS-108',
            taskNo: 108,
            taskTitle: '物资出库申请补充三人并行会签（S 模式）与同人自动去重规则',
            taskClass: 'feature',
            taskPriority: 'A',
            taskState: 'O',
            taskOfficer: 'u_zhangkai',
            taskOfficerName: '张凯',
            creatorName: '林悦',
            issueLabels: '审批流,高优体验',
            createTime: '2026-05-09 10:20:00',
            updateTime: '2026-05-11 16:40:00',
          },
          {
            taskId: 'ISS-107',
            taskNo: 107,
            taskTitle: '仓库实时库存水位增量同步作业接入 check + stat 数据质量门禁',
            taskClass: 'task',
            taskPriority: 'B',
            taskState: 'O',
            taskOfficer: 'u_chenhao',
            taskOfficerName: '陈浩',
            creatorName: '张凯',
            issueLabels: '数据治理',
            createTime: '2026-05-08 14:15:00',
            updateTime: '2026-05-11 11:05:00',
          },
          {
            taskId: 'ISS-105',
            taskNo: 105,
            taskTitle: '为出库申请审批列表补充 paramsSchema 与接口 x-agent 副作用契约',
            taskClass: 'feature',
            taskPriority: 'B',
            taskState: 'O',
            taskOfficer: 'u_lina',
            taskOfficerName: '李娜',
            creatorName: '张凯',
            issueLabels: '业务助手契约,本体建模',
            createTime: '2026-05-07 09:30:00',
            updateTime: '2026-05-10 17:50:00',
          },
          {
            taskId: 'ISS-102',
            taskNo: 102,
            taskTitle: '修复移动端审批详情抽屉在窄屏下的时间轴折行对齐问题',
            taskClass: 'bug',
            taskPriority: 'C',
            taskState: 'C',
            taskOfficer: 'u_zhangkai',
            taskOfficerName: '张凯',
            creatorName: '陈浩',
            issueLabels: '高优体验',
            createTime: '2026-05-05 15:00:00',
            updateTime: '2026-05-09 09:12:00',
          },
        ],
        pageDesc: { totalRows: 4, pageNo: 1, pageSize: 20 },
      });
    }

    if (pathname.includes('/sys/group/')) {
      return fulfillJson([
        { userCode: 'u_zhangkai', userName: '张凯', roleType: 'admin' },
        { userCode: 'u_lina', userName: '李娜', roleType: 'member' },
        { userCode: 'u_chenhao', userName: '陈浩', roleType: 'member' },
      ]);
    }

    if (pathname.includes('/sys/dictionary') || pathname.includes('/dictionary')) {
      if (pathname.match(/\/dictionary\/[A-Za-z0-9_-]+$/)) {
        return fulfillJson({
          catalogCode: 'OUTBOUND_APPROVE_STATUS',
          catalogName: '出库审批状态',
          catalogType: 'L',
          catalogDesc: '物资出库单标准审批流转状态枚举',
          dataDictionaries: [
            { dataCode: 'draft', dataValue: '草稿', dataOrder: 1 },
            { dataCode: 'pending', dataValue: '待审批', dataOrder: 2 },
            { dataCode: 'countersigning', dataValue: '会签中', dataOrder: 3 },
            { dataCode: 'approved', dataValue: '已批准', dataOrder: 4 },
            { dataCode: 'rejected', dataValue: '已驳回', dataOrder: 5 },
          ],
        });
      }
      return fulfillJson({
        objList: [
          {
            catalogCode: 'OUTBOUND_APPROVE_STATUS',
            catalogName: '出库审批状态',
            catalogType: 'L',
            catalogDesc: '草稿 / 待审批 / 会签中 / 已批准 / 已驳回',
            lastUpdateTime: '2026-05-11 14:20:00',
          },
          {
            catalogCode: 'WORKFLOW_APPROVE_MODE',
            catalogName: '流程审批汇聚模式',
            catalogType: 'L',
            catalogDesc: 'S 并行会签 / O 并行或签 / W 票决 / L 逐层 / F 自由链',
            lastUpdateTime: '2026-05-10 16:05:00',
          },
          {
            catalogCode: 'WAREHOUSE_REGION',
            catalogName: '仓储库区编码',
            catalogType: 'T',
            catalogDesc: '华东主仓、华北备件仓、研发机房库区层级字典',
            lastUpdateTime: '2026-05-09 11:30:00',
          },
          {
            catalogCode: 'ATTENDANCE_LEAVE_TYPE',
            catalogName: '考勤假期类别',
            catalogType: 'L',
            catalogDesc: '年假、调休、事假、差旅外勤标准编码',
            lastUpdateTime: '2026-05-08 09:45:00',
          },
        ],
        pageDesc: { totalRows: 4, pageNo: 1, pageSize: 20 },
      });
    }

    if (pathname.includes('/sys/power/topUnitRole/')) {
      return fulfillJson({
        objList: [
          {
            roleCode: 'R_TENANT_ADMIN',
            roleName: '租户系统管理员',
            roleDesc: '负责应用全局配置、角色矩阵与发布管控',
            isValid: 'T',
          },
          {
            roleCode: 'R_DEPT_MANAGER',
            roleName: '部门审批主管',
            roleDesc: '负责本部门考勤与物资出库申请逐层初审',
            isValid: 'T',
          },
          {
            roleCode: 'R_WAREHOUSE_COMMITTEE',
            roleName: '仓库会签专员',
            roleDesc: '参与高价值物资出库三人并行会签与库存核验',
            isValid: 'T',
          },
        ],
        pageDesc: { totalRows: 3, pageNo: 1, pageSize: 20 },
      });
    }

    if (pathname.includes('/app/info/')) {
      return fulfillJson({
        applicationId,
        topUnit,
        applicationName: '考勤与仓储协同系统',
        appName: '考勤与仓储协同系统',
        projectIdentity: 'proj-attendance-warehouse-v1',
        defaultLocale: 'zh-CN',
        applicationDesc:
          '覆盖物资申领多级会签、实时库存水位同步治理与契约受控业务助手的企业级协同应用。',
      });
    }

    if (pathname.includes('/app/module/list/')) {
      return fulfillJson([
        {
          optId: 'mod_outbound_root',
          optName: '物资协同与审批',
          preOptId: '__root__',
          optRoute: '/outbound',
          isInToolbar: 'Y',
          orderInd: 1,
        },
        {
          optId: 'mod_outbound_list',
          optName: '出库申请审批列表',
          preOptId: 'mod_outbound_root',
          optRoute: '/outbound/list',
          optUrl: 'docs-page-designer-main',
          isInToolbar: 'Y',
          orderInd: 1,
        },
        {
          optId: 'mod_dde_sync',
          optName: '库存水位同步监控',
          preOptId: 'mod_outbound_root',
          optRoute: '/outbound/sync',
          optUrl: 'docs-page-monthly-attendance',
          isInToolbar: 'Y',
          orderInd: 2,
        },
      ]);
    }

    if (pathname.includes('/dde/optScope/application/')) {
      return fulfillJson([
        {
          optScopeCode: 'SCOPE_DEPT_AND_SUB',
          scopeName: '本部门及下级部门单据',
          scopeFilter: 'o.dept_code IN (:currentUserSubDepts)',
          scopeMemo: '部门主管默认行级数据范围',
        },
        {
          optScopeCode: 'SCOPE_SELF_ONLY',
          scopeName: '仅本人提交的申请单',
          scopeFilter: 'o.applicant_code = :currentUserCode',
          scopeMemo: '普通申请人默认行级数据范围',
        },
      ]);
    }

    if (pathname.includes('/sys/power/rolePower/')) {
      return fulfillJson({
        fingerprint: 'fp-demo-20260512',
        apiIds: ['docs-api-user-info', 'docs-api-dde-governance'],
        menuIds: ['mod_outbound_root', 'mod_outbound_list', 'mod_dde_sync'],
        scopes: [],
      });
    }

    if (pathname === '/sys/user' || pathname.startsWith('/sys/user?')) {
      return fulfillJson({
        objList: [
          { userCode: 'u_zhangkai', userName: '张凯', loginName: 'zhangkai', isValid: 'T' },
          { userCode: 'u_lina', userName: '李娜', loginName: 'lina', isValid: 'T' },
          { userCode: 'u_chenhao', userName: '陈浩', loginName: 'chenhao', isValid: 'T' },
        ],
        pageDesc: { totalRows: 3, pageNo: 1, pageSize: 20 },
      });
    }

    if (pathname.match(/\/dde\/log\/[^/]+\/details$/)) {
      return fulfillJson([
        {
          stepNo: 1,
          nodeId: 'start-1',
          nodeName: '接收查询请求',
          durationMillis: 1,
          successPieces: 1,
          errorPieces: 0,
        },
        {
          stepNo: 2,
          nodeId: 'sql-query-1',
          nodeName: '分页查询出库台账',
          durationMillis: 11,
          successPieces: 20,
          errorPieces: 0,
        },
        {
          stepNo: 3,
          nodeId: 'desensitize-1',
          nodeName: '经办手机号脱敏',
          durationMillis: 2,
          successPieces: 20,
          errorPieces: 0,
        },
      ]);
    }

    if (pathname.match(/\/dde\/log\/[^/]+$/)) {
      return fulfillJson({
        logId: 'LOG-20260512-001',
        applicationId,
        topUnit,
        optApiId: 'docs-api-user-info',
        apiName: '出库单分页查询与脱敏',
        runBeginTime: '2026-05-12 10:18:24.120',
        runEndTime: '2026-05-12 10:18:24.134',
        runDuringTime: 14,
        successPieces: 20,
        errorPieces: 0,
        clientIp: '10.16.8.42',
        requestParams: '{"departmentId":"rd","status":"pending","pageNo":1,"pageSize":20}',
      });
    }

    if (pathname.startsWith('/dde/log')) {
      return fulfillJson({
        objList: [
          {
            logId: 'LOG-20260512-001',
            applicationId,
            topUnit,
            optApiId: 'docs-api-user-info',
            apiName: '出库单分页查询与脱敏',
            runBeginTime: '2026-05-12 10:18:24.120',
            runDuringTime: 14,
            successPieces: 20,
            errorPieces: 0,
            clientIp: '10.16.8.42',
          },
          {
            logId: 'LOG-20260512-002',
            applicationId,
            topUnit,
            optApiId: 'docs-api-dde-governance',
            apiName: '增量水位同步与质量门禁',
            runBeginTime: '2026-05-12 10:15:00.004',
            runDuringTime: 186,
            successPieces: 480,
            errorPieces: 0,
            clientIp: '127.0.0.1 (JobAgent)',
          },
          {
            logId: 'LOG-20260512-003',
            applicationId,
            topUnit,
            optApiId: 'docs-api-user-info',
            apiName: '出库单分页查询与脱敏',
            runBeginTime: '2026-05-12 09:56:11.402',
            runDuringTime: 19,
            successPieces: 12,
            errorPieces: 0,
            clientIp: '10.16.8.19',
          },
        ],
        pageDesc: { totalRows: 3, pageNo: 1, pageSize: 20 },
      });
    }

    if (pathname.includes('/git/') && pathname.endsWith('/status')) {
      return fulfillJson({
        initialized: true,
        remoteEnabled: true,
        repositoryUrl: 'https://git.centit.com/locode-apps/attendance-warehouse.git',
        developmentBranch: 'dev/attendance-admin',
        releaseBranch: 'release/attendance-admin',
        headCommit: '8f4d2c91a6e3b05719c4d2e8f10a3b5c7d9e1f20',
        clean: false,
        revision: '12',
        generation: '5',
        configRevision: '3',
        changes: [
          {
            path: 'workflow/物资出库多级会签流程.flow.json',
            changeType: 'MODIFY',
            objectType: 'FLOW',
            displayName: '物资出库多级会签流程',
          },
          {
            path: 'gateway/增量水位同步与质量门禁.api.json',
            changeType: 'ADD',
            objectType: 'API',
            displayName: '增量水位同步与质量门禁',
          },
        ],
      });
    }

    if (pathname.includes('/git/') && pathname.endsWith('/commits')) {
      return fulfillJson([
        {
          commitId: '8f4d2c91a6e3b05719c4d2e8f10a3b5c7d9e1f20',
          shortId: '8f4d2c9',
          message: 'feat: 接入出库申请列表 paramsSchema 与业务助手契约',
          authorName: '张凯',
          committedAt: '2026-05-12 09:40:00',
        },
        {
          commitId: '3c9a1b84e5f20176d4a9c8e1b20f4a6d8c0e2a11',
          shortId: '3c9a1b8',
          message: 'feat: 完成仓储核心数据模型与库存水位同步作业编排',
          authorName: '陈浩',
          committedAt: '2026-05-11 17:15:00',
        },
      ]);
    }

    if (pathname.includes('/version/') && pathname.endsWith('/releases')) {
      return fulfillJson([
        {
          versionId: 'REL-20260511-02',
          versionTag: 'v1.2.0',
          title: '里程碑版本：多级会签与库存同步治理上线',
          commitId: '8f4d2c91a6e3b05719c4d2e8f10a3b5c7d9e1f20',
          createdBy: '张凯',
          createdAt: '2026-05-11 18:00:00',
        },
      ]);
    }

    if (pathname.includes('/version/') && pathname.endsWith('/operations')) {
      return fulfillJson(url.searchParams.has('pending') ? [] : null);
    }

    if (pathname.includes('/database') || pathname.includes('/resource')) {
      return fulfillJson([
        {
          databaseCode: 'mysql-warehouse-prod',
          databaseName: '仓储生产主库 (MySQL 8.0)',
          databaseType: 'mysql',
          databaseUrl: 'jdbc:mysql://10.16.2.21:3306/locode_warehouse',
        },
      ]);
    }

    return fulfillJson([]);
  });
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
      applicationId: seededAppId,
      apiDdeGovernanceDocument: ddeDoc,
      apiQueryDocument: apiDoc,
      databaseErDocument: erDoc,
      demoSchema: schema,
      fileId: seededFileId,
      flowDocument: flowDoc,
      now: seededNow,
      ontologyDocument: ontologyDoc,
      projectId: seededProjectId,
      topUnit: seededTopUnit,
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
          projectName: '考勤与仓储协同系统',
          displayName: '考勤与仓储协同系统',
          applicationId: seededAppId,
          topUnit: seededTopUnit,
          tenantName: '先腾企业数字化租户',
          createdAt: seededNow,
          lastOpenedAt: seededNow + 1,
        },
        {
          id: 'local-docs-integration-demo',
          vfsProjectId: 'local-docs-integration-demo',
          projectName: '数据中台治理中心',
          displayName: '数据中台治理中心',
          applicationId: 'dde-governance-hub',
          topUnit: seededTopUnit,
          tenantName: '先腾企业数字化租户',
          createdAt: seededNow - 50_000,
          lastOpenedAt: seededNow - 50_000,
        },
        {
          id: 'local-docs-supply-chain',
          vfsProjectId: 'local-docs-supply-chain',
          projectName: '智慧园区物资门户',
          displayName: '智慧园区物资门户',
          applicationId: 'campus-supply-portal',
          topUnit: 'supply-chain',
          tenantName: '智慧仓储示范租户',
          createdAt: seededNow - 100_000,
          lastOpenedAt: seededNow - 100_000,
        },
      ];

      const nodes = [
        {
          id: 'docs-folder-leave',
          name: '请假与出库',
          type: 'directory',
          parentId: null,
          path: '/请假与出库',
          sortOrder: 1000,
        },
        {
          id: seededFileId,
          name: '我的申请',
          type: 'file',
          docType: 'page',
          parentId: 'docs-folder-leave',
          path: '/请假与出库/我的申请.page.json',
          sortOrder: 1000,
          size: JSON.stringify(schema).length,
        },
        {
          id: 'docs-flow-approval',
          name: '物资出库多级会签流程',
          type: 'file',
          docType: 'flow',
          parentId: 'docs-folder-leave',
          path: '/请假与出库/物资出库多级会签流程.flow.json',
          sortOrder: 2000,
          size: JSON.stringify(flowDoc).length,
        },
        {
          id: 'docs-folder-api',
          name: '后台接口',
          type: 'directory',
          parentId: null,
          path: '/后台接口',
          sortOrder: 2000,
        },
        {
          id: 'docs-api-user-info',
          name: '出库单分页查询与脱敏',
          type: 'file',
          docType: 'api',
          parentId: 'docs-folder-api',
          path: '/后台接口/出库单分页查询与脱敏.api.json',
          sortOrder: 1000,
          size: JSON.stringify(apiDoc).length,
        },
        {
          id: 'docs-api-dde-governance',
          name: '增量水位同步与质量门禁',
          type: 'file',
          docType: 'api',
          parentId: 'docs-folder-api',
          path: '/后台接口/增量水位同步与质量门禁.api.json',
          sortOrder: 2000,
          size: JSON.stringify(ddeDoc).length,
        },
        {
          id: 'docs-folder-data',
          name: '数据与本体',
          type: 'directory',
          parentId: null,
          path: '/数据与本体',
          sortOrder: 3000,
        },
        {
          id: 'docs-db-warehouse',
          name: '仓储与同步核心模型',
          type: 'file',
          docType: 'tableDesign',
          parentId: 'docs-folder-data',
          path: '/数据与本体/仓储与同步核心模型.db.json',
          sortOrder: 1000,
          size: JSON.stringify(erDoc).length,
        },
        {
          id: 'docs-ontology-warehouse',
          name: '智慧仓储业务本体',
          type: 'file',
          docType: 'ontology',
          parentId: 'docs-folder-data',
          path: '/数据与本体/智慧仓储业务本体.ontology.json',
          sortOrder: 2000,
          size: JSON.stringify(ontologyDoc).length,
        },
        {
          id: 'docs-folder-hr',
          name: '人事相关',
          type: 'directory',
          parentId: null,
          path: '/人事相关',
          sortOrder: 4000,
        },
        {
          id: 'docs-page-monthly-attendance',
          name: '月度考勤明细统计',
          type: 'file',
          docType: 'page',
          parentId: 'docs-folder-hr',
          path: '/人事相关/月度考勤明细统计.page.json',
          sortOrder: 1000,
          size: JSON.stringify(schema).length,
        },
      ];

      const backendApplications = [
        {
          applicationId: seededAppId,
          appName: '考勤与仓储协同系统',
          topUnit: seededTopUnit,
          tenantName: '先腾企业数字化租户',
          appType: '后台应用',
          appStatus: 'normal',
          createTime: '2026-05-01 10:00:00',
          lastUpdateTime: '2026-05-12 09:40:00',
        },
        {
          applicationId: 'dde-governance-hub',
          appName: '数据中台治理中心',
          topUnit: seededTopUnit,
          tenantName: '先腾企业数字化租户',
          appType: '后台应用',
          appStatus: 'normal',
          createTime: '2026-05-02 10:00:00',
          lastUpdateTime: '2026-05-11 17:30:00',
        },
        {
          applicationId: 'campus-supply-portal',
          appName: '智慧园区物资门户',
          topUnit: 'supply-chain',
          tenantName: '智慧仓储示范租户',
          appType: '后台应用',
          appStatus: 'cloud',
          createTime: '2026-05-03 10:00:00',
          lastUpdateTime: '2026-05-10 09:30:00',
        },
      ];

      localStorage.clear();
      localStorage.setItem(
        'shenbi-docs-screenshot-backend-applications',
        JSON.stringify(backendApplications),
      );
      localStorage.setItem(
        'shenbi:workspace:shenbi-docs-screenshots:preferences:workbench',
        JSON.stringify({ theme: 'light', locale: 'zh-CN' }),
      );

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
      for (const entry of projects) {
        projectStore.put(entry);
      }
      registryTx.objectStore('meta').put({ key: 'active_project', value: projects[0] });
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
      contentStore.put({ fileId: seededFileId, content: schema, updatedAt: seededNow });
      contentStore.put({
        fileId: 'docs-page-monthly-attendance',
        content: { ...schema, id: 'docs-page-monthly-attendance' },
        updatedAt: seededNow,
      });
      contentStore.put({ fileId: 'docs-api-user-info', content: apiDoc, updatedAt: seededNow });
      contentStore.put({
        fileId: 'docs-api-dde-governance',
        content: ddeDoc,
        updatedAt: seededNow,
      });
      contentStore.put({ fileId: 'docs-flow-approval', content: flowDoc, updatedAt: seededNow });
      contentStore.put({ fileId: 'docs-db-warehouse', content: erDoc, updatedAt: seededNow });
      contentStore.put({
        fileId: 'docs-ontology-warehouse',
        content: ontologyDoc,
        updatedAt: seededNow,
      });
      await completeTransaction(vfsTx);
      vfsDb.close();
    },
    {
      applicationId,
      apiDdeGovernanceDocument,
      apiQueryDocument,
      databaseErDocument,
      demoSchema,
      fileId,
      flowDocument,
      now,
      ontologyDocument,
      projectId,
      topUnit,
    },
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

async function stabilize(page, delayMs = 550) {
  await page.evaluate(async () => {
    await document.fonts?.ready;
  });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(delayMs);
}

async function parkMouse(page) {
  await page.mouse.move(1596, 996);
  await page.waitForTimeout(180);
}

async function clickLeftTab(page, label) {
  const roleTab = page.getByRole('tab', { name: label, exact: true }).first();
  if (await roleTab.isVisible().catch(() => false)) {
    await roleTab.click({ timeout: 15_000 });
    await stabilize(page);
    return;
  }
  const buttonTab = page.locator('button, [role="button"]').filter({ hasText: label }).first();
  if (await buttonTab.isVisible().catch(() => false)) {
    await buttonTab.click({ timeout: 15_000 });
    await stabilize(page);
    return;
  }
  await page.getByText(label, { exact: true }).first().click({ timeout: 15_000 });
  await stabilize(page);
}

async function setAiAssistantOpen(page, shouldOpen) {
  const aiHeader = page.getByText('AI 智能助手', { exact: true }).first();
  const isOpen = await aiHeader.isVisible().catch(() => false);
  if (isOpen === shouldOpen) {
    return;
  }
  const aiToggleBtn = page
    .locator('button[aria-label*="AI 智能助手"], button[title*="AI 智能助手"]')
    .first();
  if (await aiToggleBtn.isVisible().catch(() => false)) {
    await aiToggleBtn.click({ timeout: 15_000 });
    await stabilize(page, 600);
    return;
  }
  const botIconBtn = page
    .locator('button')
    .filter({ has: page.locator('svg.lucide-bot') })
    .first();
  if (await botIconBtn.isVisible().catch(() => false)) {
    await botIconBtn.click({ timeout: 15_000 });
    await stabilize(page, 600);
  }
}

async function setConsoleOpen(page, shouldOpen) {
  const versionTab = page.getByText('版本管理', { exact: true }).last();
  const resourceTab = page.getByText('文件资源', { exact: true }).last();
  const problemsTab = page.locator('[data-shenbi-shortcut-area="console"], .console-panel').first();
  const isOpen =
    (await problemsTab.isVisible().catch(() => false)) ||
    (await versionTab.isVisible().catch(() => false)) ||
    (await resourceTab.isVisible().catch(() => false));
  if (isOpen === shouldOpen) {
    return;
  }
  const panelBottomBtn = page
    .locator('button')
    .filter({ has: page.locator('svg.lucide-panel-bottom') })
    .first();
  if (await panelBottomBtn.isVisible().catch(() => false)) {
    await panelBottomBtn.click({ timeout: 15_000 });
    await stabilize(page, 500);
  }
}

async function fitCanvasView(page) {
  const fitBtn = page
    .locator('button[aria-label*="自适应"], button[aria-label*="适屏"], button[title*="适屏"]')
    .first();
  if (await fitBtn.isVisible().catch(() => false)) {
    await fitBtn.click({ timeout: 5_000 });
    await stabilize(page, 400);
    return;
  }
  const railMaximize = page
    .locator('button')
    .filter({ has: page.locator('svg.lucide-scan, svg.lucide-maximize-2') })
    .first();
  if (await railMaximize.isVisible().catch(() => false)) {
    await railMaximize.click({ timeout: 5_000 });
    await stabilize(page, 400);
  }
}

async function getInspectorClip(page) {
  const inspector = page.locator('[data-shenbi-shortcut-area="inspector"]').first();
  const box = await inspector.boundingBox().catch(() => null);
  if (!box) {
    return screenshotSpecs.inspector;
  }
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));
  return {
    x,
    y,
    width: Math.min(1600 - x, Math.ceil(box.width)),
    height: Math.min(972 - y, Math.ceil(box.height)),
  };
}

async function clickInspectorTab(page, label, fallbackIndex) {
  const inspector = page.locator('[data-shenbi-shortcut-area="inspector"]').first();
  const tabByName = inspector.getByText(label, { exact: true }).first();
  if (await tabByName.isVisible().catch(() => false)) {
    await tabByName.click({ timeout: 15_000 });
    await stabilize(page);
    return;
  }
  const box = await inspector.boundingBox();
  if (!box) {
    throw new Error('Inspector panel is not visible');
  }
  await page.mouse.click(box.x + box.width * ((fallbackIndex + 0.5) / 4), box.y + 16);
  await stabilize(page);
}

async function selectCanvasComponent(page) {
  await clickLeftTab(page, '大纲');
  const nodeInOutline = page.getByText(/createButton|新建申请/).first();
  if (await nodeInOutline.isVisible().catch(() => false)) {
    await nodeInOutline.click({ timeout: 15_000 });
    await stabilize(page, 350);
  }
  await clickLeftTab(page, '组件');
}

async function clickActivity(page, label) {
  const exactBtn = page.locator(`button[aria-label="${label}"]`).first();
  if (await exactBtn.isVisible().catch(() => false)) {
    await exactBtn.click({ timeout: 30_000 });
    await stabilize(page);
    return;
  }
  await page
    .getByRole('button', { name: new RegExp(label) })
    .first()
    .click({ timeout: 30_000 });
  await stabilize(page);
}

async function ensureActivityPanelOpen(page, label) {
  await clickActivity(page, label);
}

async function clickConsoleTab(page, label) {
  await setConsoleOpen(page, true);
  const consoleArea = page.locator('[data-shenbi-shortcut-area="console"], .console-panel').first();
  if (await consoleArea.isVisible().catch(() => false)) {
    const inConsole = consoleArea.getByText(label, { exact: true }).first();
    if (await inConsole.isVisible().catch(() => false)) {
      await inConsole.click({ timeout: 15_000 });
      await stabilize(page);
      return;
    }
  }
  await page.getByText(label, { exact: true }).last().click({ timeout: 30_000 });
  await stabilize(page);
}

async function openFileFromTree(page, folderName, fileName) {
  await ensureActivityPanelOpen(page, '文件');
  let file = page.getByText(fileName, { exact: true }).first();
  if (!(await file.isVisible().catch(() => false))) {
    const folder = page.getByText(folderName, { exact: true }).first();
    if (!(await folder.isVisible().catch(() => false))) {
      await clickActivity(page, '文件');
    }
    await folder.click({ timeout: 30_000 });
    await stabilize(page, 350);
    file = page.getByText(fileName, { exact: true }).first();
  }
  await file.click({ timeout: 30_000 });
  await stabilize(page, 700);
}

async function openProjectMenu(page) {
  await page
    .getByRole('button', { name: /考勤与仓储协同系统|文档截图演示项目/ })
    .first()
    .click({ timeout: 30_000 });
  await stabilize(page, 400);
}

async function saveScreenshot(page, name, clip, group = 'page-designer', keepPointer = false) {
  if (!keepPointer) {
    await parkMouse(page);
  }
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
    const page = await browser.newPage({
      viewport: { width: 1600, height: 1000 },
      deviceScaleFactor: 1.5,
    });
    page.on('console', (message) => {
      const text = message.text();
      if (message.type() === 'error' || text.includes('Error')) {
        console.log(`[browser:${message.type()}] ${text}`);
      }
    });
    page.on('pageerror', (error) => {
      console.log(`[browser:pageerror] ${error.message}`);
    });

    await installMockBackendRoutes(page);

    await runStep(page, 'seed-project', async () => {
      await seedProject(page);
      await installScreenshotAppRoute(page);
      await page.goto(`${baseUrl}/__docs_screenshot__?id=${projectId}&appId=${applicationId}`, {
        waitUntil: 'domcontentloaded',
      });
      await openFileFromTree(page, '请假与出库', '我的申请');
      await page.locator('.device-preview-bar').waitFor({ state: 'visible', timeout: 60_000 });
      await stabilize(page, 800);
    });

    await runStep(page, 'ai-agents-panel', async () => {
      await setAiAssistantOpen(page, true);
      await saveScreenshot(page, 'ai-agents-panel', screenshotSpecs.overview, 'ide-shell');
      await setAiAssistantOpen(page, false);
    });

    await runStep(page, 'top-bar', async () => {
      await saveScreenshot(page, 'top-bar', screenshotSpecs.topBar, 'ide-shell');
    });

    await runStep(page, 'project-menu', async () => {
      await openProjectMenu(page);
      await saveScreenshot(page, 'project-menu', screenshotSpecs.projectMenu, 'ide-shell', true);
      await page.keyboard.press('Escape');
      await stabilize(page, 350);
    });

    await runStep(page, 'file-tree', async () => {
      await openFileFromTree(page, '后台接口', '出库单分页查询与脱敏');
      await openFileFromTree(page, '数据与本体', '仓储与同步核心模型');
      await openFileFromTree(page, '请假与出库', '我的申请');
      await saveScreenshot(page, 'file-tree', screenshotSpecs.fileTree, 'project-resources');
    });

    await runStep(page, 'activity-bar', async () => {
      await saveScreenshot(page, 'activity-bar', screenshotSpecs.activityBar, 'ide-shell');
    });

    await runStep(page, 'overview', async () => {
      await selectCanvasComponent(page);
      await setConsoleOpen(page, true);
      await saveScreenshot(page, 'overview', screenshotSpecs.overview);
      await setConsoleOpen(page, false);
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

    await runStep(page, 'inspector-tabs', async () => {
      await selectCanvasComponent(page);
      const inspectorClip = await getInspectorClip(page);
      await clickInspectorTab(page, '属性', 0);
      await saveScreenshot(page, 'inspector-props', inspectorClip);
      await clickInspectorTab(page, '事件', 1);
      await saveScreenshot(page, 'inspector-events', inspectorClip);
      await clickInspectorTab(page, '高级', 2);
      await saveScreenshot(page, 'inspector-logic', inspectorClip);
      await clickInspectorTab(page, '样式', 3);
      await saveScreenshot(page, 'inspector-style', inspectorClip);
    });

    await runStep(page, 'file-resources', async () => {
      await clickConsoleTab(page, '文件资源');
      await saveScreenshot(
        page,
        'file-resources',
        screenshotSpecs.consolePanel,
        'project-resources',
      );
      await setConsoleOpen(page, false);
    });

    await runStep(page, 'api-gateway-panels', async () => {
      await setAiAssistantOpen(page, false);
      await openFileFromTree(page, '后台接口', '出库单分页查询与脱敏');
      await fitCanvasView(page);
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'components-panel', screenshotSpecs.leftPanel, 'api-gateway');
      await clickLeftTab(page, '大纲');
      await saveScreenshot(page, 'outline-panel', screenshotSpecs.leftPanel, 'api-gateway');
      await clickLeftTab(page, '上下文');
      await saveScreenshot(page, 'context-panel', screenshotSpecs.leftPanel, 'api-gateway');
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'canvas', screenshotSpecs.canvasTools, 'api-gateway');

      await clickConsoleTab(page, '日志与状态');
      await stabilize(page, 600);
      await saveScreenshot(page, 'api-logs', screenshotSpecs.consolePanel, 'runtime-debug');
      await setConsoleOpen(page, false);
    });

    await runStep(page, 'dde-governance-canvas', async () => {
      await setAiAssistantOpen(page, false);
      await openFileFromTree(page, '后台接口', '增量水位同步与质量门禁');
      await fitCanvasView(page);
      await clickLeftTab(page, '大纲');
      const checkNodeOutline = page.getByText('库存非负与主键校验').first();
      if (await checkNodeOutline.isVisible().catch(() => false)) {
        await checkNodeOutline.click({ timeout: 10_000, force: true });
        await stabilize(page, 400);
      }
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'dde-sync-governance', screenshotSpecs.overview, 'api-gateway');
    });

    await runStep(page, 'workflow-panels', async () => {
      await setAiAssistantOpen(page, false);
      await openFileFromTree(page, '请假与出库', '物资出库多级会签流程');
      await fitCanvasView(page);
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'components-panel', screenshotSpecs.leftPanel, 'workflow');
      await clickLeftTab(page, '大纲');
      await saveScreenshot(page, 'outline-panel', screenshotSpecs.leftPanel, 'workflow');
      const countersignInOutline = page.getByText('三人并行会签 (S)').first();
      if (await countersignInOutline.isVisible().catch(() => false)) {
        await countersignInOutline.click({ timeout: 10_000, force: true });
        await stabilize(page, 450);
      }
      await clickLeftTab(page, '上下文');
      await saveScreenshot(page, 'context-panel', screenshotSpecs.leftPanel, 'workflow');
      await clickLeftTab(page, '组件');
      await saveScreenshot(page, 'canvas', screenshotSpecs.canvasTools, 'workflow');

      const countersignNode = page
        .locator('.react-flow__node')
        .filter({ hasText: '三人并行会签 (S)' })
        .first();
      if (await countersignNode.isVisible().catch(() => false)) {
        await countersignNode.click({ timeout: 10_000, force: true });
        await stabilize(page, 500);
      }
      await saveScreenshot(page, 'approval-rule-inspector', screenshotSpecs.overview, 'workflow');
    });

    await runStep(page, 'database-er-canvas', async () => {
      await setAiAssistantOpen(page, false);
      await openFileFromTree(page, '数据与本体', '仓储与同步核心模型');
      await stabilize(page, 600);
      const ignoreBtn = page.getByText('忽略并继续', { exact: true }).first();
      if (await ignoreBtn.isVisible().catch(() => false)) {
        await ignoreBtn.click({ timeout: 5_000 });
        await stabilize(page, 450);
      }
      const autoArrangeBtn = page
        .locator('button')
        .filter({ has: page.locator('svg.lucide-layout-grid') })
        .first();
      if (await autoArrangeBtn.isVisible().catch(() => false)) {
        await autoArrangeBtn.click({ timeout: 5_000 });
        await stabilize(page, 450);
      }
      await fitCanvasView(page);
      await setConsoleOpen(page, true);
      const designTab = page.getByText('设计', { exact: true }).last();
      if (await designTab.isVisible().catch(() => false)) {
        await designTab.click({ timeout: 10_000 });
        await stabilize(page, 400);
      }
      const firstTableCard = page.getByText('T_OUTBOUND_ORDER').first();
      if (await firstTableCard.isVisible().catch(() => false)) {
        await firstTableCard.click({ timeout: 10_000, force: true });
        await stabilize(page, 500);
      }
      await saveScreenshot(page, 'database-er-canvas', screenshotSpecs.overview, 'data-permission');
    });

    await runStep(page, 'ontology-canvas', async () => {
      await setAiAssistantOpen(page, false);
      await openFileFromTree(page, '数据与本体', '智慧仓储业务本体');
      await fitCanvasView(page);
      await setConsoleOpen(page, true);
      await stabilize(page, 700);
      await saveScreenshot(page, 'ontology-canvas', screenshotSpecs.overview, 'data-permission');
      await setConsoleOpen(page, false);
    });

    await runStep(page, 'configuration-and-permission', async () => {
      await setAiAssistantOpen(page, false);
      await clickActivity(page, '配置与管理');
      const dictNav = page.getByText('数据字典', { exact: true }).first();
      if (await dictNav.isVisible().catch(() => false)) {
        await dictNav.click({ timeout: 15_000 });
        await stabilize(page, 600);
      }
      await saveScreenshot(
        page,
        'dictionary-center',
        screenshotSpecs.workbenchPanel,
        'data-permission',
      );

      const permNav = page.getByText('权限管理', { exact: true }).first();
      if (await permNav.isVisible().catch(() => false)) {
        await permNav.click({ timeout: 15_000 });
        await stabilize(page, 600);
      }
      await saveScreenshot(
        page,
        'permission-center',
        screenshotSpecs.workbenchPanel,
        'data-permission',
      );
    });

    await runStep(page, 'issues-workbench', async () => {
      await clickActivity(page, '任务');
      await stabilize(page, 700);
      await saveScreenshot(
        page,
        'issues-workbench',
        screenshotSpecs.workbenchPanel,
        'project-resources',
      );
    });

    await runStep(page, 'version-workbench', async () => {
      await clickActivity(page, '版本与发布（Git）');
      await stabilize(page, 700);
      await saveScreenshot(
        page,
        'version-workbench',
        screenshotSpecs.overview,
        'project-resources',
      );
    });

    await runStep(page, 'runtime-monitor', async () => {
      await clickActivity(page, '运行与监控');
      const projectStatsNav = page.getByText('项目统计', { exact: true }).first();
      if (await projectStatsNav.isVisible().catch(() => false)) {
        await projectStatsNav.click({ timeout: 15_000 });
      }
      await stabilize(page, 700);
      await saveScreenshot(page, 'runtime-monitor', screenshotSpecs.overview, 'runtime-debug');
    });

    await runStep(page, 'settings-panel', async () => {
      const settingsBtn = page
        .locator('button')
        .filter({ has: page.locator('svg.lucide-settings') })
        .first();
      if (await settingsBtn.isVisible().catch(() => false)) {
        await settingsBtn.click({ timeout: 15_000 });
      } else {
        await clickActivity(page, '设置');
      }
      await stabilize(page, 700);
      await saveScreenshot(page, 'settings-panel', screenshotSpecs.overview, 'ide-shell');
    });

    await runStep(page, 'business-assistant-runtime', async () => {
      await page.goto(`${baseUrl}/__docs_screenshot__?view=business-assistant`, {
        waitUntil: 'domcontentloaded',
      });
      await stabilize(page, 900);
      await saveScreenshot(page, 'business-assistant', screenshotSpecs.overview, 'runtime-debug');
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
