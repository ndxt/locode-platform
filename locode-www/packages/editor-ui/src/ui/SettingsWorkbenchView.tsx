import React from 'react';
import { Button, Form, Input, Radio, Space, Switch, Table, Tooltip, Upload } from 'antd';
import type { TableColumnsType, TablePaginationConfig } from 'antd';
import {
  BookOpen,
  CloudUpload,
  Code2,
  Copy,
  Download,
  FileText,
  History,
  Import,
  Languages,
  LayoutGrid,
  Link2,
  ListChecks,
  Palette,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload as UploadIcon,
  UserCog,
  Wand2,
} from 'lucide-react';
import './SettingsWorkbenchView.css';

const { TextArea } = Input;
const { Dragger } = Upload;

type SettingsTabId = 'basic' | 'resources' | 'dictionary' | 'rules' | 'roles' | 'i18n' | 'versions';

type SettingsTab = {
  id: SettingsTabId;
  label: string;
};

type SettingsBasicFormValues = {
  applicationId: string;
  appName: string;
  i18nEnabled: boolean;
  externalTag: string;
  applicationDesc: string;
  needLogin: boolean;
  limitLogin: boolean;
  disableHeartbeat: boolean;
  logLevel: 'default' | 'ERROR' | 'INFO' | 'DEBUG';
  styleScriptEnabled: boolean;
  jsScriptEnabled: boolean;
  routeScriptEnabled: boolean;
};

type SettingsScriptItem = {
  name: 'styleScriptEnabled' | 'jsScriptEnabled' | 'routeScriptEnabled';
  label: string;
  codeTitle: string;
};

type SettingsAction = {
  key: string;
  label: string;
  icon: typeof Download;
  danger?: boolean;
};

type SettingsResourceRow = {
  id: string;
  name: string;
  type: string;
  url?: string;
  code?: string;
  status: string;
  updatedAt: string;
};

type SettingsPagedData<T> = {
  rows: T[];
  pageDesc: {
    pageNo: number;
    pageSize: number;
    totalRows: number;
  };
};

const SETTINGS_TABS: SettingsTab[] = [
  { id: 'basic', label: '基本信息' },
  { id: 'resources', label: '资源配置' },
  { id: 'dictionary', label: '字典配置' },
  { id: 'rules', label: '规则配置' },
  { id: 'roles', label: '角色配置' },
  { id: 'i18n', label: '国际化' },
  { id: 'versions', label: '版本控制' },
];

const INITIAL_VALUES: SettingsBasicFormValues = {
  applicationId: 'zP8YUbn5QnWkJrIQDtKYcQ',
  appName: 'AIGIS',
  i18nEnabled: true,
  externalTag: '',
  applicationDesc:
    'AI - 人工智能\nGenerated - 自动生成\nInterface / Instant / Intelligent - 接口 / 即时 / 智能\nSystem / Service / Software - 系统 / 服务 / 软件',
  needLogin: true,
  limitLogin: true,
  disableHeartbeat: false,
  logLevel: 'default',
  styleScriptEnabled: false,
  jsScriptEnabled: false,
  routeScriptEnabled: false,
};

const SCRIPT_ITEMS: SettingsScriptItem[] = [
  { name: 'styleScriptEnabled', label: '启用样式脚本', codeTitle: '编辑样式脚本' },
  { name: 'jsScriptEnabled', label: '启用 JS 脚本', codeTitle: '编辑 JS 脚本' },
  { name: 'routeScriptEnabled', label: '启用路由脚本', codeTitle: '编辑路由脚本' },
];

const BASIC_ACTIONS: SettingsAction[] = [
  { key: 'export-app', label: '导出应用', icon: Download },
  { key: 'export-module', label: '按模块导出', icon: Download },
  { key: 'export-resource', label: '导出资源包', icon: UploadIcon },
  { key: 'import-app', label: '导入应用', icon: Import },
  { key: 'delete-app', label: '删除应用', icon: Trash2, danger: true },
];

const SETTINGS_TABLE_DATA: Record<
  Exclude<SettingsTabId, 'basic'>,
  SettingsPagedData<SettingsResourceRow>
> = {
  resources: {
    rows: [
      {
        id: 'svc-order',
        name: '订单数据库',
        type: '数据库',
        url: 'jdbc:mysql://localhost:3306/order',
        status: '已关联',
        updatedAt: '2026-06-01',
      },
      {
        id: 'svc-http',
        name: '用户中心服务',
        type: 'HTTP 服务',
        url: '/api/users',
        status: '已关联',
        updatedAt: '2026-06-03',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 2 },
  },
  dictionary: {
    rows: [
      {
        id: 'dict-status',
        code: 'order_status',
        name: '订单状态',
        type: '列表',
        status: '已关联',
        updatedAt: '2026-06-02',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 1 },
  },
  rules: {
    rows: [
      {
        id: 'rule-phone',
        code: 'phone_required',
        name: '手机号校验',
        type: '校验规则',
        status: '启用',
        updatedAt: '2026-05-28',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 1 },
  },
  roles: {
    rows: [
      {
        id: 'role-admin',
        code: 'admin',
        name: '管理员',
        type: '应用角色',
        status: '启用',
        updatedAt: '2026-05-26',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 1 },
  },
  i18n: {
    rows: [
      {
        id: 'locale-zh',
        code: 'zh_CN',
        name: '简体中文',
        type: '语言包',
        status: '默认',
        updatedAt: '2026-05-20',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 1 },
  },
  versions: {
    rows: [
      {
        id: 'v-1',
        code: '1.0.0',
        name: '初始版本',
        type: '发布版本',
        status: '当前',
        updatedAt: '2026-05-18',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 1 },
  },
};

const TAB_ICON: Record<Exclude<SettingsTabId, 'basic'>, typeof Link2> = {
  resources: Link2,
  dictionary: BookOpen,
  rules: ListChecks,
  roles: UserCog,
  i18n: Languages,
  versions: History,
};

function IconButton({
  label,
  icon: Icon,
  danger,
  disabled,
  onClick,
}: SettingsAction & { disabled?: boolean; onClick?: () => void }) {
  const buttonProps: {
    danger?: boolean;
    disabled?: boolean;
    onClick?: () => void;
  } = {};
  if (danger !== undefined) buttonProps.danger = danger;
  if (disabled !== undefined) buttonProps.disabled = disabled;
  if (onClick !== undefined) buttonProps.onClick = onClick;

  return (
    <Tooltip title={label}>
      <Button aria-label={label} className="settings-icon-button" {...buttonProps}>
        <Icon size={14} />
      </Button>
    </Tooltip>
  );
}

function SettingsCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof FileText;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="settings-card">
      <div className="settings-card__title">
        <Icon size={20} />
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function UploadDropzone({ title, hint }: { title: string; hint: string }) {
  return (
    <Dragger
      accept=".jpg,.jpeg,.png,.svg"
      beforeUpload={() => false}
      className="settings-upload"
      maxCount={1}
      showUploadList={false}
    >
      <CloudUpload size={30} />
      <div className="settings-upload__title">{title}</div>
      <div className="settings-upload__hint">{hint}</div>
    </Dragger>
  );
}

function BasicSettingsPanel() {
  const [form] = Form.useForm<SettingsBasicFormValues>();
  const scriptValues = Form.useWatch([], form) ?? INITIAL_VALUES;

  const copyApplicationId = React.useCallback(() => {
    const applicationId = form.getFieldValue('applicationId');
    void navigator.clipboard?.writeText(applicationId);
  }, [form]);

  return (
    <Form
      form={form}
      className="settings-basic-form"
      initialValues={INITIAL_VALUES}
      layout="horizontal"
      labelCol={{ flex: '150px' }}
      wrapperCol={{ flex: 'auto' }}
    >
      <div className="settings-basic-grid">
        <SettingsCard icon={FileText} title="应用基础信息">
          <Form.Item label="应用ID" name="applicationId">
            <Input
              readOnly
              suffix={
                <IconButton
                  key="copy-id"
                  icon={Copy}
                  label="复制应用ID"
                  onClick={copyApplicationId}
                />
              }
            />
          </Form.Item>
          <Form.Item
            label="应用名称"
            name="appName"
            rules={[{ required: true, message: '请输入应用名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label="国际化" name="i18nEnabled" valuePropName="checked">
            <Switch checkedChildren="开" unCheckedChildren="关" />
          </Form.Item>
          <Form.Item label="应用外部标签" name="externalTag">
            <Input placeholder="请输入应用外部标签" />
          </Form.Item>
          <Form.Item label="应用描述" name="applicationDesc">
            <TextArea rows={6} />
          </Form.Item>
        </SettingsCard>

        <SettingsCard icon={Palette} title="品牌与外观">
          <Form.Item label="应用 Logo">
            <UploadDropzone title="上传 Logo" hint="建议尺寸 192 x 192px" />
          </Form.Item>
          <Form.Item label="应用图标">
            <UploadDropzone title="上传图标" hint="建议尺寸 64 x 64px" />
          </Form.Item>
        </SettingsCard>

        <SettingsCard icon={ShieldCheck} title="访问与安全">
          <Form.Item label="需要登录" name="needLogin" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item
            label="限制登录权限"
            name="limitLogin"
            valuePropName="checked"
            extra="需要显式配置权限的用户才能访问"
          >
            <Switch />
          </Form.Item>
          <Form.Item
            label="禁用心跳"
            name="disableHeartbeat"
            valuePropName="checked"
            extra="需要刷新页面生效"
          >
            <Switch />
          </Form.Item>
          <Form.Item label="日志级别" name="logLevel">
            <Radio.Group>
              <Radio value="default">默认</Radio>
              <Radio value="ERROR">ERROR</Radio>
              <Radio value="INFO">INFO</Radio>
              <Radio value="DEBUG">DEBUG</Radio>
            </Radio.Group>
          </Form.Item>
        </SettingsCard>

        <SettingsCard icon={Code2} title="扩展脚本">
          {SCRIPT_ITEMS.map((script) => {
            const enabled = Boolean(scriptValues[script.name]);
            return (
              <Form.Item
                key={script.name}
                label={script.label}
                name={script.name}
                valuePropName="checked"
              >
                <Space size={10}>
                  <Switch />
                  <IconButton
                    key={script.codeTitle}
                    icon={Wand2}
                    label={enabled ? script.codeTitle : '启用后可编辑'}
                    disabled={!enabled}
                  />
                </Space>
              </Form.Item>
            );
          })}
        </SettingsCard>
      </div>

      <section className="settings-actions">
        {BASIC_ACTIONS.map(({ key, ...action }) => (
          <IconButton key={key} {...action} />
        ))}
      </section>
    </Form>
  );
}

function ResourceSettingsPanel({ activeTab }: { activeTab: Exclude<SettingsTabId, 'basic'> }) {
  const [pagination, setPagination] = React.useState<TablePaginationConfig>({
    current: SETTINGS_TABLE_DATA[activeTab].pageDesc.pageNo,
    pageSize: SETTINGS_TABLE_DATA[activeTab].pageDesc.pageSize,
  });
  const Icon = TAB_ICON[activeTab];
  const tabLabel = SETTINGS_TABS.find((tab) => tab.id === activeTab)?.label ?? '';
  const data = SETTINGS_TABLE_DATA[activeTab];

  React.useEffect(() => {
    setPagination({
      current: data.pageDesc.pageNo,
      pageSize: data.pageDesc.pageSize,
      total: data.pageDesc.totalRows,
    });
  }, [data.pageDesc.pageNo, data.pageDesc.pageSize, data.pageDesc.totalRows]);

  const columns = React.useMemo<TableColumnsType<SettingsResourceRow>>(
    () => [
      {
        title: activeTab === 'resources' ? '资源名称' : '名称',
        dataIndex: 'name',
        key: 'name',
        ellipsis: true,
      },
      {
        title: activeTab === 'resources' ? '地址' : '编码',
        key: 'codeOrUrl',
        ellipsis: true,
        render: (_: unknown, row: SettingsResourceRow) => row.url ?? row.code ?? '-',
      },
      {
        title: '类型',
        dataIndex: 'type',
        key: 'type',
        width: 130,
      },
      {
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: 110,
      },
      {
        title: '更新时间',
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 130,
      },
      {
        title: '操作',
        key: 'actions',
        width: 88,
        render: () => (
          <Space size={4}>
            <IconButton key="refresh-row" icon={RefreshCw} label="刷新" />
            <IconButton key="unlink-row" icon={Trash2} label="解除关联" danger />
          </Space>
        ),
      },
    ],
    [activeTab],
  );

  return (
    <section className="settings-table-panel">
      <div className="settings-table-panel__header">
        <div className="settings-table-panel__title">
          <Icon size={18} />
          <h2>{tabLabel}</h2>
        </div>
        <Space size={6}>
          <IconButton key="add" icon={Plus} label={`新增${tabLabel}`} />
          <IconButton key="refresh" icon={RefreshCw} label="刷新" />
        </Space>
      </div>
      <Table
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={data.rows}
        pagination={{
          ...pagination,
          total: data.pageDesc.totalRows,
          showSizeChanger: true,
          showTotal: (total: number) => `共 ${total} 条`,
        }}
        tableLayout="fixed"
        onChange={(nextPagination: TablePaginationConfig) => setPagination(nextPagination)}
      />
    </section>
  );
}

export function SettingsWorkbenchView() {
  const [activeTab, setActiveTab] = React.useState<SettingsTabId>('basic');
  const activeTabLabel = SETTINGS_TABS.find((tab) => tab.id === activeTab)?.label ?? '基本信息';

  return (
    <div className="settings-workbench">
      <header className="settings-workbench__header">
        <div className="settings-workbench__brand">
          <LayoutGrid size={30} fill="currentColor" />
          <h1>应用设置</h1>
        </div>
        <nav aria-label="应用设置标签页" className="settings-workbench__tabs">
          {SETTINGS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-current={tab.id === activeTab ? 'page' : undefined}
              className={tab.id === activeTab ? 'is-active' : undefined}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
        <Tooltip title="保存">
          <Button aria-label="保存" type="primary" className="settings-save-button">
            <Save size={14} />
          </Button>
        </Tooltip>
      </header>

      <main className="settings-workbench__body" aria-label={activeTabLabel}>
        {activeTab === 'basic' ? (
          <BasicSettingsPanel />
        ) : (
          <ResourceSettingsPanel activeTab={activeTab} />
        )}
      </main>
    </div>
  );
}
