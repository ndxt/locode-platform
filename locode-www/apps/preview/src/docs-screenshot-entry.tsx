import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Badge,
  Button,
  Card,
  ConfigProvider,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import { IndexedDBFileSystemAdapter, type VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { AgentChatView } from '@shenbi/locode-runtime-components';
import { useAntdLocale } from '@shenbi/i18n';
import { PreviewShellApp } from './App';
import { bootstrapWorkspaceLocale } from './bootstrap-locale';
import type {
  LocodeApplicationListItem,
  LocodeTenantOption,
} from '../../locode-shell/src/locode/application';

const DOCS_SCREENSHOT_WORKSPACE_ID = 'shenbi-docs-screenshots';
const DOCS_SCREENSHOT_BACKEND_APPLICATIONS_KEY = 'shenbi-docs-screenshot-backend-applications';

function getSearchParams(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

function getProjectId(): string {
  const params = getSearchParams();
  return params.get('id')?.trim() || 'local-docs-page-designer';
}

function getBackendApplications(): LocodeApplicationListItem[] {
  const raw = window.localStorage.getItem(DOCS_SCREENSHOT_BACKEND_APPLICATIONS_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const DEFAULT_TENANT_OPTIONS: LocodeTenantOption[] = [
  { topUnit: 'centit', tenantName: '先腾企业数字化租户', raw: {} },
  { topUnit: 'supply-chain', tenantName: '智慧仓储示范租户', raw: {} },
];

function BusinessAssistantRuntimeDemo() {
  const [input, setInput] = useState('');
  const [activeConversationId, setActiveConversationId] = useState('sess-outbound-01');

  const runtimeRows = [
    {
      key: 'CK-2026-0108',
      code: 'CK-2026-0108',
      applicant: '张明',
      department: '研发部',
      itemName: 'GPU 推理节点服务器',
      quantity: '2 台',
      stage: '并行会签 (2/3)',
      status: '待审批',
    },
    {
      key: 'CK-2026-0109',
      code: 'CK-2026-0109',
      applicant: '林悦',
      department: '研发部',
      itemName: '高速光模块 100G',
      quantity: '16 只',
      stage: '主管初审',
      status: '待审批',
    },
    {
      key: 'CK-2026-0102',
      code: 'CK-2026-0102',
      applicant: '陈浩',
      department: '运维部',
      itemName: '机柜 PDU 电源模块',
      quantity: '6 套',
      stage: '已办结',
      status: '已批准',
    },
  ];

  return (
    <div
      style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: '#f4f6f9',
        overflow: 'hidden',
      }}
    >
      <header
        style={{
          height: 52,
          background: '#0f172a',
          color: '#f8fafc',
          padding: '0 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #1e293b',
        }}
      >
        <Space size={12}>
          <Tag color="cyan" style={{ margin: 0, fontWeight: 600 }}>
            运行态应用
          </Tag>
          <Typography.Text style={{ color: '#f8fafc', fontWeight: 600, fontSize: 15 }}>
            智慧仓储与物资协同系统
          </Typography.Text>
          <Typography.Text style={{ color: '#94a3b8', fontSize: 12 }}>
            租户：先腾企业数字化租户 · 当前角色：研发物资管理员
          </Typography.Text>
        </Space>
        <Space size={16}>
          <Badge
            status="processing"
            text={<span style={{ color: '#cbd5e1' }}>待办审批 2 项</span>}
          />
          <Tag color="geekblue" style={{ margin: 0 }}>
            张凯 (u_zhangkai)
          </Tag>
        </Space>
      </header>

      <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
        <aside
          style={{
            width: 208,
            background: '#ffffff',
            borderRight: '1px solid #e2e8f0',
            padding: '16px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {[
            { label: '工作台总览', active: false },
            { label: '出库申请审批列表', active: true },
            { label: '库存台账与批次', active: false },
            { label: '我的待办事项 (2)', active: false },
            { label: '数据同步监控', active: false },
          ].map((menu) => (
            <div
              key={menu.label}
              style={{
                padding: '9px 12px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: menu.active ? 600 : 400,
                color: menu.active ? '#1677ff' : '#334155',
                background: menu.active ? '#eff6ff' : 'transparent',
              }}
            >
              {menu.label}
            </div>
          ))}
        </aside>

        <main style={{ flex: 1, padding: '20px 24px', overflow: 'hidden' }}>
          <div style={{ maxWidth: 790, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Card size="small" styles={{ body: { padding: '14px 18px' } }}>
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    物资流转 / 出库申请审批列表（已接收助手单次预填参数）
                  </Typography.Text>
                  <Typography.Title level={4} style={{ margin: '4px 0 0' }}>
                    出库申请审批列表
                  </Typography.Title>
                </div>
                <Space>
                  <Tag color="blue">departmentId = 研发部</Tag>
                  <Tag color="gold">status = 待审批</Tag>
                  <Button type="primary">新建出库单</Button>
                </Space>
              </div>
            </Card>

            <Card size="small" title="筛选条件">
              <Space wrap size={12}>
                <Select
                  value="研发部"
                  style={{ width: 160 }}
                  options={[{ label: '研发部', value: '研发部' }]}
                />
                <Select
                  value="待审批"
                  style={{ width: 150 }}
                  options={[{ label: '待审批', value: '待审批' }]}
                />
                <Input placeholder="输入申请单号或物资名称" style={{ width: 210 }} />
                <Button type="primary">查询</Button>
                <Button>重置</Button>
              </Space>
            </Card>

            <Card size="small" title="出库申请明细（当前数据范围：本部门及本人协办）">
              <Table
                size="small"
                pagination={{ current: 1, pageSize: 10, total: 2 }}
                dataSource={runtimeRows}
                columns={[
                  { title: '申请单号', dataIndex: 'code', key: 'code', width: 125 },
                  { title: '申请人', dataIndex: 'applicant', key: 'applicant', width: 80 },
                  { title: '部门', dataIndex: 'department', key: 'department', width: 80 },
                  { title: '申领物资', dataIndex: 'itemName', key: 'itemName' },
                  { title: '数量', dataIndex: 'quantity', key: 'quantity', width: 76 },
                  { title: '当前节点', dataIndex: 'stage', key: 'stage', width: 126 },
                  {
                    title: '状态',
                    dataIndex: 'status',
                    key: 'status',
                    width: 82,
                    render: (val: string) => (
                      <Tag color={val === '待审批' ? 'processing' : 'success'}>{val}</Tag>
                    ),
                  },
                ]}
              />
            </Card>
          </div>
        </main>

        <AgentChatView
          displayMode="floating"
          defaultOpen
          position="right-bottom"
          width={620}
          height={860}
          title="应用业务助手 · 契约受控执行"
          placeholder="描述查询、打开页面预填或录入草稿需求，回车发送..."
          showConversationList
          conversationListWidth={176}
          activeConversationId={activeConversationId}
          onConversationSelect={setActiveConversationId}
          onNewConversation={() => undefined}
          conversationItems={[
            { key: 'sess-outbound-01', label: '研发部待审查询与申领' },
            { key: 'sess-todo-02', label: '我的会签待办核验' },
            { key: 'sess-stock-03', label: '安全库存阈值统计' },
          ]}
          input={input}
          attachments={[]}
          onInputChange={setInput}
          onSubmit={() => undefined}
          onAttachFiles={() => undefined}
          onRemoveAttachment={() => undefined}
          messages={[
            {
              key: 'msg-user-1',
              role: 'user',
              content:
                '帮我查一下研发部待审批的出库申请，同时帮我起草一张申领 4 块 NVMe 固态盘的出库单。',
              createdAt: 1_778_212_800_000,
            },
            {
              key: 'msg-assistant-1',
              role: 'assistant',
              createdAt: 1_778_212_815_000,
              content: (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 13, lineHeight: 1.6, color: '#1e293b' }}>
                    已调用已发布只读接口 <code>queryOutboundPending</code>
                    （受当前登录角色数据范围约束），研发部共有 <strong>2 笔待审批</strong>
                    出库单（CK-2026-0108、CK-2026-0109）。已为您生成列表页预填入口与待确认申领草稿：
                  </div>

                  <div
                    style={{
                      border: '1px solid #bfdbfe',
                      background: '#f8fbff',
                      borderRadius: 10,
                      padding: '10px 12px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 6,
                      }}
                    >
                      <Typography.Text strong style={{ fontSize: 12.5, color: '#1d4ed8' }}>
                        页面导航预填 · 出库申请审批列表
                      </Typography.Text>
                      <Tag color="blue" style={{ margin: 0, fontSize: 11 }}>
                        paramsSchema 已校验
                      </Tag>
                    </div>
                    <div style={{ fontSize: 12, color: '#475569', marginBottom: 8 }}>
                      预填参数：<code>departmentId=&quot;研发部&quot;</code>，
                      <code>status=&quot;待审批&quot;</code>（单次消费，不自动提交）
                    </div>
                    <Button size="small" type="primary" ghost>
                      打开业务页面
                    </Button>
                  </div>

                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid #fed7aa',
                      background: '#fffaf5',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 8,
                      }}
                    >
                      <Space size={6}>
                        <Tag color="orange" style={{ margin: 0 }}>
                          写操作草稿 formDraft
                        </Tag>
                        <Typography.Text strong style={{ fontSize: 12.5 }}>
                          新建出库申请（createOutboundOrder）
                        </Typography.Text>
                      </Space>
                      <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                        revision: v3 · 需人工确认
                      </Typography.Text>
                    </div>
                    <Form layout="vertical" size="small">
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <Form.Item label="申请部门 (deptCode)" style={{ marginBottom: 6 }}>
                          <Select
                            value="研发部 (RD-01)"
                            options={[{ label: '研发部 (RD-01)', value: '研发部 (RD-01)' }]}
                          />
                        </Form.Item>
                        <Form.Item label="申领数量 (quantity · 块)" style={{ marginBottom: 6 }}>
                          <InputNumber value={4} min={1} style={{ width: '100%' }} />
                        </Form.Item>
                      </div>
                      <Form.Item label="物资名称与规格 (itemSpec)" style={{ marginBottom: 8 }}>
                        <Input value="企业级 NVMe SSD 3.84TB (PCIe 4.0)" readOnly />
                      </Form.Item>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                          提交后经 Java 后端重新校验接口权限与事务边界
                        </Typography.Text>
                        <Space size={8}>
                          <Button size="small">取消草稿</Button>
                          <Button size="small" type="primary">
                            确认执行
                          </Button>
                        </Space>
                      </div>
                    </Form>
                  </div>
                </div>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}

function Root() {
  const antdLocale = useAntdLocale();
  const params = getSearchParams();
  const view = params.get('view')?.trim();
  const projectId = getProjectId();
  const backendApplications = getBackendApplications();
  const enableAppHost = params.get('mode') !== 'local';
  const applicationId = params.get('appId')?.trim() || 'attendance-admin';
  const vfsAdapter = useMemo(() => {
    const adapter: VirtualFileSystemAdapter & {
      captureReadyProjectGeneration?: () => Promise<string>;
    } = new IndexedDBFileSystemAdapter();
    adapter.captureProjectGeneration = () => '1';
    adapter.captureReadyProjectGeneration = async () => '1';
    return adapter;
  }, []);

  if (view === 'business-assistant') {
    return (
      <StrictMode>
        <ConfigProvider locale={antdLocale ?? zhCN}>
          <BusinessAssistantRuntimeDemo />
        </ConfigProvider>
      </StrictMode>
    );
  }

  return (
    <StrictMode>
      <ConfigProvider locale={antdLocale ?? zhCN}>
        <PreviewShellApp
          workspaceId={DOCS_SCREENSHOT_WORKSPACE_ID}
          projectId={projectId}
          urlProjectIdOverride={projectId}
          vfsAdapter={vfsAdapter}
          title="考勤与仓储协同系统"
          tenantName="先腾企业数字化租户"
          topUnit="centit"
          selectedTopUnit="centit"
          tenantOptions={DEFAULT_TENANT_OPTIONS}
          userName="张凯"
          userTenantRoleName="租户管理员"
          allowCreateLocalProjects={!enableAppHost}
          showCodexMcpSetup={enableAppHost}
          codexMcpConnected={true}
          codexMcpStatus={{
            connected: true,
            active: false,
            lastToolName: 'artifact_stage',
          }}
          backendApplications={backendApplications}
          {...(enableAppHost
            ? {
                locodeDatabaseHost: {
                  applicationId,
                  topUnit: 'centit',
                  userCode: 'u_zhangkai',
                  tenantRole: 'admin',
                },
              }
            : {})}
        />
      </ConfigProvider>
    </StrictMode>
  );
}

async function start() {
  const container = document.getElementById('root');
  if (!container) {
    throw new Error('Root element not found');
  }

  try {
    await bootstrapWorkspaceLocale(DOCS_SCREENSHOT_WORKSPACE_ID);
  } catch {
    // Fall back to browser locale if workspace preferences are unavailable.
  }

  createRoot(container).render(<Root />);
}

void start();
