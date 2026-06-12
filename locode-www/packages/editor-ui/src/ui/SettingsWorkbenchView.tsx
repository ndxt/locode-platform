import React from 'react';
import {
  Button,
  DatePicker,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Upload,
} from 'antd';
import type { TableColumnsType, TablePaginationConfig } from 'antd';
import {
  CloudUpload,
  Copy,
  Download,
  Import,
  Link2Off,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload as UploadIcon,
  Wand2,
} from 'lucide-react';
import { ResizableSplitPane } from './ResizableSplitPane';
import './SettingsWorkbenchView.css';

const { TextArea } = Input;
const { Dragger } = Upload;

type SettingsResourceTabId = 'resources' | 'dictionary' | 'rules' | 'roles' | 'i18n' | 'versions';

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
  onClick?: () => void;
};

type SettingsResourceRow = {
  id: string;
  name: string;
  type?: string;
  url?: string;
  code?: string;
  description?: string;
  creator?: string;
  mergeStatus?: 'B' | 'Y' | 'N';
  status: string;
  updatedAt: string;
};

type SettingsFilterValues = {
  keyword?: string;
  type?: string;
  creator?: string;
  dateRange?: [unknown, unknown];
};

type SettingsPagedData<T> = {
  rows: T[];
  pageDesc: {
    pageNo: number;
    pageSize: number;
    totalRows: number;
  };
};

const SETTINGS_RESOURCE_TABS: Array<{ id: SettingsResourceTabId; label: string }> = [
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

const SETTINGS_TABLE_DATA: Record<SettingsResourceTabId, SettingsPagedData<SettingsResourceRow>> = {
  resources: {
    rows: [
      {
        id: 'svc-order',
        name: '订单数据库',
        type: 'D',
        url: 'jdbc:mysql://localhost:3306/order',
        status: '已关联',
        updatedAt: '2026-06-01',
      },
      {
        id: 'svc-http',
        name: '用户中心服务',
        type: 'H',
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
        type: 'L',
        description: '订单流转状态字典',
        status: '已关联',
        updatedAt: '2026-06-02',
      },
      {
        id: 'dict-area',
        code: 'area_tree',
        name: '行政区划',
        type: 'T',
        description: '树形区域字典',
        status: '已关联',
        updatedAt: '2026-06-04',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 2 },
  },
  rules: {
    rows: [
      {
        id: 'rule-phone',
        code: 'phone_required',
        name: '手机号校验',
        type: '校验规则',
        description: '校验手机号格式',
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
        description: '应用管理权限',
        status: '启用',
        updatedAt: '2026-05-26',
      },
      {
        id: 'role-viewer',
        code: 'viewer',
        name: '只读用户',
        type: '应用角色',
        description: '仅查看应用资源',
        status: '启用',
        updatedAt: '2026-05-27',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 2 },
  },
  i18n: {
    rows: [
      {
        id: 'locale-zh',
        code: 'zh_CN',
        name: '简体中文',
        type: '语言包',
        description: '默认语言',
        status: '默认',
        updatedAt: '2026-05-20',
      },
      {
        id: 'locale-en',
        code: 'en_US',
        name: 'English',
        type: '语言包',
        description: '英文语言包',
        status: '启用',
        updatedAt: '2026-05-21',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 2 },
  },
  versions: {
    rows: [
      {
        id: 'v-1',
        code: '1.0.0',
        name: '初始版本',
        type: '发布版本',
        creator: 'admin',
        mergeStatus: 'Y',
        status: '当前',
        updatedAt: '2026-05-18',
      },
      {
        id: 'v-2',
        code: '1.1.0',
        name: '资源配置调整',
        type: '开发版本',
        creator: 'designer',
        mergeStatus: 'N',
        status: '待处理',
        updatedAt: '2026-06-06',
      },
    ],
    pageDesc: { pageNo: 1, pageSize: 10, totalRows: 2 },
  },
};

const SERVICE_TYPE_LABELS: Record<string, string> = {
  D: '数据库',
  H: 'HTTP 服务',
  S: 'SOAP 服务',
};

const DICTIONARY_TYPE_LABELS: Record<string, string> = {
  L: '列表',
  T: '树型',
};

const RULE_TYPE_LABELS: Record<string, string> = {
  校验规则: '校验规则',
};

const MERGE_STATUS_LABELS: Record<string, { color: string; label: string }> = {
  B: { color: 'processing', label: '合并中' },
  Y: { color: 'success', label: '已合并' },
  N: { color: 'default', label: '待处理' },
};

const TAB_FILTER_PLACEHOLDERS: Record<SettingsResourceTabId, string> = {
  resources: '按资源名称搜索',
  dictionary: '按字典编码或名称搜索',
  rules: '按规则名称搜索',
  roles: '按角色名称搜索',
  i18n: '按语言编码或名称搜索',
  versions: '按版本标签搜索',
};

const TAB_CREATE_LABELS: Record<SettingsResourceTabId, string> = {
  resources: '引入资源',
  dictionary: '引入字典',
  rules: '引入规则',
  roles: '新增角色',
  i18n: '新增语言',
  versions: '新建版本',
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
      <div className="settings-basic-form__header">
        <h2>基本信息</h2>
        <div className="settings-basic-form__header-actions">
          <Tooltip title="保存">
            <Button aria-label="保存" type="primary" className="settings-save-button">
              <Save size={14} />
            </Button>
          </Tooltip>
          {BASIC_ACTIONS.map(({ key, ...action }) => (
            <IconButton key={key} {...action} />
          ))}
        </div>
      </div>

      <div className="settings-basic-grid">
        <section className="settings-basic-section">
          <div className="settings-basic-fields settings-basic-fields--two-col">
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
            <Form.Item className="settings-basic-fields__span-2" label="应用描述" name="applicationDesc">
              <TextArea rows={6} />
            </Form.Item>
          </div>
        </section>

        <section className="settings-basic-section">
          <h3>品牌与外观</h3>
          <div className="settings-basic-fields settings-basic-fields--two-col">
            <Form.Item label="应用 Logo">
              <UploadDropzone title="上传 Logo" hint="建议尺寸 192 x 192px" />
            </Form.Item>
            <Form.Item label="应用图标">
              <UploadDropzone title="上传图标" hint="建议尺寸 64 x 64px" />
            </Form.Item>
          </div>
        </section>

        <section className="settings-basic-section">
          <h3>访问与安全</h3>
          <div className="settings-basic-fields settings-basic-fields--two-col">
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
            <Form.Item className="settings-basic-fields__span-2" label="日志级别" name="logLevel">
              <Radio.Group>
                <Radio value="default">默认</Radio>
                <Radio value="ERROR">ERROR</Radio>
                <Radio value="INFO">INFO</Radio>
                <Radio value="DEBUG">DEBUG</Radio>
              </Radio.Group>
            </Form.Item>
          </div>
        </section>

        <section className="settings-basic-section">
          <h3>扩展脚本</h3>
          <div className="settings-basic-fields settings-basic-fields--two-col">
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
          </div>
        </section>
      </div>
    </Form>
  );
}

function renderStatus(status: string) {
  if (status === '启用' || status === '已关联' || status === '当前' || status === '默认') {
    return <Tag color="success">{status}</Tag>;
  }
  if (status === '待处理') return <Tag color="default">{status}</Tag>;
  return <Tag>{status || '-'}</Tag>;
}

function renderMergeStatus(value?: SettingsResourceRow['mergeStatus']) {
  const status = value ? MERGE_STATUS_LABELS[value] : undefined;
  const resolvedStatus = status ?? { color: 'default', label: '待处理' };
  return <Tag color={resolvedStatus.color}>{resolvedStatus.label}</Tag>;
}

function getFilteredRows(
  activeTab: SettingsResourceTabId,
  rows: SettingsResourceRow[],
  filters: SettingsFilterValues,
) {
  const keyword = filters.keyword?.trim().toLowerCase();
  const type = filters.type?.trim();
  return rows.filter((row) => {
    const mergeStatusLabel = row.mergeStatus ? MERGE_STATUS_LABELS[row.mergeStatus]?.label : '';
    const keywordMatched =
      !keyword ||
      [row.name, row.code, row.url, row.description, row.creator]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(keyword));
    const typeMatched =
      !type || row.type === type || row.status === type || mergeStatusLabel === type;
    const creatorMatched =
      activeTab !== 'versions' || !filters.creator || row.creator?.includes(filters.creator);
    return keywordMatched && typeMatched && creatorMatched;
  });
}

function getTabColumns(activeTab: SettingsResourceTabId): TableColumnsType<SettingsResourceRow> {
  if (activeTab === 'resources') {
    return [
      {
        title: '资源名称',
        dataIndex: 'name',
        key: 'name',
        ellipsis: true,
      },
      {
        title: '地址',
        dataIndex: 'url',
        key: 'url',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '资源类型',
        dataIndex: 'type',
        key: 'type',
        width: 120,
        render: (value: string) => SERVICE_TYPE_LABELS[value] ?? value ?? '-',
      },
      {
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: 110,
        render: renderStatus,
      },
      {
        title: '更新时间',
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 130,
      },
    ];
  }

  if (activeTab === 'dictionary') {
    return [
      {
        title: '字典编码',
        dataIndex: 'code',
        key: 'code',
        width: 180,
        ellipsis: true,
      },
      {
        title: '字典名称',
        dataIndex: 'name',
        key: 'name',
        width: 180,
        ellipsis: true,
      },
      {
        title: '类型',
        dataIndex: 'type',
        key: 'type',
        width: 110,
        render: (value: string) => DICTIONARY_TYPE_LABELS[value] ?? value ?? '-',
      },
      {
        title: '描述',
        dataIndex: 'description',
        key: 'description',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '更新时间',
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 130,
      },
    ];
  }

  if (activeTab === 'rules') {
    return [
      {
        title: '规则编码',
        dataIndex: 'code',
        key: 'code',
        width: 180,
        ellipsis: true,
      },
      {
        title: '规则名称',
        dataIndex: 'name',
        key: 'name',
        width: 180,
        ellipsis: true,
      },
      {
        title: '规则类型',
        dataIndex: 'type',
        key: 'type',
        width: 130,
        render: (value: string) => RULE_TYPE_LABELS[value] ?? value ?? '-',
      },
      {
        title: '描述',
        dataIndex: 'description',
        key: 'description',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: 100,
        render: renderStatus,
      },
    ];
  }

  if (activeTab === 'roles') {
    return [
      {
        title: '角色编码',
        dataIndex: 'code',
        key: 'code',
        width: 180,
        ellipsis: true,
      },
      {
        title: '角色名称',
        dataIndex: 'name',
        key: 'name',
        width: 180,
        ellipsis: true,
      },
      {
        title: '描述',
        dataIndex: 'description',
        key: 'description',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: 100,
        render: renderStatus,
      },
      {
        title: '更新时间',
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 130,
      },
    ];
  }

  if (activeTab === 'i18n') {
    return [
      {
        title: '语言编码',
        dataIndex: 'code',
        key: 'code',
        width: 180,
        ellipsis: true,
      },
      {
        title: '语言名称',
        dataIndex: 'name',
        key: 'name',
        width: 180,
        ellipsis: true,
      },
      {
        title: '说明',
        dataIndex: 'description',
        key: 'description',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: 100,
        render: renderStatus,
      },
      {
        title: '更新时间',
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 130,
      },
    ];
  }

  return [
    {
      title: '版本号',
      dataIndex: 'code',
      key: 'code',
      width: 140,
      ellipsis: true,
    },
    {
      title: '版本标签',
      dataIndex: 'name',
      key: 'name',
      ellipsis: true,
    },
    {
      title: '创建人',
      dataIndex: 'creator',
      key: 'creator',
      width: 120,
      render: (value: string) => value || '-',
    },
    {
      title: '合并状态',
      dataIndex: 'mergeStatus',
      key: 'mergeStatus',
      width: 110,
      render: renderMergeStatus,
    },
    {
      title: '创建时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 130,
    },
  ];
}

function buildOperationColumn(
  activeTab: SettingsResourceTabId,
): TableColumnsType<SettingsResourceRow>[number] {
  return {
    title: '操作',
    key: 'actions',
    width: activeTab === 'versions' ? 142 : 96,
    render: (_, row) => (
      <Space size={4}>
        {activeTab === 'versions' ? (
          <>
            <IconButton key="download" icon={Download} label="下载版本" />
            <IconButton key="import-draft" icon={Import} label="导入开发环境" />
            <IconButton key="import-published" icon={UploadIcon} label="导入运行环境" />
          </>
        ) : (
          <IconButton key="edit" icon={Pencil} label={`编辑${row.name}`} />
        )}
        <Popconfirm title={`删除（${row.name}）？`}>
          <Tooltip title={activeTab === 'resources' ? '解除关联' : '删除'}>
            <Button
              aria-label={activeTab === 'resources' ? '解除关联' : '删除'}
              className="settings-icon-button"
              danger
            >
              {activeTab === 'resources' ? <Link2Off size={14} /> : <Trash2 size={14} />}
            </Button>
          </Tooltip>
        </Popconfirm>
      </Space>
    ),
  };
}

function ResourceSettingsPanel({
  activeTab,
  createModalOpen,
  onCloseCreateModal,
}: {
  activeTab: SettingsResourceTabId;
  createModalOpen: boolean;
  onCloseCreateModal: () => void;
}) {
  const [filterForm] = Form.useForm<SettingsFilterValues>();
  const [pagination, setPagination] = React.useState<TablePaginationConfig>({
    current: SETTINGS_TABLE_DATA[activeTab].pageDesc.pageNo,
    pageSize: SETTINGS_TABLE_DATA[activeTab].pageDesc.pageSize,
  });
  const [filters, setFilters] = React.useState<SettingsFilterValues>({});
  const tabLabel = SETTINGS_RESOURCE_TABS.find((tab) => tab.id === activeTab)?.label ?? '';
  const data = SETTINGS_TABLE_DATA[activeTab];
  const filteredRows = React.useMemo(
    () => getFilteredRows(activeTab, data.rows, filters),
    [activeTab, data.rows, filters],
  );

  React.useEffect(() => {
    filterForm.resetFields();
    setFilters({});
    setPagination({
      current: data.pageDesc.pageNo,
      pageSize: data.pageDesc.pageSize,
      total: filteredRows.length,
    });
  }, [activeTab, data.pageDesc.pageNo, data.pageDesc.pageSize, filterForm]);

  const columns = React.useMemo<TableColumnsType<SettingsResourceRow>>(
    () => [...getTabColumns(activeTab), buildOperationColumn(activeTab)],
    [activeTab],
  );

  const typeOptions = React.useMemo(() => {
    if (activeTab === 'resources') {
      return Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => ({ value, label }));
    }
    if (activeTab === 'dictionary') {
      return Object.entries(DICTIONARY_TYPE_LABELS).map(([value, label]) => ({ value, label }));
    }
    if (activeTab === 'versions') {
      return Object.values(MERGE_STATUS_LABELS).map(({ label }) => ({ value: label, label }));
    }
    return [];
  }, [activeTab]);

  const applyFilters = () => {
    const nextFilters = filterForm.getFieldsValue();
    setFilters(nextFilters);
    setPagination((previous) => ({ ...previous, current: 1 }));
  };

  const resetFilters = () => {
    filterForm.resetFields();
    setFilters({});
    setPagination((previous) => ({ ...previous, current: 1 }));
  };

  return (
    <section className="settings-table-panel">
      <Form form={filterForm} className="settings-filter-form" layout="inline">
        <Form.Item name="keyword">
          <Input allowClear placeholder={TAB_FILTER_PLACEHOLDERS[activeTab]} />
        </Form.Item>
        {typeOptions.length ? (
          <Form.Item name="type">
            <Select
              allowClear
              placeholder={activeTab === 'versions' ? '合并状态' : '类型'}
              options={typeOptions}
            />
          </Form.Item>
        ) : null}
        {activeTab === 'versions' ? (
          <>
            <Form.Item name="creator">
              <Input allowClear placeholder="创建人" />
            </Form.Item>
            <Form.Item name="dateRange">
              <DatePicker.RangePicker />
            </Form.Item>
          </>
        ) : null}
        <div className="settings-filter-form__actions">
          <IconButton key="search" icon={Search} label="搜索" onClick={applyFilters} />
          <IconButton key="reset" icon={RotateCcw} label="重置" onClick={resetFilters} />
        </div>
      </Form>

      <Table
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={filteredRows}
        pagination={{
          ...pagination,
          total: filteredRows.length,
          showSizeChanger: true,
          showTotal: (total: number) => `共 ${total} 条`,
        }}
        tableLayout="fixed"
        onChange={(nextPagination: TablePaginationConfig) => setPagination(nextPagination)}
      />

      <Modal
        centered
        destroyOnHidden
        title={TAB_CREATE_LABELS[activeTab]}
        open={createModalOpen}
        okText="确认"
        onCancel={onCloseCreateModal}
        onOk={onCloseCreateModal}
      >
        <Form layout="vertical" className="settings-modal-form">
          <Form.Item label={activeTab === 'versions' ? '版本标签' : '名称'} required>
            <Input
              placeholder={activeTab === 'versions' ? '请输入版本标签' : `请输入${tabLabel}名称`}
            />
          </Form.Item>
          {activeTab !== 'resources' ? (
            <Form.Item label="编码">
              <Input placeholder="请输入编码" />
            </Form.Item>
          ) : (
            <Form.Item label="资源类型">
              <Select
                placeholder="请选择资源类型"
                options={Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
            </Form.Item>
          )}
          <Form.Item label="说明">
            <Input.TextArea rows={3} placeholder="请输入说明" />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}

export function SettingsWorkbenchView() {
  const [activeResourceTab, setActiveResourceTab] =
    React.useState<SettingsResourceTabId>('resources');
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  const activeTabLabel =
    SETTINGS_RESOURCE_TABS.find((tab) => tab.id === activeResourceTab)?.label ?? '资源配置';
  const resourceTabItems = React.useMemo(
    () =>
      SETTINGS_RESOURCE_TABS.map((tab) => ({
        key: tab.id,
        label: tab.label,
        children:
          tab.id === activeResourceTab ? (
            <ResourceSettingsPanel
              activeTab={activeResourceTab}
              createModalOpen={createModalOpen}
              onCloseCreateModal={() => setCreateModalOpen(false)}
            />
          ) : null,
      })),
    [activeResourceTab, createModalOpen],
  );

  return (
    <div className="settings-workbench">
      <main className="settings-workbench__body" aria-label={`应用设置 - ${activeTabLabel}`}>
        <ResizableSplitPane className="settings-workbench__split">
          <section className="settings-workbench__left" aria-label="基本信息">
            <BasicSettingsPanel />
          </section>
          <section className="settings-workbench__right" aria-label="配置项">
            <Tabs
              activeKey={activeResourceTab}
              className="settings-resource-tabs"
              items={resourceTabItems}
              tabBarExtraContent={{
                right: (
                  <Space size={6}>
                    <IconButton
                      key="add"
                      icon={Plus}
                      label={TAB_CREATE_LABELS[activeResourceTab]}
                      onClick={() => setCreateModalOpen(true)}
                    />
                  </Space>
                ),
              }}
              size="small"
              onChange={(key) => setActiveResourceTab(key as SettingsResourceTabId)}
            />
          </section>
        </ResizableSplitPane>
      </main>
    </div>
  );
}
