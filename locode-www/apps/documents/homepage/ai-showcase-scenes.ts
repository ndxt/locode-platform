export type ShowcaseCase = 'page' | 'gateway' | 'workflow';
export interface ShowcaseNode {
  id: string;
  label: string;
  detail: string;
  x: number;
  y: number;
  color: string;
  icon: string;
}
export interface ShowcaseEdge {
  path: string;
  after: number;
  label?: string;
  x?: number;
  y?: number;
}

/** Authored demonstration fragments, never submitted as project artifacts. */
export const showcaseScenes = {
  page: {
    title: '考勤审批工作台',
    file: '考勤审批.page.json',
    language: 'PAGE SCHEMA',
    question: '帮我搭一个考勤审批页面，有部门筛选、状态统计和申请列表。',
    response:
      '我会沿用当前应用的数据字段，先搭建统计区和筛选栏，再补上申请列表。生成的页面可以继续在画布中编辑。',
    result: '统计卡片、部门筛选与审批列表已呈现',
    code: `{
  "name": "考勤审批工作台",
  "body": {
    "component": "Container",
    "children": [
      { "component": "Typography.Title",
        "children": "考勤审批工作台" },
      { "component": "Statistic",
        "props": { "title": "待审批", "value": 12 } },
      { "component": "Select",
        "props": { "placeholder": "选择部门" } },
      { "component": "Table",
        "props": {
          "dataSource": "{{state.applications}}",
          "columns": [
            { "title": "申请人", "dataIndex": "applicant" },
            { "title": "审批状态", "dataIndex": "status" }
          ]
        }
      }
    ]
  }
}`,
    nodes: [] as ShowcaseNode[],
    edges: [] as ShowcaseEdge[],
  },
  gateway: {
    title: '申请查询接口',
    file: '申请查询.api.json',
    language: 'GATEWAY GRAPH',
    question: '编排一个申请查询接口，按部门筛选，查询结果先脱敏再返回。',
    response:
      '我会把查询、数据脱敏与响应组装串到同一张接口画布上，连接输入输出端口，保留后续调试与调整入口。',
    result: '查询、脱敏与响应节点已连接',
    code: `{
  "type": "api-gateway",
  "name": "申请查询接口",
  "nodes": [
    { "id": "start", "kind": "start" },
    { "id": "query", "kind": "sql-query",
      "config": {
        "querySql": "SELECT * FROM attendance_apply WHERE 1=1 [department| AND dept_code = :department]",
        "queryParams": { "department": "研发部" }
      }
    },
    { "id": "mask", "kind": "desensitize" },
    { "id": "result", "kind": "end" }
  ],
  "edges": [
    { "source": "start", "target": "query" },
    { "source": "query", "target": "mask" },
    { "source": "mask", "target": "result" }
  ]
}`,
    nodes: [
      {
        id: 'start',
        label: '接收请求',
        detail: 'GET /attendance/list',
        x: 180,
        y: 100,
        color: '#6988aa',
        icon: '▶',
      },
      {
        id: 'query',
        label: '部门申请查询',
        detail: 'SQL QUERY · department',
        x: 490,
        y: 100,
        color: '#3985d9',
        icon: '▤',
      },
      {
        id: 'mask',
        label: '敏感字段脱敏',
        detail: 'DESENSITIZE · mobile',
        x: 490,
        y: 310,
        color: '#8b5bd5',
        icon: '◈',
      },
      {
        id: 'result',
        label: '返回查询结果',
        detail: 'RESPONSE · records',
        x: 180,
        y: 310,
        color: '#db6573',
        icon: '■',
      },
    ] satisfies ShowcaseNode[],
    edges: [
      { path: 'M275 100 H395', after: 1, label: '请求参数', x: 335, y: 82 },
      { path: 'M490 139 V271', after: 2, label: '查询数据', x: 528, y: 207 },
      { path: 'M395 310 H275', after: 3, label: '脱敏结果', x: 335, y: 293 },
    ] satisfies ShowcaseEdge[],
  },
  workflow: {
    title: '出库审批流程',
    file: '出库审批.flow.json',
    language: 'WORKFLOW GRAPH',
    question: '设计一个出库审批流，主管初审后仓库和财务并行审批，汇聚后登记出库。',
    response:
      '我会展开并行分支，让仓库与财务分别办理，再通过汇聚节点衔接出库登记。你可以在流程设计器继续配置办理人和流转规则。',
    result: '并行审批与汇聚路径已展开',
    code: `{
  "type": "workflow-flow",
  "attrs": { "flowName": "出库审批流程" },
  "nodes": [
    { "id": "start", "type": "start" },
    { "id": "review", "type": "commonly",
      "properties": { "nodeName": "主管初审" } },
    { "id": "parallel", "type": "parallel" },
    { "id": "warehouse", "type": "commonly",
      "properties": { "nodeName": "仓库审批" } },
    { "id": "finance", "type": "commonly",
      "properties": { "nodeName": "财务审批" } },
    { "id": "join", "type": "converge" },
    { "id": "register", "type": "auto",
      "properties": { "nodeName": "登记出库" } },
    { "id": "end", "type": "end" }
  ]
}`,
    nodes: [
      { id: 'start', label: '开始', detail: 'SUBMIT', x: 90, y: 75, color: '#6988aa', icon: '▶' },
      {
        id: 'review',
        label: '主管初审',
        detail: 'REVIEW',
        x: 310,
        y: 75,
        color: '#748ca8',
        icon: '♙',
      },
      {
        id: 'parallel',
        label: '并行分支',
        detail: 'PARALLEL',
        x: 550,
        y: 75,
        color: '#8b5bd5',
        icon: '⑂',
      },
      {
        id: 'warehouse',
        label: '仓库审批',
        detail: 'WAREHOUSE',
        x: 330,
        y: 230,
        color: '#748ca8',
        icon: '♙',
      },
      {
        id: 'finance',
        label: '财务审批',
        detail: 'FINANCE',
        x: 550,
        y: 230,
        color: '#748ca8',
        icon: '♙',
      },
      {
        id: 'join',
        label: '会签汇聚',
        detail: 'CONVERGE',
        x: 550,
        y: 385,
        color: '#8b5bd5',
        icon: '⋈',
      },
      {
        id: 'register',
        label: '登记出库',
        detail: 'AUTO ACTION',
        x: 310,
        y: 385,
        color: '#8b5bd5',
        icon: '⚙',
      },
      { id: 'end', label: '结束', detail: 'COMPLETE', x: 90, y: 385, color: '#db6573', icon: '■' },
    ] satisfies ShowcaseNode[],
    edges: [
      { path: 'M170 75 H230', after: 1 },
      { path: 'M390 75 H470', after: 2 },
      { path: 'M550 110 V152 Q550 164 538 164 H342 Q330 164 330 176 V195', after: 3 },
      { path: 'M550 110 V195', after: 4 },
      { path: 'M330 265 V307 Q330 319 342 319 H538 Q550 319 550 331 V350', after: 5 },
      { path: 'M550 265 V350', after: 5 },
      { path: 'M470 385 H390', after: 6 },
      { path: 'M230 385 H170', after: 7 },
    ] satisfies ShowcaseEdge[],
  },
};

export const showcaseOrder: ShowcaseCase[] = ['page', 'gateway', 'workflow'];
