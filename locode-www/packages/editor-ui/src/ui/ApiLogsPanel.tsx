import React from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Filter,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type ApiLogStatus = 'all' | 'success' | 'error' | 'timeout';
type ApiLogStepStatus = 'success' | 'error';
type ApiLogDataTab = 'input' | 'output' | 'context' | 'error';

type ApiLogStep = {
  id: string;
  name: string;
  time: string;
  duration: string;
  status: ApiLogStepStatus;
  summary: string;
  detail?: string;
  inputData?: unknown;
  outputData?: unknown;
  contextData?: unknown;
  errorData?: {
    code: string;
    message: string;
    stack: string[];
  };
};

type ApiLogRecord = {
  id: string;
  requestId: string;
  apiName: string;
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  executedAt: string;
  duration: string;
  status: Exclude<ApiLogStatus, 'all'>;
  requestParams: Record<string, unknown>;
  responseBody: Record<string, unknown>;
  error?: {
    code: string;
    message: string;
    stack: string[];
  };
  steps: ApiLogStep[];
};

const initialApiLogRecords: ApiLogRecord[] = [
  {
    id: 'log-error-user-info',
    requestId: 'req-54b9d2f8-1e7a-4d9b-8c3e-8f0a2b1c9d77',
    apiName: '获取用户信息',
    path: '/api/user/info',
    method: 'GET',
    executedAt: '2025-05-26 21:03:47',
    duration: '423ms',
    status: 'error',
    requestParams: { userId: 10086, detail: true },
    responseBody: {
      requestId: 'req-54b9d2f8-1e7a-4d9b-8c3e-8f0a2b1c9d77',
      status: 'error',
      code: 'USER-SERVICE-500',
      message: '远程服务调用异常，请稍后重试或联系运维',
      data: null,
    },
    error: {
      code: 'USER-SERVICE-500',
      message: '远程服务异常（Connection refused）',
      stack: [
        'java.net.ConnectException: Connection refused (Connection refused)',
        'at java.net.PlainSocketImpl.socketConnect(Native Method) ~[?:1.8.0_202]',
        'at java.net.AbstractPlainSocketImpl.doConnect(AbstractPlainSocketImpl.java:350) ~[?:1.8.0_202]',
        'at java.net.AbstractPlainSocketImpl.connectToAddress(AbstractPlainSocketImpl.java:206) ~[?:1.8.0_202]',
      ],
    },
    steps: [
      {
        id: 'params',
        name: '请求参数',
        time: '21:03:47.123',
        duration: '12ms',
        status: 'success',
        summary: '{ "userId": 10086, "detail": true }',
        inputData: { query: { userId: 10086, detail: true }, body: null },
        contextData: { traceId: 'req-54b9d2f8-1e7a-4d9b-8c3e-8f0a2b1c9d77', source: 'console.mock' },
      },
      {
        id: 'validate',
        name: '参数校验',
        time: '21:03:47.135',
        duration: '5ms',
        status: 'success',
        summary: '校验通过',
        inputData: { rules: ['userId.required', 'userId.number', 'detail.boolean'] },
        outputData: { passed: true, normalized: { userId: 10086, detail: true } },
      },
      {
        id: 'preprocess',
        name: '预处理',
        time: '21:03:47.140',
        duration: '8ms',
        status: 'success',
        summary: '已注入 traceId、用户上下文等',
        inputData: { headers: { 'x-request-id': 'req-54b9d2f8-1e7a-4d9b-8c3e-8f0a2b1c9d77' } },
        contextData: { currentUser: { id: 'u-admin', roles: ['admin'] }, locale: 'zh-CN' },
      },
      {
        id: 'call-user',
        name: '调用下游服务 - user-service',
        time: '21:03:47.148',
        duration: '372ms',
        status: 'error',
        summary: '远程服务异常',
        detail: 'USER-SERVICE-500',
        inputData: { service: 'user-service', endpoint: '/internal/users/10086', timeout: 500 },
        contextData: { retry: 0, circuitBreaker: 'closed' },
        errorData: {
          code: 'USER-SERVICE-500',
          message: '远程服务异常（Connection refused）',
          stack: [
            'java.net.ConnectException: Connection refused (Connection refused)',
            'at java.net.PlainSocketImpl.socketConnect(Native Method) ~[?:1.8.0_202]',
            'at java.net.AbstractPlainSocketImpl.doConnect(AbstractPlainSocketImpl.java:350) ~[?:1.8.0_202]',
            'at java.net.AbstractPlainSocketImpl.connectToAddress(AbstractPlainSocketImpl.java:206) ~[?:1.8.0_202]',
          ],
        },
      },
      {
        id: 'response-wrap',
        name: '响应组装',
        time: '21:03:47.520',
        duration: '6ms',
        status: 'success',
        summary: '组装失败响应体',
        inputData: { errorCode: 'USER-SERVICE-500', fallbackMessage: '远程服务调用异常，请稍后重试或联系运维' },
        outputData: {
          requestId: 'req-54b9d2f8-1e7a-4d9b-8c3e-8f0a2b1c9d77',
          status: 'error',
          code: 'USER-SERVICE-500',
          message: '远程服务调用异常，请稍后重试或联系运维',
          data: null,
        },
      },
      {
        id: 'final',
        name: '最终返回',
        time: '21:03:47.526',
        duration: '4ms',
        status: 'error',
        summary: '返回异常结果',
        outputData: {
          requestId: 'req-54b9d2f8-1e7a-4d9b-8c3e-8f0a2b1c9d77',
          status: 'error',
          code: 'USER-SERVICE-500',
          message: '远程服务调用异常，请稍后重试或联系运维',
          data: null,
        },
      },
    ],
  },
  {
    id: 'log-success-order',
    requestId: 'req-8f7a3e1c',
    apiName: '查询订单列表',
    path: '/api/order/list',
    method: 'POST',
    executedAt: '2025-05-26 21:05:23',
    duration: '132ms',
    status: 'success',
    requestParams: { pageNo: 1, pageSize: 20, status: 'paid' },
    responseBody: {
      requestId: 'req-8f7a3e1c',
      status: 'success',
      code: 'OK',
      data: { total: 128, records: [{ orderId: 'SO20250526001', amount: 568.5 }] },
    },
    steps: [
      {
        id: 'params',
        name: '请求参数',
        time: '21:05:23.018',
        duration: '9ms',
        status: 'success',
        summary: '{ "pageNo": 1, "pageSize": 20, "status": "paid" }',
        inputData: { body: { pageNo: 1, pageSize: 20, status: 'paid' } },
        contextData: { traceId: 'req-8f7a3e1c', operator: 'demo-user' },
      },
      {
        id: 'query',
        name: '查询订单服务',
        time: '21:05:23.027',
        duration: '98ms',
        status: 'success',
        summary: '命中订单索引，返回 20 条记录',
        inputData: { index: 'order_paid_idx', pageNo: 1, pageSize: 20 },
        outputData: { total: 128, currentPageSize: 20, firstOrderId: 'SO20250526001' },
      },
      {
        id: 'final',
        name: '最终返回',
        time: '21:05:23.126',
        duration: '6ms',
        status: 'success',
        summary: '返回成功响应',
        outputData: {
          requestId: 'req-8f7a3e1c',
          status: 'success',
          code: 'OK',
          data: { total: 128, records: [{ orderId: 'SO20250526001', amount: 568.5 }] },
        },
      },
    ],
  },
  {
    id: 'log-timeout-report',
    requestId: 'req-2c7e1a9b',
    apiName: '生成统计报表',
    path: '/api/report/monthly',
    method: 'POST',
    executedAt: '2025-05-26 21:01:12',
    duration: '3000ms',
    status: 'timeout',
    requestParams: { month: '2025-05', unitCode: 'HQ' },
    responseBody: {
      requestId: 'req-2c7e1a9b',
      status: 'timeout',
      code: 'GATEWAY-TIMEOUT',
      message: '接口执行超过 3 秒',
      data: null,
    },
    error: {
      code: 'GATEWAY-TIMEOUT',
      message: '接口执行超过 3 秒',
      stack: ['TimeoutError: request aborted after 3000ms'],
    },
    steps: [
      {
        id: 'params',
        name: '请求参数',
        time: '21:01:12.001',
        duration: '7ms',
        status: 'success',
        summary: '{ "month": "2025-05", "unitCode": "HQ" }',
        inputData: { body: { month: '2025-05', unitCode: 'HQ' } },
        contextData: { traceId: 'req-2c7e1a9b', timeoutMs: 3000 },
      },
      {
        id: 'aggregate',
        name: '聚合报表数据',
        time: '21:01:12.008',
        duration: '2993ms',
        status: 'error',
        summary: '等待数据仓库响应超时',
        detail: 'GATEWAY-TIMEOUT',
        inputData: { warehouse: 'dw-monthly-report', month: '2025-05', unitCode: 'HQ' },
        errorData: {
          code: 'GATEWAY-TIMEOUT',
          message: '接口执行超过 3 秒',
          stack: ['TimeoutError: request aborted after 3000ms'],
        },
      },
    ],
  },
  {
    id: 'log-success-product',
    requestId: 'req-a1d3b6c7',
    apiName: '获取商品详情',
    path: '/api/product/detail',
    method: 'GET',
    executedAt: '2025-05-26 20:58:33',
    duration: '156ms',
    status: 'success',
    requestParams: { productId: 'P10029' },
    responseBody: {
      requestId: 'req-a1d3b6c7',
      status: 'success',
      code: 'OK',
      data: { productId: 'P10029', name: '智能表单套件' },
    },
    steps: [
      {
        id: 'cache',
        name: '读取缓存',
        time: '20:58:33.030',
        duration: '18ms',
        status: 'success',
        summary: '缓存未命中',
        inputData: { cacheKey: 'product:P10029' },
        outputData: { hit: false },
      },
      {
        id: 'query',
        name: '查询商品服务',
        time: '20:58:33.048',
        duration: '104ms',
        status: 'success',
        summary: '商品服务返回成功',
        inputData: { productId: 'P10029', fields: ['name', 'price', 'status'] },
        outputData: { productId: 'P10029', name: '智能表单套件', status: 'enabled' },
      },
    ],
  },
  {
    id: 'log-error-permission',
    requestId: 'req-6e2d7f11',
    apiName: '保存权限配置',
    path: '/api/permission/save',
    method: 'PUT',
    executedAt: '2025-05-26 21:54:10',
    duration: '512ms',
    status: 'error',
    requestParams: { roleCode: 'manager', resources: ['page:create'] },
    responseBody: {
      requestId: 'req-6e2d7f11',
      status: 'error',
      code: 'PERMISSION-DENIED',
      message: '当前用户无权限保存该配置',
      data: null,
    },
    error: {
      code: 'PERMISSION-DENIED',
      message: '当前用户无权限保存该配置',
      stack: ['PermissionDeniedException: missing permission permission:write'],
    },
    steps: [
      {
        id: 'auth',
        name: '权限校验',
        time: '21:54:10.218',
        duration: '24ms',
        status: 'error',
        summary: '缺少 permission:write 权限',
        detail: 'PERMISSION-DENIED',
        inputData: { roleCode: 'manager', action: 'permission:write' },
        contextData: { currentUser: { id: 'u-demo', roles: ['developer'] } },
        errorData: {
          code: 'PERMISSION-DENIED',
          message: '当前用户无权限保存该配置',
          stack: ['PermissionDeniedException: missing permission permission:write'],
        },
      },
    ],
  },
  {
    id: 'log-success-login',
    requestId: 'req-309b8a22',
    apiName: '发送验证码',
    path: '/api/login/send-code',
    method: 'POST',
    executedAt: '2025-05-26 20:50:05',
    duration: '105ms',
    status: 'success',
    requestParams: { mobile: '138****1024' },
    responseBody: {
      requestId: 'req-309b8a22',
      status: 'success',
      code: 'OK',
      data: true,
    },
    steps: [
      {
        id: 'sms',
        name: '调用短信服务',
        time: '20:50:05.071',
        duration: '82ms',
        status: 'success',
        summary: '短信服务提交成功',
        inputData: { mobile: '138****1024', template: 'LOGIN_VERIFY_CODE' },
        outputData: { accepted: true, providerRequestId: 'sms-20250526-001' },
      },
    ],
  },
  {
    id: 'log-success-dict',
    requestId: 'req-7c1e4d90',
    apiName: '加载字典项',
    path: '/api/dict/items',
    method: 'GET',
    executedAt: '2025-05-26 20:47:59',
    duration: '120ms',
    status: 'success',
    requestParams: { catalog: 'order_status' },
    responseBody: {
      requestId: 'req-7c1e4d90',
      status: 'success',
      code: 'OK',
      data: ['待支付', '已支付', '已取消'],
    },
    steps: [
      {
        id: 'dict',
        name: '读取字典缓存',
        time: '20:47:59.301',
        duration: '31ms',
        status: 'success',
        summary: '缓存命中',
        inputData: { catalog: 'order_status' },
        outputData: { items: ['待支付', '已支付', '已取消'] },
      },
    ],
  },
];

const statusTabs: Array<{ id: ApiLogStatus; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'success', label: '成功' },
  { id: 'error', label: '报错' },
  { id: 'timeout', label: '超时' },
];

export function ApiLogsPanel() {
  const [records, setRecords] = React.useState<ApiLogRecord[]>(initialApiLogRecords);
  const [selectedId, setSelectedId] = React.useState(initialApiLogRecords[0]?.id ?? null);
  const [statusFilter, setStatusFilter] = React.useState<ApiLogStatus>('all');
  const [searchText, setSearchText] = React.useState('');
  const [lastActionText, setLastActionText] = React.useState('已加载模拟接口日志');

  const statusCounts = React.useMemo(
    () => ({
      all: records.length,
      success: records.filter((record) => record.status === 'success').length,
      error: records.filter((record) => record.status === 'error').length,
      timeout: records.filter((record) => record.status === 'timeout').length,
    }),
    [records],
  );

  const filteredRecords = React.useMemo(() => {
    const keyword = searchText.trim().toLowerCase();
    return records.filter((record) => {
      const matchesStatus = statusFilter === 'all' || record.status === statusFilter;
      const matchesSearch =
        keyword.length === 0 ||
        record.requestId.toLowerCase().includes(keyword) ||
        record.apiName.toLowerCase().includes(keyword) ||
        record.path.toLowerCase().includes(keyword);
      return matchesStatus && matchesSearch;
    });
  }, [records, searchText, statusFilter]);

  React.useEffect(() => {
    if (filteredRecords.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filteredRecords.some((record) => record.id === selectedId)) {
      setSelectedId(filteredRecords[0]!.id);
    }
  }, [filteredRecords, selectedId]);

  const selectedRecord =
    filteredRecords.find((record) => record.id === selectedId) ?? filteredRecords[0] ?? null;

  const handleRefresh = React.useCallback(() => {
    setRecords(initialApiLogRecords);
    setSelectedId(initialApiLogRecords[0]?.id ?? null);
    setStatusFilter('all');
    setSearchText('');
    setLastActionText('已刷新模拟接口日志');
  }, []);

  const handleClear = React.useCallback(() => {
    setRecords([]);
    setSelectedId(null);
    setLastActionText('已清空接口日志');
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-bg-canvas text-[12px] text-text-primary">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-ide bg-bg-panel px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-semibold">接口日志查看</span>
          <span className="hidden truncate text-text-secondary md:inline">{lastActionText}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <PanelToolButton icon={RefreshCw} label="刷新" onClick={handleRefresh} />
          <PanelToolButton icon={Trash2} label="清空" onClick={handleClear} />
          <PanelToolButton icon={Settings} label="设置" onClick={() => setLastActionText('已打开设置入口')} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[340px] shrink-0 flex-col border-r border-border-ide bg-bg-panel">
          <div className="shrink-0 border-b border-border-ide p-3">
            <div className="mb-3 font-semibold">历史执行记录</div>
            <div className="flex gap-2">
              <label className="relative min-w-0 flex-1">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-text-secondary"
                />
                <input
                  className="h-8 w-full rounded border border-border-ide bg-bg-panel pl-7 pr-2 text-[12px] outline-none placeholder:text-text-secondary/70 focus:border-primary"
                  value={searchText}
                  placeholder="搜索请求ID/状态"
                  aria-label="搜索请求ID或接口名"
                  onChange={(event) => setSearchText(event.target.value)}
                />
              </label>
              <label className="relative w-[108px] shrink-0">
                <select
                  className="h-8 w-full appearance-none rounded border border-border-ide bg-bg-panel px-2 pr-7 text-[12px] outline-none focus:border-primary"
                  value={statusFilter}
                  aria-label="状态筛选"
                  onChange={(event) => setStatusFilter(event.target.value as ApiLogStatus)}
                >
                  {statusTabs.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-text-secondary"
                />
              </label>
              <button
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-border-ide text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
                title="筛选"
                aria-label="筛选"
              >
                <Filter size={14} />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {statusTabs.map((tab) => (
                <button
                  key={tab.id}
                  className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[12px] font-medium ${getStatusChipClass(
                    tab.id,
                    statusFilter === tab.id,
                  )}`}
                  onClick={() => setStatusFilter(tab.id)}
                >
                  {tab.label}
                  <span className="rounded-full bg-white/50 px-1 text-[11px]">
                    {statusCounts[tab.id]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid h-9 shrink-0 grid-cols-[1.1fr_0.9fr_64px_64px] items-center border-b border-border-ide px-3 text-[12px] font-medium text-text-secondary">
            <span>执行时间</span>
            <span>请求ID</span>
            <span>状态</span>
            <span className="text-right">耗时</span>
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            {filteredRecords.length > 0 ? (
              filteredRecords.map((record) => (
                <button
                  key={record.id}
                  className={`grid h-12 w-full grid-cols-[1.1fr_0.9fr_64px_64px] items-center border-b border-border-ide px-3 text-left transition-colors ${
                    selectedRecord?.id === record.id ? 'bg-primary/10' : 'hover:bg-text-primary/[0.03]'
                  }`}
                  onClick={() => setSelectedId(record.id)}
                >
                  <span className="truncate text-text-secondary">{record.executedAt}</span>
                  <span className="truncate font-mono text-[11px] text-text-primary">
                    {getShortRequestId(record.requestId)}
                  </span>
                  <span>
                    <StatusBadge status={record.status} />
                  </span>
                  <span className="text-right text-text-secondary">{record.duration}</span>
                </button>
              ))
            ) : (
              <div className="flex h-full min-h-[160px] items-center justify-center text-text-secondary">
                暂无接口日志
              </div>
            )}
          </div>

          <div className="flex h-11 shrink-0 items-center justify-between border-t border-border-ide px-3 text-text-secondary">
            <span>共 {filteredRecords.length} 条</span>
            <div className="flex items-center gap-2">
              <button className="h-7 w-7 rounded border border-border-ide hover:bg-text-primary/5">
                «
              </button>
              <span className="rounded border border-border-ide px-3 py-1 text-text-primary">1 / 5</span>
              <button className="h-7 w-7 rounded border border-border-ide hover:bg-text-primary/5">
                »
              </button>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-auto bg-bg-canvas p-4">
          {selectedRecord ? <ApiLogDetail record={selectedRecord} /> : <EmptyDetail />}
        </main>
      </div>
    </div>
  );
}

function ApiLogDetail({ record }: { record: ApiLogRecord }) {
  const defaultExpandedStepId = React.useMemo(() => getDefaultExpandedStepId(record), [record]);
  const [expandedStepIds, setExpandedStepIds] = React.useState<Set<string>>(
    () => new Set(defaultExpandedStepId ? [defaultExpandedStepId] : []),
  );
  const [activeDataTabs, setActiveDataTabs] = React.useState<Record<string, ApiLogDataTab>>({});

  React.useEffect(() => {
    setExpandedStepIds(new Set(defaultExpandedStepId ? [defaultExpandedStepId] : []));
    setActiveDataTabs({});
  }, [defaultExpandedStepId, record.id]);

  const handleToggleStep = React.useCallback((step: ApiLogStep) => {
    setExpandedStepIds((current) => {
      const next = new Set(current);
      if (next.has(step.id)) {
        next.delete(step.id);
      } else {
        next.add(step.id);
      }
      return next;
    });
  }, []);

  const handleDataTabChange = React.useCallback((stepId: string, tab: ApiLogDataTab) => {
    setActiveDataTabs((current) => ({ ...current, [stepId]: tab }));
  }, []);

  return (
    <div className="flex min-h-full flex-col gap-3">
      <section className="rounded border border-border-ide bg-bg-panel p-3">
        <div className="mb-3 font-semibold">基础信息</div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-[12px] lg:grid-cols-5">
          <InfoItem label="接口名称" value={record.apiName} />
          <InfoItem label="路径" value={record.path} />
          <InfoItem label="请求方式" value={record.method} />
          <InfoItem label="执行时间" value={record.executedAt} />
          <InfoItem label="总耗时" value={record.duration} />
          <InfoItem className="lg:col-span-4" label="请求ID" value={record.requestId} />
          <div className="flex items-center gap-2">
            <span className="text-text-secondary">状态：</span>
            <StatusBadge status={record.status} />
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        {record.steps.map((step) => (
          <ApiStepRow
            key={step.id}
            step={step}
            expanded={expandedStepIds.has(step.id)}
            {...(activeDataTabs[step.id] ? { activeTab: activeDataTabs[step.id] } : {})}
            onToggle={() => handleToggleStep(step)}
            onTabChange={(tab) => handleDataTabChange(step.id, tab)}
          />
        ))}
      </section>
    </div>
  );
}

function ApiStepRow({
  step,
  expanded,
  activeTab,
  onToggle,
  onTabChange,
}: {
  step: ApiLogStep;
  expanded: boolean;
  activeTab?: ApiLogDataTab;
  onToggle: () => void;
  onTabChange: (tab: ApiLogDataTab) => void;
}) {
  const Icon = step.status === 'success' ? CheckCircle2 : XCircle;
  const availableTabs = getStepDataTabs(step);
  const defaultDataTab = getDefaultDataTab(step, availableTabs);
  const resolvedActiveTab =
    activeTab && availableTabs.some((tab) => tab.id === activeTab)
      ? activeTab
      : defaultDataTab;
  const activeTabConfig = availableTabs.find((tab) => tab.id === resolvedActiveTab);
  return (
    <div className="rounded border border-border-ide bg-bg-panel">
      <button
        type="button"
        className="grid min-h-9 w-full grid-cols-[minmax(150px,1fr)_112px_80px_1.8fr_28px] items-center gap-2 px-3 text-left text-[12px] hover:bg-text-primary/[0.03]"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <div className="flex min-w-0 items-center gap-2 font-semibold">
          <Icon size={15} className={step.status === 'success' ? 'text-emerald-500' : 'text-red-500'} />
          <span className="truncate">{step.name}</span>
        </div>
        <span className="font-mono text-[11px] text-text-secondary">{step.time}</span>
        <span className="text-text-secondary">{step.duration}</span>
        <span className="truncate text-text-secondary">{step.summary}</span>
        {expanded ? (
          <ChevronDown size={15} className="justify-self-end text-text-secondary" />
        ) : (
          <ChevronRight size={15} className="justify-self-end text-text-secondary" />
        )}
      </button>
      {expanded && activeTabConfig ? (
        <div className="border-t border-border-ide px-3 pb-3 pt-2">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {availableTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`h-7 rounded border px-2 text-[12px] font-medium ${
                  tab.id === activeTabConfig.id
                    ? 'border-primary/30 bg-primary/10 text-primary'
                    : 'border-border-ide text-text-secondary hover:bg-text-primary/5 hover:text-text-primary'
                }`}
                onClick={() => onTabChange(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {activeTabConfig.id === 'error' && isStepErrorData(activeTabConfig.value) ? (
            <ErrorDataBlock value={activeTabConfig.value} />
          ) : (
            <JsonDataBlock value={activeTabConfig.value} />
          )}
        </div>
      ) : null}
    </div>
  );
}

function EmptyDetail() {
  return (
    <div className="flex h-full min-h-[220px] items-center justify-center rounded border border-dashed border-border-ide bg-bg-panel text-text-secondary">
      暂无接口日志
    </div>
  );
}

function InfoItem({
  label,
  value,
  className = '',
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <span className="text-text-secondary">{label}：</span>
      <span className="break-all font-medium">{value}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: Exclude<ApiLogStatus, 'all'> }) {
  const label = status === 'success' ? '成功' : status === 'error' ? '报错' : '超时';
  const className =
    status === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
      : status === 'error'
        ? 'border-red-200 bg-red-50 text-red-600'
        : 'border-amber-200 bg-amber-50 text-amber-600';
  return (
    <span className={`inline-flex h-6 items-center rounded border px-2 text-[12px] font-semibold ${className}`}>
      {label}
    </span>
  );
}

function getDefaultExpandedStepId(record: ApiLogRecord) {
  if (record.status === 'error' || record.status === 'timeout') {
    return record.steps.find((step) => step.status === 'error')?.id ?? record.steps[0]?.id ?? null;
  }
  return (
    record.steps.find((step) => step.name === '最终返回')?.id ??
    record.steps[record.steps.length - 1]?.id ??
    null
  );
}

function getStepDataTabs(step: ApiLogStep): Array<{
  id: ApiLogDataTab;
  label: string;
  value: unknown;
}> {
  const tabs: Array<{ id: ApiLogDataTab; label: string; value: unknown }> = [];
  if (step.inputData !== undefined) {
    tabs.push({ id: 'input', label: '入参', value: step.inputData });
  }
  if (step.outputData !== undefined) {
    tabs.push({ id: 'output', label: '出参', value: step.outputData });
  }
  if (step.contextData !== undefined) {
    tabs.push({ id: 'context', label: '上下文', value: step.contextData });
  }
  if (step.errorData !== undefined) {
    tabs.push({ id: 'error', label: '错误', value: step.errorData });
  }
  return tabs;
}

function getDefaultDataTab(
  step: ApiLogStep,
  tabs: Array<{ id: ApiLogDataTab; label: string; value: unknown }>,
) {
  if (step.status === 'error' && tabs.some((tab) => tab.id === 'error')) {
    return 'error';
  }
  if (step.name === '最终返回' && tabs.some((tab) => tab.id === 'output')) {
    return 'output';
  }
  return tabs[0]?.id;
}

function isStepErrorData(value: unknown): value is NonNullable<ApiLogStep['errorData']> {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'code' in value &&
      'message' in value &&
      'stack' in value,
  );
}

function ErrorDataBlock({ value }: { value: NonNullable<ApiLogStep['errorData']> }) {
  return (
    <div className="max-h-[260px] overflow-auto rounded border border-red-200 bg-red-50 p-3 text-[12px] text-red-700">
      <div className="mb-1">
        <span className="font-semibold">错误码：</span>
        <span className="font-mono font-semibold">{value.code}</span>
      </div>
      <div className="mb-1">
        <span className="font-semibold">错误信息：</span>
        <span>{value.message}</span>
      </div>
      <div className="font-semibold">异常类型：</div>
      <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] leading-5 text-red-800">
        {value.stack.join('\n')}
      </pre>
    </div>
  );
}

const JsonDataBlock = React.memo(function JsonDataBlock({ value }: { value: unknown }) {
  const formattedValue = React.useMemo(() => JSON.stringify(value, null, 2), [value]);
  return (
    <pre className="max-h-[260px] overflow-auto rounded border border-border-ide bg-bg-canvas p-3 font-mono text-[12px] leading-5 text-blue-600">
      {formattedValue}
    </pre>
  );
});

function PanelToolButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[12px] text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
      onClick={onClick}
    >
      <Icon size={14} />
      <span>{label}</span>
    </button>
  );
}

function getShortRequestId(requestId: string) {
  return requestId.length > 12 ? requestId.slice(0, 12) : requestId;
}

function getStatusChipClass(status: ApiLogStatus, active: boolean) {
  if (status === 'success') {
    return active
      ? 'border border-emerald-200 bg-emerald-100 text-emerald-700'
      : 'border border-emerald-100 bg-emerald-50 text-emerald-600 hover:bg-emerald-100';
  }
  if (status === 'error') {
    return active
      ? 'border border-red-200 bg-red-100 text-red-700'
      : 'border border-red-100 bg-red-50 text-red-600 hover:bg-red-100';
  }
  if (status === 'timeout') {
    return active
      ? 'border border-amber-200 bg-amber-100 text-amber-700'
      : 'border border-amber-100 bg-amber-50 text-amber-600 hover:bg-amber-100';
  }
  return active
    ? 'border border-primary/20 bg-primary/15 text-primary'
    : 'border border-border-ide bg-bg-panel text-primary hover:bg-primary/10';
}
