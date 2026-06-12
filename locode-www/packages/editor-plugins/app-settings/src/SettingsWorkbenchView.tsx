import React from 'react';
import {
  Button,
  DatePicker,
  Form,
  Input,
  message,
  Modal,
  Popconfirm,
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
import {
  getPluginBackendAccess,
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginWorkspaceAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import { LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS } from './settings-workbench-commands';
import './style.css';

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
  onClick?: (() => void) | undefined;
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
  hostResourceId?: string;
  resourceType?: '1' | '2' | '3';
  roleCode?: string;
  versionId?: string;
  noteInfo?: string;
};

type SettingsModalState = {
  open: boolean;
  mode: 'create' | 'edit';
  row?: SettingsResourceRow;
};

type SettingsCreateFormValues = {
  resourceId?: string;
  roleCode?: string;
  roleName?: string;
  roleDesc?: string;
  versionType?: 'D' | 'P' | 'G';
  versionLabel?: string;
  noteInfo?: string;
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

type SettingsHostRowsLoadResult = {
  rows: SettingsResourceRow[];
  errorMessage?: string | undefined;
};

type SettingsWorkbenchViewProps = {
  pluginContext?: PluginContext | undefined;
};

type SettingsSelectOption = {
  value: string;
  label: string;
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
  { name: 'styleScriptEnabled', label: '样式脚本', codeTitle: '编辑样式脚本' },
  { name: 'jsScriptEnabled', label: 'JS脚本', codeTitle: '编辑 JS 脚本' },
  { name: 'routeScriptEnabled', label: '路由脚本', codeTitle: '编辑路由脚本' },
];

const LOG_LEVEL_OPTIONS: Array<{ value: SettingsBasicFormValues['logLevel']; label: string }> = [
  { value: 'default', label: '默认' },
  { value: 'ERROR', label: 'ERROR' },
  { value: 'INFO', label: 'INFO' },
  { value: 'DEBUG', label: 'DEBUG' },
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

const SETTINGS_VERSION_TYPE_OPTIONS: SettingsSelectOption[] = [
  { value: 'D', label: '从草稿创建' },
  { value: 'P', label: '从运行环境创建' },
  { value: 'G', label: '从 Git 拉取' },
];

const SETTINGS_HOST_TAB_COMMANDS: Partial<Record<SettingsResourceTabId, string>> = {
  resources: LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.listServices,
  dictionary: LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.listDictionaries,
  rules: LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.listRules,
  roles: LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.listRoles,
  versions: LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.listVersions,
};

const settingsHostRowsInflightByKey = new Map<string, Promise<SettingsHostRowsLoadResult>>();

function buildSettingsHostRowsRequestKey(params: {
  workspaceId: string;
  activeTab: SettingsResourceTabId;
  listCommandId: string;
  applicationId: string;
  topUnit: string;
}) {
  return [
    params.workspaceId,
    params.activeTab,
    params.listCommandId,
    params.applicationId,
    params.topUnit,
  ].join('::');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

function pickRowList(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter(isRecord);
  }
  if (!isRecord(payload)) {
    return [];
  }
  if (Array.isArray(payload.rows)) {
    return payload.rows.filter(isRecord);
  }
  if (Array.isArray(payload.objList)) {
    return payload.objList.filter(isRecord);
  }
  if (isRecord(payload.data)) {
    return pickRowList(payload.data);
  }
  return [];
}

function notifySuccess(pluginContext: PluginContext | undefined, nextMessage: string) {
  const { notifications } = getPluginFeedbackAccess(pluginContext ?? {});
  if (notifications?.success) {
    notifications.success(nextMessage);
    return;
  }
  void message.success(nextMessage);
}

function notifyError(pluginContext: PluginContext | undefined, nextMessage: string) {
  const { notifications } = getPluginFeedbackAccess(pluginContext ?? {});
  if (notifications?.error) {
    notifications.error(nextMessage);
    return;
  }
  void message.error(nextMessage);
}

function normalizeHostSettingsRows(
  activeTab: SettingsResourceTabId,
  payload: unknown,
): SettingsResourceRow[] {
  const rows = pickRowList(payload);
  if (activeTab === 'resources') {
    return rows.map((row) => {
      const resourceId =
        pickString(row.resourceId) || pickString(row.serviceId) || pickString(row.id);
      return {
        id: resourceId,
        name: pickString(row.serviceName) || pickString(row.name),
        type: pickString(row.serviceType) || pickString(row.type),
        url: pickString(row.serviceUrl) || pickString(row.url),
        description: pickString(row.desc) || pickString(row.description),
        status: '已关联',
        updatedAt: pickString(row.allotTime) || pickString(row.lastUpdateTime),
        hostResourceId: resourceId,
        resourceType: '1',
      };
    });
  }
  if (activeTab === 'dictionary') {
    return rows.map((row) => {
      const resourceId =
        pickString(row.resourceId) || pickString(row.catalogCode) || pickString(row.id);
      return {
        id: resourceId,
        code: pickString(row.catalogCode) || resourceId,
        name: pickString(row.catalogName) || pickString(row.name),
        type: pickString(row.catalogType) || pickString(row.type),
        description: pickString(row.catalogDesc) || pickString(row.description),
        status: '已关联',
        updatedAt: pickString(row.allotTime) || pickString(row.lastUpdateTime),
        hostResourceId: resourceId,
        resourceType: '2',
      };
    });
  }
  if (activeTab === 'rules') {
    return rows.map((row) => {
      const resourceId = pickString(row.resourceId) || pickString(row.ruleId) || pickString(row.id);
      return {
        id: resourceId,
        code: pickString(row.ruleId) || resourceId,
        name: pickString(row.ruleName) || pickString(row.name),
        type: pickString(row.ruleType) || pickString(row.type),
        description: pickString(row.ruleDesc) || pickString(row.ruleFormula),
        status: '已关联',
        updatedAt: pickString(row.lastUpdateTime) || pickString(row.updateTime),
        hostResourceId: resourceId,
        resourceType: '3',
      };
    });
  }
  if (activeTab === 'roles') {
    return rows.map((row) => {
      const roleCode = pickString(row.roleCode) || pickString(row.id);
      const isValid = pickString(row.isValid);
      return {
        id: roleCode,
        code: roleCode,
        name: pickString(row.roleName) || pickString(row.name),
        description: pickString(row.roleDesc) || pickString(row.description),
        type: '应用角色',
        status: isValid === 'F' ? '停用' : '启用',
        updatedAt: pickString(row.lastUpdateTime),
        roleCode,
      };
    });
  }
  if (activeTab === 'versions') {
    return rows.map((row) => {
      const versionId = pickString(row.versionId) || pickString(row.id);
      return {
        id: versionId,
        code: versionId,
        name: pickString(row.versionLabel) || pickString(row.name),
        creator: pickString(row.creator),
        mergeStatus: (pickString(row.mergeStatus) as 'B' | 'Y' | 'N') || 'N',
        status: '当前',
        updatedAt: pickString(row.createTime) || pickString(row.updatedAt),
        noteInfo: pickString(row.noteInfo),
        versionId,
      };
    });
  }
  return [];
}

function buildSettingsSelectOptions(
  activeTab: SettingsResourceTabId,
  payload: unknown,
  existingRows: SettingsResourceRow[],
): SettingsSelectOption[] {
  const rows = pickRowList(payload);
  const excludedIds = new Set(
    existingRows
      .map((row) => row.hostResourceId || row.roleCode || row.versionId || row.id)
      .filter(Boolean),
  );
  if (activeTab === 'resources') {
    return rows
      .map((row) => ({
        value: pickString(row.serviceId) || pickString(row.resourceId) || pickString(row.id),
        label: pickString(row.serviceName) || pickString(row.name),
      }))
      .filter((option) => option.value && option.label && !excludedIds.has(option.value));
  }
  if (activeTab === 'dictionary') {
    return rows
      .map((row) => ({
        value: pickString(row.catalogCode) || pickString(row.resourceId) || pickString(row.id),
        label: pickString(row.catalogName) || pickString(row.name),
      }))
      .filter((option) => option.value && option.label && !excludedIds.has(option.value));
  }
  if (activeTab === 'rules') {
    return rows
      .map((row) => ({
        value: pickString(row.ruleId) || pickString(row.id),
        label: pickString(row.ruleName) || pickString(row.name),
      }))
      .filter((option) => option.value && option.label && !excludedIds.has(option.value));
  }
  return [];
}

function IconButton({
  label,
  icon: Icon,
  danger,
  disabled,
  onClick,
}: SettingsAction & { disabled?: boolean | undefined; onClick?: (() => void) | undefined }) {
  const buttonProps: Partial<{
    danger: boolean;
    disabled: boolean;
    onClick: () => void;
  }> = {};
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
      labelCol={{ span: 6 }}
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
            <Form.Item label="外部标签" name="externalTag">
              <Input placeholder="请输入应用外部标签" />
            </Form.Item>
            <Form.Item
              labelCol={{ span: 3 }}
              className="settings-basic-fields__span-2"
              label="描述"
              name="applicationDesc"
            >
              <TextArea rows={4} />
            </Form.Item>
          </div>
        </section>

        <section className="settings-basic-section">
          <h3>品牌与外观</h3>
          <div className="settings-basic-fields settings-basic-fields--two-col">
            <Form.Item label="Logo">
              <UploadDropzone title="上传 Logo" hint="建议尺寸 192 x 192px" />
            </Form.Item>
            <Form.Item label="图标">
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
              label="登录权限"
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
              <Select aria-label="日志级别" options={LOG_LEVEL_OPTIONS} />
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

type SettingsRowActionHandlers = {
  onDeleteRow?: ((row: SettingsResourceRow) => void) | undefined;
  onEditRow?: ((row: SettingsResourceRow) => void) | undefined;
  onDownloadVersion?: ((row: SettingsResourceRow) => void) | undefined;
  onImportDraftVersion?: ((row: SettingsResourceRow) => void) | undefined;
  onImportPublishedVersion?: ((row: SettingsResourceRow) => void) | undefined;
};

function buildOperationColumn(
  activeTab: SettingsResourceTabId,
  actions: SettingsRowActionHandlers,
): TableColumnsType<SettingsResourceRow>[number] {
  return {
    title: '操作',
    key: 'actions',
    width: activeTab === 'versions' ? 142 : 96,
    render: (_, row) => (
      <Space size={4}>
        {activeTab === 'versions' ? (
          <>
            <IconButton
              key="download"
              icon={Download}
              label="下载版本"
              onClick={
                actions.onDownloadVersion ? () => actions.onDownloadVersion?.(row) : undefined
              }
            />
            <IconButton
              key="import-draft"
              icon={Import}
              label="导入开发环境"
              onClick={
                actions.onImportDraftVersion ? () => actions.onImportDraftVersion?.(row) : undefined
              }
            />
            <IconButton
              key="import-published"
              icon={UploadIcon}
              label="导入运行环境"
              onClick={
                actions.onImportPublishedVersion
                  ? () => actions.onImportPublishedVersion?.(row)
                  : undefined
              }
            />
          </>
        ) : actions.onEditRow ? (
          <IconButton
            key="edit"
            icon={Pencil}
            label={`编辑${row.name}`}
            onClick={() => actions.onEditRow?.(row)}
          />
        ) : null}
        {actions.onDeleteRow ? (
          <Tooltip title={activeTab === 'resources' ? '解除关联' : '删除'}>
            <Popconfirm
              title={`删除（${row.name}）？`}
              onConfirm={() => actions.onDeleteRow?.(row)}
            >
              <Button
                aria-label={activeTab === 'resources' ? '解除关联' : '删除'}
                className="settings-icon-button"
                danger
              >
                {activeTab === 'resources' ? <Link2Off size={14} /> : <Trash2 size={14} />}
              </Button>
            </Popconfirm>
          </Tooltip>
        ) : null}
      </Space>
    ),
  };
}

function ResourceSettingsPanel({
  activeTab,
  modalState,
  onCloseModal,
  pluginContext,
}: {
  activeTab: SettingsResourceTabId;
  modalState: SettingsModalState;
  onCloseModal: () => void;
  pluginContext?: PluginContext | undefined;
}) {
  const [filterForm] = Form.useForm<SettingsFilterValues>();
  const [createForm] = Form.useForm<SettingsCreateFormValues>();
  const [pagination, setPagination] = React.useState<TablePaginationConfig>({
    current: SETTINGS_TABLE_DATA[activeTab].pageDesc.pageNo,
    pageSize: SETTINGS_TABLE_DATA[activeTab].pageDesc.pageSize,
  });
  const [filters, setFilters] = React.useState<SettingsFilterValues>({});
  const [hostRows, setHostRows] = React.useState<SettingsResourceRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [createOptions, setCreateOptions] = React.useState<SettingsSelectOption[]>([]);
  const hostRowsLoadPromiseRef = React.useRef<Promise<SettingsHostRowsLoadResult> | null>(null);
  const tabLabel = SETTINGS_RESOURCE_TABS.find((tab) => tab.id === activeTab)?.label ?? '';
  const pluginBackendAccess = React.useMemo(
    () => getPluginBackendAccess(pluginContext ?? {}),
    [pluginContext],
  );
  const pluginWorkspaceAccess = React.useMemo(
    () => getPluginWorkspaceAccess(pluginContext ?? {}),
    [pluginContext],
  );
  const pluginCommandAccess = React.useMemo(
    () => getPluginCommandAccess(pluginContext ?? {}),
    [pluginContext],
  );
  const canExecuteCommands = pluginCommandAccess.canExecute();
  const executeCommand = canExecuteCommands ? pluginCommandAccess.execute : undefined;
  const workspaceId = pluginWorkspaceAccess.getWorkspaceId() ?? '__default__';
  const hostApplicationId = pickString(pluginBackendAccess.applicationId);
  const hostTopUnit = pickString(pluginBackendAccess.topUnit);
  const listCommandId = SETTINGS_HOST_TAB_COMMANDS[activeTab];
  const isHostManagedTab = Boolean(executeCommand && hostApplicationId && listCommandId);
  const data = SETTINGS_TABLE_DATA[activeTab];
  const sourceRows = isHostManagedTab ? hostRows : data.rows;
  const filteredRows = React.useMemo(
    () => getFilteredRows(activeTab, sourceRows, filters),
    [activeTab, filters, sourceRows],
  );

  React.useEffect(() => {
    filterForm.resetFields();
    setFilters({});
    setPagination({
      current: data.pageDesc.pageNo,
      pageSize: data.pageDesc.pageSize,
      total: filteredRows.length,
    });
  }, [activeTab, data.pageDesc.pageNo, data.pageDesc.pageSize, filterForm, filteredRows.length]);

  const reloadHostRows = React.useCallback(async () => {
    if (!executeCommand || !hostApplicationId || !listCommandId) {
      hostRowsLoadPromiseRef.current = null;
      setHostRows([]);
      return;
    }
    const requestKey = buildSettingsHostRowsRequestKey({
      workspaceId,
      activeTab,
      listCommandId,
      applicationId: hostApplicationId,
      topUnit: hostTopUnit,
    });
    let request = hostRowsLoadPromiseRef.current;
    let requestOwner = false;

    if (!request) {
      const inflightRequest = settingsHostRowsInflightByKey.get(requestKey);
      if (inflightRequest) {
        request = inflightRequest;
        hostRowsLoadPromiseRef.current = inflightRequest;
      } else {
        requestOwner = true;
        request = (async (): Promise<SettingsHostRowsLoadResult> => {
          try {
            const payload = await executeCommand(listCommandId, {
              applicationId: hostApplicationId,
              ...(hostTopUnit ? { topUnit: hostTopUnit } : {}),
              pageSize: -1,
            });
            return {
              rows: normalizeHostSettingsRows(activeTab, payload),
            };
          } catch (error) {
            return {
              rows: [],
              errorMessage: error instanceof Error ? error.message : `${tabLabel}加载失败`,
            };
          }
        })();
        hostRowsLoadPromiseRef.current = request;
        settingsHostRowsInflightByKey.set(requestKey, request);
      }
    }

    setLoading(true);
    try {
      const result = await request;
      if (result.errorMessage) {
        if (requestOwner) {
          notifyError(pluginContext, result.errorMessage);
        }
        setHostRows([]);
        return;
      }
      setHostRows(result.rows);
    } finally {
      if (hostRowsLoadPromiseRef.current === request) {
        hostRowsLoadPromiseRef.current = null;
      }
      if (settingsHostRowsInflightByKey.get(requestKey) === request) {
        settingsHostRowsInflightByKey.delete(requestKey);
      }
      setLoading(false);
    }
  }, [
    activeTab,
    executeCommand,
    hostApplicationId,
    hostTopUnit,
    listCommandId,
    pluginContext,
    tabLabel,
    workspaceId,
  ]);

  React.useEffect(() => {
    if (!isHostManagedTab) {
      setHostRows([]);
      return;
    }
    void reloadHostRows();
  }, [isHostManagedTab, reloadHostRows]);

  React.useEffect(() => {
    if (!modalState.open) {
      createForm.resetFields();
      setCreateOptions([]);
      return;
    }
    if (activeTab === 'versions') {
      createForm.setFieldsValue({ versionType: 'D' });
      return;
    }
    if (activeTab !== 'resources' && activeTab !== 'dictionary' && activeTab !== 'rules') {
      return;
    }
    if (!executeCommand || !hostApplicationId) {
      return;
    }
    const loadOptions = async () => {
      try {
        const commandId =
          activeTab === 'resources'
            ? LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.listResourceOptions
            : activeTab === 'dictionary'
              ? LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.listDictionaryOptions
              : LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.listRuleOptions;
        const payload = await executeCommand(commandId, {
          applicationId: hostApplicationId,
          ...(hostTopUnit ? { topUnit: hostTopUnit } : {}),
          pageSize: -1,
        });
        setCreateOptions(buildSettingsSelectOptions(activeTab, payload, sourceRows));
      } catch (error) {
        notifyError(
          pluginContext,
          error instanceof Error ? error.message : `${TAB_CREATE_LABELS[activeTab]}失败`,
        );
        setCreateOptions([]);
      }
    };
    void loadOptions();
  }, [
    activeTab,
    createForm,
    executeCommand,
    hostApplicationId,
    hostTopUnit,
    modalState.open,
    pluginContext,
    sourceRows,
  ]);

  const columns = React.useMemo<TableColumnsType<SettingsResourceRow>>(
    () => [
      ...getTabColumns(activeTab),
      buildOperationColumn(activeTab, {
        onDeleteRow:
          activeTab === 'i18n'
            ? undefined
            : (row) => {
                void (async () => {
                  if (!executeCommand || !hostApplicationId) {
                    return;
                  }
                  try {
                    if (activeTab === 'roles' && row.roleCode) {
                      await executeCommand(LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.deleteRole, {
                        roleCode: row.roleCode,
                      });
                      notifySuccess(pluginContext, '删除成功');
                    } else if (
                      (activeTab === 'resources' ||
                        activeTab === 'dictionary' ||
                        activeTab === 'rules') &&
                      row.hostResourceId
                    ) {
                      await executeCommand(LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.removeDispense, {
                        applicationId: hostApplicationId,
                        resourceId: row.hostResourceId,
                      });
                      notifySuccess(
                        pluginContext,
                        activeTab === 'resources' ? '解除成功' : '删除成功',
                      );
                    } else if (activeTab === 'versions' && row.versionId) {
                      await executeCommand(LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.deleteVersion, {
                        versionId: row.versionId,
                      });
                      notifySuccess(pluginContext, '删除成功');
                    } else {
                      return;
                    }
                    await reloadHostRows();
                  } catch (error) {
                    notifyError(pluginContext, error instanceof Error ? error.message : '操作失败');
                  }
                })();
              },
        onDownloadVersion:
          activeTab === 'versions'
            ? (row) => {
                void (async () => {
                  if (!executeCommand || !row.versionId) {
                    return;
                  }
                  try {
                    const result = await executeCommand(
                      LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.downloadVersion,
                      { versionId: row.versionId },
                    );
                    const url = isRecord(result) ? pickString(result.url) : pickString(result);
                    if (url) {
                      window.open(url, '_blank', 'noopener,noreferrer');
                    }
                  } catch (error) {
                    notifyError(pluginContext, error instanceof Error ? error.message : '下载失败');
                  }
                })();
              }
            : undefined,
        onImportDraftVersion:
          activeTab === 'versions'
            ? (row) => {
                void (async () => {
                  if (!executeCommand || !hostApplicationId || !row.versionId) {
                    return;
                  }
                  try {
                    await executeCommand(LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.importDraftVersion, {
                      applicationId: hostApplicationId,
                      versionId: row.versionId,
                    });
                    notifySuccess(pluginContext, '导入开发成功');
                    await reloadHostRows();
                  } catch (error) {
                    notifyError(pluginContext, error instanceof Error ? error.message : '导入失败');
                  }
                })();
              }
            : undefined,
        onImportPublishedVersion:
          activeTab === 'versions'
            ? (row) => {
                void (async () => {
                  if (!executeCommand || !hostApplicationId || !row.versionId) {
                    return;
                  }
                  try {
                    await executeCommand(
                      LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.importPublishedVersion,
                      {
                        applicationId: hostApplicationId,
                        versionId: row.versionId,
                      },
                    );
                    notifySuccess(pluginContext, '导入发布成功');
                    await reloadHostRows();
                  } catch (error) {
                    notifyError(pluginContext, error instanceof Error ? error.message : '导入失败');
                  }
                })();
              }
            : undefined,
      }),
    ],
    [activeTab, executeCommand, hostApplicationId, pluginContext, reloadHostRows],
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

  const handleCreateSubmit = React.useCallback(async () => {
    if (!executeCommand || !hostApplicationId) {
      onCloseModal();
      return;
    }
    const values = await createForm.validateFields();
    setSubmitting(true);
    try {
      if (
        (activeTab === 'resources' || activeTab === 'dictionary' || activeTab === 'rules') &&
        values.resourceId
      ) {
        await executeCommand(LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.addDispense, {
          applicationId: hostApplicationId,
          ...(hostTopUnit ? { topUnit: hostTopUnit } : {}),
          resourceId: values.resourceId,
          resourceType: activeTab === 'resources' ? '1' : activeTab === 'dictionary' ? '2' : '3',
          associationType: 'W',
        });
        notifySuccess(pluginContext, '引入成功');
      } else if (activeTab === 'roles') {
        if (!hostTopUnit) {
          throw new Error('缺少 topUnit，无法新建角色');
        }
        await executeCommand(LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.createRole, {
          topUnit: hostTopUnit,
          applicationId: hostApplicationId,
          roleCode: values.roleCode,
          roleName: values.roleName,
          roleDesc: values.roleDesc,
          isValid: 'T',
          roleType: 'S',
        });
        notifySuccess(pluginContext, '保存成功');
      } else if (activeTab === 'versions') {
        const commandId =
          values.versionType === 'P'
            ? LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.createPublishedVersion
            : values.versionType === 'G'
              ? LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.createGitVersion
              : LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.createDraftVersion;
        await executeCommand(commandId, {
          applicationId: hostApplicationId,
          versionLabel: values.versionLabel,
          noteInfo: values.noteInfo,
        });
        notifySuccess(pluginContext, '保存成功');
      } else {
        onCloseModal();
        return;
      }
      await reloadHostRows();
      onCloseModal();
    } catch (error) {
      notifyError(pluginContext, error instanceof Error ? error.message : '操作失败');
    } finally {
      setSubmitting(false);
    }
  }, [
    activeTab,
    createForm,
    executeCommand,
    hostApplicationId,
    hostTopUnit,
    onCloseModal,
    pluginContext,
    reloadHostRows,
  ]);

  const modalTitle =
    activeTab === 'versions'
      ? '新建版本'
      : activeTab === 'roles'
        ? '新增角色'
        : TAB_CREATE_LABELS[activeTab];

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
              size="large"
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
            {isHostManagedTab ? (
              <IconButton
                key="sync"
                icon={RotateCcw}
                label="Git同步"
                onClick={() => {
                  void (async () => {
                    if (!executeCommand || !hostApplicationId) {
                      return;
                    }
                    try {
                      await executeCommand(LOCODE_SETTINGS_WORKBENCH_COMMAND_IDS.syncVersions, {
                        applicationId: hostApplicationId,
                      });
                      notifySuccess(pluginContext, '同步成功');
                      await reloadHostRows();
                    } catch (error) {
                      notifyError(
                        pluginContext,
                        error instanceof Error ? error.message : '同步失败',
                      );
                    }
                  })();
                }}
              />
            ) : null}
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
        loading={loading}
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
        title={modalTitle}
        open={modalState.open}
        okText="确认"
        confirmLoading={submitting}
        onCancel={onCloseModal}
        onOk={() => {
          void handleCreateSubmit();
        }}
      >
        <Form
          form={createForm}
          layout="horizontal"
          labelCol={{ span: 5 }}
          className="settings-modal-form"
        >
          {activeTab === 'resources' || activeTab === 'dictionary' || activeTab === 'rules' ? (
            <Form.Item
              label="资源"
              name="resourceId"
              rules={[{ required: true, message: `请选择${tabLabel}` }]}
            >
              <Select
                showSearch
                placeholder={`请选择${tabLabel}`}
                optionFilterProp="label"
                options={createOptions}
              />
            </Form.Item>
          ) : null}
          {activeTab === 'roles' ? (
            <>
              <Form.Item
                label="角色编码"
                name="roleCode"
                rules={[{ required: true, message: '请输入角色编码' }]}
              >
                <Input placeholder="请输入角色编码" />
              </Form.Item>
              <Form.Item
                label="角色名称"
                name="roleName"
                rules={[{ required: true, message: '请输入角色名称' }]}
              >
                <Input placeholder="请输入角色名称" />
              </Form.Item>
              <Form.Item label="描述" name="roleDesc">
                <Input.TextArea rows={3} placeholder="请输入角色描述" />
              </Form.Item>
            </>
          ) : null}
          {activeTab === 'versions' ? (
            <>
              <Form.Item
                label="类型"
                name="versionType"
                rules={[{ required: true, message: '请选择版本类型' }]}
              >
                <Select options={SETTINGS_VERSION_TYPE_OPTIONS} />
              </Form.Item>
              <Form.Item
                label="版本标签"
                name="versionLabel"
                rules={[{ required: true, message: '请输入版本标签' }]}
              >
                <Input placeholder="请输入版本标签" />
              </Form.Item>
              <Form.Item label="说明" name="noteInfo">
                <Input.TextArea rows={3} placeholder="请输入说明" />
              </Form.Item>
            </>
          ) : null}
          {activeTab === 'i18n' ? (
            <>
              <Form.Item label="名称" required>
                <Input placeholder={`请输入${tabLabel}名称`} />
              </Form.Item>
              <Form.Item label="编码">
                <Input placeholder="请输入编码" />
              </Form.Item>
              <Form.Item label="说明">
                <Input.TextArea rows={3} placeholder="请输入说明" />
              </Form.Item>
            </>
          ) : null}
        </Form>
      </Modal>
    </section>
  );
}

export function SettingsWorkbenchView({ pluginContext }: SettingsWorkbenchViewProps) {
  const [activeResourceTab, setActiveResourceTab] =
    React.useState<SettingsResourceTabId>('resources');
  const [modalState, setModalState] = React.useState<SettingsModalState>({
    open: false,
    mode: 'create',
  });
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
              modalState={modalState}
              pluginContext={pluginContext}
              onCloseModal={() => setModalState({ open: false, mode: 'create' })}
            />
          ) : null,
      })),
    [activeResourceTab, modalState, pluginContext],
  );

  return (
    <div className="settings-workbench">
      <main className="settings-workbench__body" aria-label={`应用设置 - ${activeTabLabel}`}>
        <ResizableSplitPane defaultLeftWidth={700}>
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
                      disabled={activeResourceTab === 'i18n'}
                      onClick={() => setModalState({ open: true, mode: 'create' })}
                    />
                  </Space>
                ),
              }}
              size="small"
              onChange={(key) => {
                setActiveResourceTab(key as SettingsResourceTabId);
                setModalState({ open: false, mode: 'create' });
              }}
            />
          </section>
        </ResizableSplitPane>
      </main>
    </div>
  );
}
