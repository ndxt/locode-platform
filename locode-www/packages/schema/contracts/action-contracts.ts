// ---------------------------------------------------------------------------
// ACTION_CONTRACTS — Complete registry of all Action types.
// Single source of truth for editor UI, AI prompt generation, and validation.
// ---------------------------------------------------------------------------

import type { ActionContract } from '../types/action-contract';

// ─── State & Invocation ───────────────────────────────────────────────────────

const setState: ActionContract = {
  type: 'setState',
  displayName: '设置状态',
  displayNameEn: 'Set State',
  description: '修改页面状态变量的值',
  descriptionEn: 'Update a page state variable',
  group: 'state',
  icon: 'Activity',
  color: '#22c55e',
  params: {
    key: {
      name: 'key',
      type: 'string',
      required: true,
      description: '状态变量名',
      descriptionEn: 'State variable name',
    },
    value: {
      name: 'value',
      type: 'PropValue',
      required: true,
      description: '新的值（支持表达式）',
      descriptionEn: 'New value (supports expressions)',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'setState', key: '', value: '' },
};

const callMethod: ActionContract = {
  type: 'callMethod',
  displayName: '调用方法',
  displayNameEn: 'Call Method',
  description: '调用页面中定义的其他方法',
  descriptionEn: 'Invoke another method defined on the page',
  group: 'state',
  icon: 'Play',
  color: '#3b82f6',
  params: {
    name: {
      name: 'name',
      type: 'string',
      required: true,
      description: '方法名',
      descriptionEn: 'Method name',
    },
    params: {
      name: 'params',
      type: 'object',
      required: false,
      description: '传入参数',
      descriptionEn: 'Method parameters',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'callMethod', name: '' },
};

const callModuleMethod: ActionContract = {
  type: 'callModuleMethod',
  displayName: '调用模块方法',
  displayNameEn: 'Call Module Method',
  description: '调用嵌套 Model 子页面中定义的方法',
  descriptionEn: 'Invoke a method on a nested Model sub-page runtime',
  group: 'state',
  icon: 'BoxSelect',
  color: '#3b82f6',
  async: true,
  params: {
    moduleNodeId: {
      name: 'moduleNodeId',
      type: 'string',
      required: true,
      description: 'Model 组件节点 id（与 data-shenbi-node-id 一致）',
      descriptionEn: 'Model component node id (matches data-shenbi-node-id)',
    },
    name: {
      name: 'name',
      type: 'string',
      required: true,
      description: '子页面方法名',
      descriptionEn: 'Sub-page method name',
    },
    params: {
      name: 'params',
      type: 'object',
      required: false,
      description: '传入参数',
      descriptionEn: 'Method parameters',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'callModuleMethod', moduleNodeId: '', name: '' },
};

const callProp: ActionContract = {
  type: 'callProp',
  displayName: '调用属性回调',
  displayNameEn: 'Call Prop',
  description: '触发组件暴露的属性回调',
  descriptionEn: 'Trigger a callback prop exposed by a component',
  group: 'state',
  icon: 'ArrowRight',
  color: '#94a3b8',
  params: {
    name: {
      name: 'name',
      type: 'string',
      required: true,
      description: '属性名',
      descriptionEn: 'Prop name',
    },
    args: {
      name: 'args',
      type: 'array',
      required: false,
      description: '回调参数列表',
      descriptionEn: 'Callback arguments',
    },
  },
  defaultTemplate: { type: 'callProp', name: '' },
};

// ─── Data ─────────────────────────────────────────────────────────────────────

const fetch_: ActionContract = {
  type: 'fetch',
  displayName: 'HTTP 请求',
  displayNameEn: 'HTTP Fetch',
  description: '发送 HTTP 请求获取或提交数据',
  descriptionEn: 'Send an HTTP request to fetch or submit data',
  group: 'data',
  icon: 'Globe',
  color: '#10b981',
  async: true,
  params: {
    datasource: {
      name: 'datasource',
      type: 'string',
      required: false,
      description: '引用已定义的 DataSource',
      descriptionEn: 'Reference a defined DataSource',
    },
    method: {
      name: 'method',
      type: 'enum',
      required: false,
      default: 'GET',
      enum: [
        { value: 'GET', label: 'GET' },
        { value: 'POST', label: 'POST' },
        { value: 'PUT', label: 'PUT' },
        { value: 'PATCH', label: 'PATCH' },
        { value: 'DELETE', label: 'DELETE' },
      ],
      description: 'HTTP 方法',
      descriptionEn: 'HTTP method',
    },
    url: {
      name: 'url',
      type: 'PropValue',
      required: false,
      description: '请求地址',
      descriptionEn: 'Request URL',
      allowExpression: true,
    },
    headers: {
      name: 'headers',
      type: 'object',
      required: false,
      description: '请求头',
      descriptionEn: 'Request headers',
    },
    params: {
      name: 'params',
      type: 'object',
      required: false,
      description: '查询参数',
      descriptionEn: 'Query params',
    },
    data: {
      name: 'data',
      type: 'PropValue',
      required: false,
      description: '请求体',
      descriptionEn: 'Request body',
      allowExpression: true,
    },
  },
  subChains: [
    {
      name: 'onSuccess',
      description: '请求成功后执行',
      descriptionEn: 'Execute on success',
      contextInjections: [
        { name: 'response', type: 'any', description: '响应数据', descriptionEn: 'Response data' },
      ],
    },
    {
      name: 'onError',
      description: '请求失败后执行',
      descriptionEn: 'Execute on error',
      contextInjections: [
        { name: 'error', type: 'Error', description: '错误对象', descriptionEn: 'Error object' },
      ],
    },
    {
      name: 'onFinally',
      description: '请求完成后执行（无论成败）',
      descriptionEn: 'Execute after completion',
      contextInjections: [
        { name: 'response', type: 'any', description: '响应数据' },
        { name: 'error', type: 'Error | undefined', description: '错误对象' },
      ],
    },
  ],
  defaultTemplate: { type: 'fetch', method: 'GET', url: '' },
};

const callGateway: ActionContract = {
  type: 'callGateway',
  displayName: '调用 Gateway',
  displayNameEn: 'Call Gateway',
  description: '调用后端 Gateway 接口',
  descriptionEn: 'Invoke a backend Gateway endpoint',
  group: 'data',
  icon: 'Network',
  color: '#8b5cf6',
  async: true,
  params: {
    method: {
      name: 'method',
      type: 'enum',
      required: false,
      default: 'GET',
      enum: [
        { value: 'GET', label: 'GET' },
        { value: 'POST', label: 'POST' },
        { value: 'PUT', label: 'PUT' },
        { value: 'DELETE', label: 'DELETE' },
      ],
      description: 'HTTP 方法',
      descriptionEn: 'HTTP method',
    },
    gatewayFileId: {
      name: 'gatewayFileId',
      type: 'PropValue',
      required: true,
      description: 'Gateway 文件 ID',
      descriptionEn: 'Gateway file ID',
      allowExpression: true,
    },
    params: {
      name: 'params',
      type: 'object',
      required: false,
      description: '请求参数',
      descriptionEn: 'Request query params',
    },
    data: {
      name: 'data',
      type: 'PropValue',
      required: false,
      description: 'POST/PUT JSON 请求体；GET/DELETE 不发送',
      descriptionEn: 'POST/PUT JSON request body; not sent for GET/DELETE',
      allowExpression: true,
    },
  },
  subChains: [
    {
      name: 'onSuccess',
      description: '调用成功后执行',
      descriptionEn: 'Execute on success',
      contextInjections: [{ name: 'response', type: 'any', description: '响应数据' }],
    },
    {
      name: 'onError',
      description: '调用失败后执行',
      descriptionEn: 'Execute on error',
      contextInjections: [{ name: 'error', type: 'Error', description: '错误对象' }],
    },
    { name: 'onFinally', description: '调用完成后执行', descriptionEn: 'Execute after completion' },
  ],
  defaultTemplate: { type: 'callGateway', method: 'GET', gatewayFileId: '' },
};

const downloadGateway: ActionContract = {
  type: 'downloadGateway',
  displayName: '下载 Gateway 文件',
  displayNameEn: 'Download Gateway File',
  description: '调用后端 Gateway 文件接口并下载返回的文件流',
  descriptionEn: 'Invoke a backend Gateway file endpoint and download its file response',
  group: 'data',
  icon: 'Download',
  color: '#22c55e',
  async: true,
  params: {
    method: {
      name: 'method',
      type: 'enum',
      required: false,
      default: 'GET',
      enum: [
        { value: 'GET', label: 'GET' },
        { value: 'POST', label: 'POST' },
        { value: 'PUT', label: 'PUT' },
        { value: 'DELETE', label: 'DELETE' },
      ],
      description: 'HTTP 方法',
      descriptionEn: 'HTTP method',
    },
    gatewayFileId: {
      name: 'gatewayFileId',
      type: 'PropValue',
      required: true,
      description: 'Gateway 文件 ID',
      descriptionEn: 'Gateway file ID',
      allowExpression: true,
    },
    params: {
      name: 'params',
      type: 'object',
      required: false,
      description: '请求参数',
      descriptionEn: 'Request query params',
    },
    data: {
      name: 'data',
      type: 'PropValue',
      required: false,
      description: 'POST/PUT JSON 请求体；GET/DELETE 不发送',
      descriptionEn: 'POST/PUT JSON request body; not sent for GET/DELETE',
      allowExpression: true,
    },
    filename: {
      name: 'filename',
      type: 'PropValue',
      required: false,
      description: '下载文件名',
      descriptionEn: 'Download filename',
      allowExpression: true,
    },
  },
  subChains: [
    {
      name: 'onSuccess',
      description: '下载成功后执行',
      descriptionEn: 'Execute on success',
      contextInjections: [
        {
          name: 'response',
          type: 'any',
          description: '下载结果',
          descriptionEn: 'Download result',
        },
      ],
    },
    {
      name: 'onError',
      description: '下载失败后执行',
      descriptionEn: 'Execute on error',
      contextInjections: [
        { name: 'error', type: 'Error', description: '错误对象', descriptionEn: 'Error object' },
      ],
    },
    { name: 'onFinally', description: '调用完成后执行', descriptionEn: 'Execute after completion' },
  ],
  defaultTemplate: { type: 'downloadGateway', method: 'GET', gatewayFileId: '' },
};

// ─── Navigation ───────────────────────────────────────────────────────────────

const navigate: ActionContract = {
  type: 'navigate',
  displayName: '页面跳转',
  displayNameEn: 'Navigate',
  description: '页面路由跳转',
  descriptionEn: 'Navigate to a different page route',
  group: 'nav',
  icon: 'Navigation',
  color: 'var(--color-primary-bg)',
  params: {
    to: {
      name: 'to',
      type: 'PropValue',
      required: false,
      description:
        '跳转目标；对象可附加 workspace: {target: current/tab, reuse: match/never, key?, title?, refresh?}，不进入业务参数',
      descriptionEn:
        'Route target; optional workspace metadata: target current/tab, reuse match/never, key, title, refresh',
      allowExpression: true,
    },
    replace: {
      name: 'replace',
      type: 'boolean',
      required: false,
      default: false,
      description: '替换当前历史',
      descriptionEn: 'Replace current history entry',
    },
    back: {
      name: 'back',
      type: 'boolean',
      required: false,
      default: false,
      description: '返回上一页',
      descriptionEn: 'Go back to previous page',
    },
    result: {
      name: 'result',
      type: 'PropValue',
      required: false,
      description: '返回结果，仅 back 时传给上一个移动端缓存页',
      descriptionEn: 'Return payload delivered to the previous cached mobile route when going back',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'navigate', to: '' },
};

const refreshTabs: ActionContract = {
  type: 'refreshTabs',
  displayName: '通知页签刷新数据',
  displayNameEn: 'Refresh workspace tab data',
  description: '通知来源页签、指定业务键或指定页面的已开页签执行 onRefresh；后台页激活后合并刷新',
  descriptionEn:
    'Request onRefresh on the opener or matching open tabs; inactive tabs refresh when activated',
  group: 'nav',
  icon: 'RefreshCw',
  color: 'var(--color-primary-bg)',
  params: {
    target: {
      name: 'target',
      type: 'PropValue',
      required: false,
      allowExpression: true,
      description: '省略或 opener：来源实例；{key}：匹配业务键；{pageId}：该页面全部已开实例',
      descriptionEn: 'opener (default), {key}, or {pageId}; never opens or reloads a page',
    },
  },
  defaultTemplate: { type: 'refreshTabs', target: 'opener' },
};

const setQuery: ActionContract = {
  type: 'setQuery',
  displayName: '修改 URL 参数',
  displayNameEn: 'Set Query',
  description: '修改 URL 查询参数',
  descriptionEn: 'Update URL query parameters',
  group: 'nav',
  icon: 'Link',
  color: 'var(--color-primary-bg)',
  params: {
    query: {
      name: 'query',
      type: 'object',
      required: true,
      description: '查询参数键值对',
      descriptionEn: 'Query key-value pairs',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'setQuery', query: {} },
};

const openUrl: ActionContract = {
  type: 'openUrl',
  displayName: '打开外部链接',
  displayNameEn: 'Open URL',
  description: '在新窗口或当前窗口打开外部 URL',
  descriptionEn: 'Open an external URL in a new or current window',
  group: 'nav',
  icon: 'ExternalLink',
  color: '#0ea5e9',
  params: {
    url: {
      name: 'url',
      type: 'PropValue',
      required: true,
      description: 'URL 地址',
      descriptionEn: 'URL to open',
      allowExpression: true,
    },
    newTab: {
      name: 'newTab',
      type: 'boolean',
      required: false,
      default: true,
      description: '是否在新标签页打开',
      descriptionEn: 'Open in new tab',
    },
  },
  defaultTemplate: { type: 'openUrl', url: '', newTab: true },
};

// ─── Feedback ─────────────────────────────────────────────────────────────────

const message: ActionContract = {
  type: 'message',
  displayName: '消息提示',
  displayNameEn: 'Message',
  description: '全局消息提示 (Message)',
  descriptionEn: 'Show a global message toast',
  group: 'feedback',
  icon: 'MessageSquare',
  color: '#0ea5e9',
  params: {
    level: {
      name: 'level',
      type: 'enum',
      required: false,
      default: 'info',
      enum: [
        { value: 'info', label: '信息' },
        { value: 'success', label: '成功' },
        { value: 'warning', label: '警告' },
        { value: 'error', label: '错误' },
        { value: 'loading', label: '加载中' },
      ],
      description: '消息等级',
      descriptionEn: 'Message level',
    },
    content: {
      name: 'content',
      type: 'PropValue',
      required: true,
      description: '消息内容',
      descriptionEn: 'Message content',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'message', level: 'info', content: '' },
};

const notification: ActionContract = {
  type: 'notification',
  displayName: '通知提醒',
  displayNameEn: 'Notification',
  description: '右侧通知提醒 (Notification)',
  descriptionEn: 'Show a notification in the corner',
  group: 'feedback',
  icon: 'Bell',
  color: '#f59e0b',
  params: {
    level: {
      name: 'level',
      type: 'enum',
      required: false,
      default: 'info',
      enum: [
        { value: 'info', label: '信息' },
        { value: 'success', label: '成功' },
        { value: 'warning', label: '警告' },
        { value: 'error', label: '错误' },
      ],
      description: '通知等级',
      descriptionEn: 'Notification level',
    },
    message: {
      name: 'message',
      type: 'PropValue',
      required: true,
      description: '通知标题',
      descriptionEn: 'Notification title',
      allowExpression: true,
    },
    description: {
      name: 'description',
      type: 'PropValue',
      required: false,
      description: '通知详情',
      descriptionEn: 'Notification description',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'notification', level: 'info', message: '' },
};

const confirm: ActionContract = {
  type: 'confirm',
  displayName: '确认弹窗',
  displayNameEn: 'Confirm',
  description: '危险操作确认弹窗',
  descriptionEn: 'Show a confirmation dialog',
  group: 'feedback',
  icon: 'AlertCircle',
  color: '#d97706',
  params: {
    confirmType: {
      name: 'confirmType',
      type: 'enum',
      required: false,
      default: 'confirm',
      enum: [
        { value: 'confirm', label: '确认' },
        { value: 'info', label: '信息' },
        { value: 'success', label: '成功' },
        { value: 'warning', label: '警告' },
        { value: 'error', label: '错误' },
      ],
      description: '弹窗类型',
      descriptionEn: 'Dialog type',
    },
    centered: {
      name: 'centered',
      type: 'boolean',
      required: false,
      description: '垂直居中；省略时保持宿主默认位置',
      descriptionEn: 'Center vertically; omit to preserve the host default position',
    },
    title: {
      name: 'title',
      type: 'PropValue',
      required: true,
      description: '弹窗标题',
      descriptionEn: 'Dialog title',
      allowExpression: true,
    },
    content: {
      name: 'content',
      type: 'PropValue',
      required: false,
      description: '弹窗内容',
      descriptionEn: 'Dialog content',
      allowExpression: true,
    },
  },
  subChains: [
    { name: 'onOk', description: '点击确认后执行', descriptionEn: 'Execute on OK' },
    { name: 'onCancel', description: '点击取消后执行', descriptionEn: 'Execute on Cancel' },
  ],
  defaultTemplate: { type: 'confirm', title: '', onOk: [], onCancel: [] },
};

// ─── Overlay ──────────────────────────────────────────────────────────────────

const modal: ActionContract = {
  type: 'modal',
  displayName: '弹窗控制',
  displayNameEn: 'Modal',
  description: '打开或关闭弹窗 (Modal)',
  descriptionEn: 'Open or close a modal dialog',
  group: 'overlay',
  icon: 'Square',
  color: '#6366f1',
  params: {
    id: {
      name: 'id',
      type: 'string',
      required: true,
      description: '弹窗 ID',
      descriptionEn: 'Modal ID',
    },
    open: {
      name: 'open',
      type: 'boolean',
      required: true,
      description: '是否打开',
      descriptionEn: 'Open or close',
    },
    payload: {
      name: 'payload',
      type: 'PropValue',
      required: false,
      description: '传递给弹窗的数据',
      descriptionEn: 'Data payload',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'modal', id: '', open: true },
};

const drawer: ActionContract = {
  type: 'drawer',
  displayName: '抽屉控制',
  displayNameEn: 'Drawer',
  description: '打开或关闭抽屉 (Drawer)',
  descriptionEn: 'Open or close a drawer',
  group: 'overlay',
  icon: 'PanelRight',
  color: '#818cf8',
  params: {
    id: {
      name: 'id',
      type: 'string',
      required: true,
      description: '抽屉 ID',
      descriptionEn: 'Drawer ID',
    },
    open: {
      name: 'open',
      type: 'boolean',
      required: true,
      description: '是否打开',
      descriptionEn: 'Open or close',
    },
    payload: {
      name: 'payload',
      type: 'PropValue',
      required: false,
      description: '传递给抽屉的数据',
      descriptionEn: 'Data payload',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'drawer', id: '', open: true },
};

// ─── Form ─────────────────────────────────────────────────────────────────────

const validate: ActionContract = {
  type: 'validate',
  displayName: '表单验证',
  displayNameEn: 'Validate',
  description: '触发表单字段校验',
  descriptionEn: 'Trigger form field validation',
  group: 'form',
  icon: 'CheckCircle',
  color: '#14b8a6',
  async: true,
  params: {
    formRef: {
      name: 'formRef',
      type: 'string',
      required: true,
      description: '表单引用名',
      descriptionEn: 'Form ref name',
    },
  },
  subChains: [
    {
      name: 'onSuccess',
      description: '校验通过后执行',
      descriptionEn: 'Execute on validation success',
      contextInjections: [
        { name: 'values', type: 'object', description: '表单值', descriptionEn: 'Form values' },
      ],
    },
    {
      name: 'onError',
      description: '校验失败后执行',
      descriptionEn: 'Execute on validation error',
      contextInjections: [
        { name: 'errorInfo', type: 'object', description: '错误详情', descriptionEn: 'Error info' },
      ],
    },
  ],
  defaultTemplate: { type: 'validate', formRef: '' },
};

const resetForm: ActionContract = {
  type: 'resetForm',
  displayName: '重置表单',
  displayNameEn: 'Reset Form',
  description: '重置表单内容',
  descriptionEn: 'Reset form fields to initial values',
  group: 'form',
  icon: 'RotateCcw',
  color: '#2dd4bf',
  params: {
    formRef: {
      name: 'formRef',
      type: 'string',
      required: true,
      description: '表单引用名',
      descriptionEn: 'Form ref name',
    },
    fields: {
      name: 'fields',
      type: 'array',
      required: false,
      description: '仅重置指定字段（留空重置全部）',
      descriptionEn: 'Specific fields to reset (empty = all)',
    },
  },
  defaultTemplate: { type: 'resetForm', formRef: '' },
};

const setFormField: ActionContract = {
  type: 'setFormField',
  displayName: '设置表单字段',
  displayNameEn: 'Set Form Field',
  description: '设置表单指定字段的值',
  descriptionEn: 'Set the value of a specific form field',
  group: 'form',
  icon: 'FormInput',
  color: '#059669',
  params: {
    formRef: {
      name: 'formRef',
      type: 'string',
      required: true,
      description: '表单引用名',
      descriptionEn: 'Form ref name',
    },
    field: {
      name: 'field',
      type: 'string',
      required: true,
      description: '字段名',
      descriptionEn: 'Field name',
    },
    value: {
      name: 'value',
      type: 'PropValue',
      required: true,
      description: '新值',
      descriptionEn: 'New value',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'setFormField', formRef: '', field: '', value: '' },
};

// ─── Flow Control ─────────────────────────────────────────────────────────────

const condition: ActionContract = {
  type: 'condition',
  displayName: '条件分支',
  displayNameEn: 'Condition',
  description: '条件分支控制 If/Else',
  descriptionEn: 'Execute different action branches based on a condition',
  group: 'flow',
  icon: 'GitBranch',
  color: '#eab308',
  params: {
    if: {
      name: 'if',
      type: 'PropValue',
      required: true,
      description: '条件表达式',
      descriptionEn: 'Condition expression',
      allowExpression: true,
    },
  },
  subChains: [
    {
      name: 'then',
      description: '条件为真时执行',
      descriptionEn: 'Execute when condition is true',
    },
    {
      name: 'else',
      description: '条件为假时执行',
      descriptionEn: 'Execute when condition is false',
    },
  ],
  defaultTemplate: { type: 'condition', if: '', then: [], else: [] },
};

const loop: ActionContract = {
  type: 'loop',
  displayName: '循环',
  displayNameEn: 'Loop',
  description: '循环执行子动作列表',
  descriptionEn: 'Loop through a list and execute actions for each item',
  group: 'flow',
  icon: 'Repeat',
  color: '#facc15',
  params: {
    data: {
      name: 'data',
      type: 'PropValue',
      required: true,
      description: '要循环的数据列表',
      descriptionEn: 'Data list to iterate',
      allowExpression: true,
    },
    itemKey: {
      name: 'itemKey',
      type: 'string',
      required: false,
      default: 'item',
      description: '当前元素变量名',
      descriptionEn: 'Loop item variable name',
    },
    indexKey: {
      name: 'indexKey',
      type: 'string',
      required: false,
      default: 'index',
      description: '当前索引变量名',
      descriptionEn: 'Loop index variable name',
    },
  },
  subChains: [
    {
      name: 'body',
      description: '循环体',
      descriptionEn: 'Loop body',
      contextInjections: [
        { name: 'item', type: 'any', description: '当前元素' },
        { name: 'index', type: 'number', description: '当前索引' },
      ],
    },
  ],
  defaultTemplate: { type: 'loop', data: '', body: [] },
};

const batch: ActionContract = {
  type: 'batch',
  displayName: '批量执行',
  displayNameEn: 'Batch',
  description: '顺序执行多个子动作',
  descriptionEn: 'Execute multiple actions sequentially',
  group: 'flow',
  icon: 'Layers',
  color: '#ca8a04',
  params: {},
  subChains: [{ name: 'actions', description: '子动作列表', descriptionEn: 'Action list' }],
  defaultTemplate: { type: 'batch', actions: [] },
};

const debounce: ActionContract = {
  type: 'debounce',
  displayName: '防抖',
  displayNameEn: 'Debounce',
  description: '防抖：延迟并合并高频触发',
  descriptionEn: 'Debounce: delay and merge high-frequency triggers',
  group: 'flow',
  icon: 'Clock',
  color: '#fb923c',
  params: {
    wait: {
      name: 'wait',
      type: 'number',
      required: true,
      default: 300,
      description: '延迟毫秒数',
      descriptionEn: 'Delay in milliseconds',
    },
  },
  subChains: [{ name: 'body', description: '延迟后执行', descriptionEn: 'Execute after delay' }],
  defaultTemplate: { type: 'debounce', wait: 300, body: [] },
};

const throttle: ActionContract = {
  type: 'throttle',
  displayName: '节流',
  displayNameEn: 'Throttle',
  description: '节流：降低高频触发的频率',
  descriptionEn: 'Throttle: limit execution frequency',
  group: 'flow',
  icon: 'Timer',
  color: '#f97316',
  params: {
    wait: {
      name: 'wait',
      type: 'number',
      required: true,
      default: 300,
      description: '间隔毫秒数',
      descriptionEn: 'Interval in milliseconds',
    },
  },
  subChains: [{ name: 'body', description: '节流执行体', descriptionEn: 'Throttled body' }],
  defaultTemplate: { type: 'throttle', wait: 300, body: [] },
};

const delay: ActionContract = {
  type: 'delay',
  displayName: '延时等待',
  displayNameEn: 'Delay',
  description: '等待指定毫秒后继续执行',
  descriptionEn: 'Wait for a specified number of milliseconds',
  group: 'flow',
  icon: 'Hourglass',
  color: '#a78bfa',
  params: {
    wait: {
      name: 'wait',
      type: 'number',
      required: true,
      default: 1000,
      description: '等待毫秒数',
      descriptionEn: 'Milliseconds to wait',
    },
  },
  defaultTemplate: { type: 'delay', wait: 1000 },
};

const tryCatch: ActionContract = {
  type: 'tryCatch',
  displayName: '异常捕获',
  displayNameEn: 'Try/Catch',
  description: '包裹动作链，捕获异常走备用分支',
  descriptionEn: 'Wrap actions in a try/catch/finally block',
  group: 'flow',
  icon: 'Shield',
  color: '#ef4444',
  params: {},
  subChains: [
    { name: 'body', description: '尝试执行的动作', descriptionEn: 'Actions to attempt' },
    {
      name: 'catch',
      description: '异常时执行',
      descriptionEn: 'Execute on error',
      contextInjections: [
        { name: 'error', type: 'Error', description: '错误对象', descriptionEn: 'Error object' },
      ],
    },
    { name: 'finally', description: '始终执行', descriptionEn: 'Always execute' },
  ],
  defaultTemplate: { type: 'tryCatch', body: [], catch: [], finally: [] },
};

const throw_: ActionContract = {
  type: 'throw',
  displayName: '抛出错误',
  displayNameEn: 'Throw Error',
  description: '抛出错误并中断当前动作链',
  descriptionEn: 'Throw an error and stop the current action chain',
  group: 'flow',
  icon: 'CircleX',
  color: '#dc2626',
  params: {
    message: {
      name: 'message',
      type: 'PropValue',
      required: true,
      description: '错误消息（支持表达式）',
      descriptionEn: 'Error message (supports expressions)',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'throw', message: '操作失败' },
};

// ─── Advanced ─────────────────────────────────────────────────────────────────

const script: ActionContract = {
  type: 'script',
  displayName: '自定义脚本',
  displayNameEn: 'Script',
  description: '编写自定义 JS 脚本',
  descriptionEn: 'Write and execute custom JavaScript',
  group: 'advanced',
  icon: 'Code',
  color: '#ec4899',
  params: {
    code: {
      name: 'code',
      type: 'string',
      required: true,
      description: 'JavaScript 代码',
      descriptionEn: 'JavaScript code',
    },
  },
  defaultTemplate: { type: 'script', code: '' },
};

const copy: ActionContract = {
  type: 'copy',
  displayName: '复制到剪贴板',
  displayNameEn: 'Copy',
  description: '复制文本到剪贴板',
  descriptionEn: 'Copy text to clipboard',
  group: 'advanced',
  icon: 'Copy',
  color: '#94a3b8',
  params: {
    text: {
      name: 'text',
      type: 'PropValue',
      required: true,
      description: '要复制的文本',
      descriptionEn: 'Text to copy',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'copy', text: '' },
};

const download: ActionContract = {
  type: 'download',
  displayName: '下载文件',
  displayNameEn: 'Download',
  description: '下载文件或导出数据',
  descriptionEn: 'Download a file or export data',
  group: 'advanced',
  icon: 'Download',
  color: '#60a5fa',
  params: {
    url: {
      name: 'url',
      type: 'PropValue',
      required: true,
      description: '文件地址',
      descriptionEn: 'File URL',
      allowExpression: true,
    },
    filename: {
      name: 'filename',
      type: 'PropValue',
      required: false,
      description: '保存文件名',
      descriptionEn: 'Save filename',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'download', url: '' },
};

const emit: ActionContract = {
  type: 'emit',
  displayName: '发射事件',
  displayNameEn: 'Emit',
  description: '向父组件抛出自定义事件',
  descriptionEn: 'Emit a custom event to the parent component',
  group: 'advanced',
  icon: 'Send',
  color: '#c084fc',
  params: {
    event: {
      name: 'event',
      type: 'string',
      required: true,
      description: '事件名',
      descriptionEn: 'Event name',
    },
    payload: {
      name: 'payload',
      type: 'PropValue',
      required: false,
      description: '事件数据',
      descriptionEn: 'Event payload',
      allowExpression: true,
    },
  },
  defaultTemplate: { type: 'emit', event: '' },
};

// ─── Registry ─────────────────────────────────────────────────────────────────

export const ACTION_CONTRACTS: Record<string, ActionContract> = {
  refreshTabs,
  // State & Invocation
  setState,
  callMethod,
  callModuleMethod,
  callProp,
  // Data
  fetch: fetch_,
  callGateway,
  downloadGateway,
  // Navigation
  navigate,
  setQuery,
  openUrl,
  // Feedback
  message,
  notification,
  confirm,
  // Overlay
  modal,
  drawer,
  // Form
  validate,
  resetForm,
  setFormField,
  // Flow Control
  condition,
  loop,
  batch,
  debounce,
  throttle,
  delay,
  tryCatch,
  throw: throw_,
  // Advanced
  script,
  copy,
  download,
  emit,
};

// ─── Utilities ────────────────────────────────────────────────────────────────

/**
 * Get the ActionContract for a given type. Returns undefined if unknown.
 */
export function getActionContract(type: string): ActionContract | undefined {
  return ACTION_CONTRACTS[type];
}

/**
 * Build a text summary of all action contracts suitable for AI prompt injection.
 * AI agents can use this to understand what actions are available and their params.
 */
export function buildActionPromptSummary(
  contracts: Record<string, ActionContract> = ACTION_CONTRACTS,
): string {
  const lines: string[] = ['## Available Actions\n'];

  const groups: Record<string, ActionContract[]> = {};
  for (const c of Object.values(contracts)) {
    (groups[c.group] ??= []).push(c);
  }

  const groupNames: Record<string, string> = {
    state: 'State & Invocation',
    data: 'Data Loading',
    nav: 'Navigation',
    feedback: 'Feedback',
    overlay: 'Overlays',
    form: 'Form Controls',
    flow: 'Flow Control',
    advanced: 'Advanced',
  };

  for (const [groupId, groupContracts] of Object.entries(groups)) {
    lines.push(`### ${groupNames[groupId] ?? groupId}\n`);
    for (const c of groupContracts) {
      lines.push(`#### \`${c.type}\` — ${c.displayNameEn}`);
      lines.push(`${c.descriptionEn}${c.async ? ' *(async)*' : ''}\n`);

      const paramEntries = Object.values(c.params);
      if (paramEntries.length > 0) {
        lines.push('**Params:**');
        for (const p of paramEntries) {
          const req = p.required ? '*(required)*' : '*(optional)*';
          const def = p.default !== undefined ? ` default: \`${JSON.stringify(p.default)}\`` : '';
          lines.push(
            `- \`${p.name}\`: \`${p.type}\` ${req}${def} — ${p.descriptionEn ?? p.description}`,
          );
        }
        lines.push('');
      }

      if (c.subChains && c.subChains.length > 0) {
        lines.push(`**Sub-chains:** ${c.subChains.map((s) => `\`${s.name}\``).join(', ')}\n`);
      }
    }
  }

  return lines.join('\n');
}
