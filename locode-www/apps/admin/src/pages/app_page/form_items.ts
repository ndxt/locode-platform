import type { FormItemConfig } from '@/components/types';
import type {
  AppPageRow,
  CopyChunkItemParams,
  ModuleItemParams,
  SelectOption,
  UploadFileItemParams,
  UploadItemParams,
  UploadOk,
} from './types';

const inputItem = (label = '名称'): FormItemConfig => ({
  label,
  type: 'Input',
  property: { allowClear: true, style: { width: 180 } },
});

const buttonItem: FormItemConfig = {
  key: 'button',
  type: 'Button',
  property: { className: 'blue', htmlType: 'submit' },
};

export const developPageItems = {
  reloadPageItems: [{ key: 'pageName', ...inputItem() } as FormItemConfig, buttonItem],
  setPageItems: (appInfo: AppPageRow): FormItemConfig[] => [
    { key: 'appName', label: '应用名称', readonly: true },
    {
      key: 'moduleId',
      label: '模块名称',
      type: 'ModuleSelect',
      validate: true,
      property: { appInfo, useAll: true },
    },
    { key: 'pageName', label: '页面名称', type: 'Input', validate: true },
    { key: 'modelComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
};

export const developDdeItems = {
  reloadDdeItems: (reload: (nextData?: Record<string, unknown>) => void): FormItemConfig[] => [
    { key: 'optName', ...inputItem() },
    {
      key: 'taskType',
      label: '类型',
      type: 'DictSelect',
      property: {
        catalogCode: 'DDE_TYPE',
        onChange: reload,
        style: { width: 180 },
      },
    },
    buttonItem,
  ],
  setDdeItems: (appInfo: AppPageRow, moduleReadonly = false): FormItemConfig[] => [
    {
      key: 'appName', label: '应用名称', readonly: true,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
    },
    {
      key: 'moduleId',
      label: '模块名称',
      type: 'ModuleSelect',
      validate: true,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
      property: { appInfo, useAll: true, readonly: moduleReadonly },
    },
    {
      key: 'optName', label: '接口名称', type: 'Input', validate: true,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
    },
    {
      key: 'taskType',
      label: '接口类型',
      type: 'DictSelect',
      validate: true,
      property: { catalogCode: 'DDE_TYPE' },
    },
    {
      key: 'logLevel',
      label: '日志级别',
      type: 'DictSelect',
      validate: true,
      property: { catalogCode: 'DDE_LOG_LEVEL' },
    },
    {
      key: 'bufferFreshPeriodType',
      label: '缓存周期',
      type: 'DictSelect',
      property: { catalogCode: 'DDE_BUFFER_PERIOD' },
    },
    { key: 'exitWhenError', label: '报错时退出', type: 'Switch' },
    { key: 'asyncRun', label: '异步运行', type: 'Switch' },
    {
      key: 'optDesc', label: '描述', type: 'Textarea',
      attrs: { className: 'full-width', labelCol: { span: 4 } },
      property: { rows: 3 },
    },
  ],
  setDdeScopeItems: (appInfo: AppPageRow): FormItemConfig[] => [
    {
      key: 'moduleId',
      label: '模块名称',
      type: 'ModuleSelect',
      property: { appInfo, useAll: true, disabled: true },
    },
    { key: 'scopeName', label: '名称', type: 'Input', validate: true },
    { key: 'filterCondition', label: '过滤条件', type: 'Textarea', property: { rows: 4 } },
    { key: 'scopeMemo', label: '权限说明', type: 'Textarea', property: { rows: 4 } },
  ],
};

export const developFlowItems = {
  reloadFlowItems: [{ key: 'flowName', ...inputItem() } as FormItemConfig, buttonItem],
  setFlowItems: (appInfo: AppPageRow, moduleReadonly = false): FormItemConfig[] => [
    { key: 'appName', label: '应用名称', readonly: true },
    {
      key: 'moduleId',
      label: '模块名称',
      type: 'ModuleSelect',
      validate: true,
      property: { appInfo, useAll: true, readonly: moduleReadonly },
    },
    { key: 'flowName', label: '流程名称', type: 'Input', validate: true },
    {
      key: 'flowClass',
      label: '类型',
      type: 'RadioGroup',
      validate: true,
      property: {
        options: [
          { value: 'R', label: '规则流程' },
          { value: 'F', label: '自由流程' },
        ],
      },
    },
    { key: 'flowDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
  setFlowVariableItems: [
    { key: 'varName', label: '名称', type: 'Input', validate: true },
    {
      key: 'varType',
      label: '类型',
      type: 'RadioGroup',
      validate: true,
      property: {
        options: [
          { label: '单值', value: 'S' },
          { label: '集合', value: 'E' },
        ],
      },
    },
    { key: 'varDesc', label: '说明', type: 'Input', validate: true },
    { key: 'defaultValue', label: '默认值', type: 'Input' },
  ] as FormItemConfig[],
  setFlowStageItems: [
    { key: 'stageCode', label: '代码', type: 'Input', validate: true },
    { key: 'stageName', label: '名称', type: 'Input' },
    {
      key: 'stageOrder',
      label: '顺序',
      type: 'InputNumber',
      property: { style: { width: '100%' }, min: 0 },
    },
    { key: 'timeLimit', label: '期限设置', type: 'Input', property: { placeholder: '如 3D4H30M' } },
    {
      key: 'expireOpt',
      label: '逾期处理',
      type: 'Select',
      property: {
        options: [
          { label: '不处理', value: 'O' },
          { label: '仅通知', value: 'N' },
          { label: '强制提交', value: 'C' },
          { label: '终止流程', value: 'E' },
          { label: '调用API', value: 'A' },
        ],
      },
    },
    { key: 'warningParam', label: '提前预警时间', type: 'Input' },
    { key: 'expireCallApi', label: '接口 API', type: 'Input' },
  ] as FormItemConfig[],
  setFlowRoleItems: [
    { key: 'roleCode', label: '代码', type: 'Input', validate: true },
    { key: 'roleName', label: '名称', type: 'Input' },
    { key: 'formulaCode', label: '约束范围', type: 'Input' },
    {
      key: 'roleOrder',
      label: '排序',
      type: 'InputNumber',
      property: { style: { width: '100%' }, min: 0 },
    },
  ] as FormItemConfig[],
  setFlowOrganizeItems: [
    { key: 'roleCode', label: '代码', type: 'Input', validate: true },
    { key: 'roleName', label: '名称', type: 'Input' },
    {
      key: 'roleOrder',
      label: '排序',
      type: 'InputNumber',
      property: { style: { width: '100%' }, min: 0 },
    },
  ] as FormItemConfig[],
  reloadFlowInstanceItems: ({
    reload,
    userResult,
  }: {
    reload: (nextData?: Record<string, unknown>) => void;
    userResult: (rows: AppPageRow[]) => void;
  }): FormItemConfig[] => [
      { key: 'flowInstId', ...inputItem('实例号') },
      { key: 'flowOptName', ...inputItem('实例名称') },
      {
        key: 'instState',
        label: '状态',
        type: 'DictSelect',
        property: {
          catalogCode: 'FLOW_INSTANCE_STATE',
          onChange: reload,
          style: { width: 180 },
        },
      },
      {
        key: 'userCode',
        label: '发起人',
        type: 'UserSelect',
        property: { onResult: userResult, onChange: reload, style: { width: 180 } },
      },
      buttonItem,
    ],
  setFlowInstanceItems: [
    { key: 'flowCode', label: '流程代码', readonly: true },
    { key: 'flowName', label: '流程名称', readonly: true },
    { key: 'flowOptName', label: '实例名称', type: 'Input', validate: true },
    { key: 'flowOptTag', label: '业务号', type: 'Input', validate: true },
    { key: 'userCode', label: '发起人', type: 'UserSelect', validate: true },
    { key: 'unitCode', label: '机构', type: 'UnitSelect', validate: true },
  ] as FormItemConfig[],
};

export const developItems = {
  setModuleItems: ({ appInfo, moduleId }: ModuleItemParams): FormItemConfig[] => [
    {
      key: 'preModuleId',
      label: '父级模块',
      type: 'ModuleSelect',
      validate: true,
      property: { appInfo, disabledOption: moduleId ? [moduleId] : [] },
    },
    { key: 'moduleName', label: '模块名称', type: 'Input', validate: true },
    { key: 'orderInd', label: '顺序', type: 'InputNumber' },
    { key: 'iconUri', label: '图标', type: 'IconSelect' },
    { key: 'requirementDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
};

export const copyChunkItems = ({ code, name, title }: CopyChunkItemParams): FormItemConfig[] => [
  { key: code, label: `${title}代码`, readonly: true },
  { key: name, label: `${title}名称`, type: 'Input', validate: true },
];

export const settingInfoItems = (
  uploadOk: UploadOk,
  applicationId = '',
  loginPageOption: SelectOption[] = [],
): FormItemConfig[] => [
    {
      key: 'logoFileId',
      label: 'Logo',
      type: 'Upload',
      property: {
        listType: 'picture-card',
        libraryId: applicationId,
        folderPath: 'static',
        ok: uploadOk,
      },
    },
    { key: 'applicationId', label: '应用ID', readonly: true },
    { key: 'appName', label: '名称', type: 'Input', validate: true },
    { key: 'applicationDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
    {
      key: 'logLevel',
      label: '日志级别',
      type: 'RadioGroup',
      property: {
        options: [
          { value: '0', label: '默认' },
          { value: '1', label: 'ERROR' },
          { value: '3', label: 'INFO' },
          { value: '7', label: 'DEBUG' },
        ],
      },
    },
    {
      key: 'loginPage',
      label: '登录页',
      type: 'Select',
      property: {
        options: [
          { value: '', label: '无需登录' },
          { value: 'default', label: '通用登录页' },
          ...loginPageOption,
        ],
      },
    },
    {
      key: 'powerLimit',
      label: '限制登录权限',
      type: 'Switch',
      attrs: { className: 'ant-form-item-switch', help: '需要显式配置权限的用户才能访问' },
    },
    {
      key: 'heartbeat',
      label: '禁用心跳',
      type: 'Switch',
      attrs: { className: 'ant-form-item-switch', help: '需要刷新页面生效' },
    },
    {
      key: 'i18n',
      label: '国际化',
      type: 'Select',
      property: {
        options: [
          { value: 'zh_CN', label: '简体中文' },
          { value: 'zh_TW', label: '繁體中文' },
          { value: 'en_US', label: 'English' },
        ],
      },
    },
    { key: 'useCss', label: '样式脚本', type: 'Switch' },
    { key: 'useJs', label: 'JS脚本', type: 'Switch' },
    { key: 'useRoute', label: '路由脚本', type: 'Switch' },
  ];
export const settingItems = {
  reloadDatabaseItems: (reload: (nextData?: Record<string, unknown>) => void): FormItemConfig[] => [
    { key: 'serviceName', ...inputItem() },
    {
      key: 'serviceType',
      label: '类型',
      type: 'DictSelect',
      property: {
        catalogCode: 'serviceType',
        onChange: reload,
        style: { width: 180 },
      },
    },
    buttonItem,
  ],
  reloadDictItems: (reload: (nextData?: Record<string, unknown>) => void): FormItemConfig[] => [
    { key: 'catalogCode', ...inputItem('编码') },
    { key: 'catalogName', ...inputItem() },
    {
      key: 'catalogType',
      label: '类别',
      type: 'Select',
      property: {
        allowClear: true,
        options: [
          { label: '列表', value: 'L' },
          { label: '树型', value: 'T' },
        ],
        onChange: reload,
        style: { width: 180 },
      },
    },
    buttonItem,
  ],
  reloadRuleItems: (reload: (nextData?: Record<string, unknown>) => void): FormItemConfig[] => [
    { key: 'ruleName', ...inputItem() },
    {
      key: 'ruleType',
      label: '类别',
      type: 'DictSelect',
      property: { catalogCode: 'RULE_TYPE', onChange: reload, style: { width: 180 } },
    },
    buttonItem,
  ],
  reloadRoleItems: [{ key: 'roleName', ...inputItem() }, buttonItem] as FormItemConfig[],
  reloadVersionItems: (reload: (nextData?: Record<string, unknown>) => void): FormItemConfig[] => [
    { key: 'versionLabel', ...inputItem('标签') },
    {
      key: 'creator',
      label: '创建人',
      type: 'UserSelect',
      property: { onChange: reload, style: { width: 180 } },
    },
    {
      key: 'createTime',
      label: '创建日期',
      type: 'RangePicker',
      property: { format: 'YYYY-MM-DD', onChange: reload, style: { width: 230 } },
    },
    buttonItem,
  ],
  setVersionItems: [
    { key: 'appName', label: '名称', readonly: true },
    {
      key: 'versionType',
      label: '类型',
      type: 'Select',
      validate: true,
      property: {
        options: [
          { value: 'D', label: '从草稿创建' },
          { value: 'P', label: '从运行环境创建' },
          { value: 'G', label: '从Git拉取' },
        ],
      },
    },
    { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
    { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ] as FormItemConfig[],
  uploadVersionItems: ({ applicationId, uploadOk }: UploadItemParams): FormItemConfig[] => [
    { key: 'appName', label: '名称', readonly: true },
    { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
    {
      key: 'zipFilePath',
      label: 'ZIP路径',
      type: 'Upload',
      property: { libraryId: String(applicationId ?? ''), folderPath: 'static', ok: uploadOk },
    },
    { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
  importAppItems: ({ applicationId, uploadOk }: UploadItemParams): FormItemConfig[] => [
    { key: 'appName', label: '名称', readonly: true },
    { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
    {
      key: 'zipFilePath',
      label: 'ZIP路径',
      type: 'Upload',
      property: { libraryId: String(applicationId ?? ''), folderPath: 'static', ok: uploadOk },
    },
    { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
  removeAppItems: [
    {
      key: 'appName',
      label: '名称',
      type: 'Input',
      validate: (value, { appNameConf }) => {
        if (appNameConf !== value) return Promise.reject(new Error('当前应用名称不正确'));
        return Promise.resolve(true);
      },
    },
  ] as FormItemConfig[],
};

export const toolbarItems = {
  inviteMemberItems: (disabledOption: unknown[] = []): FormItemConfig[] => [
    { key: 'appName', label: '应用名称', readonly: true },
    {
      key: 'userCode',
      label: '用户',
      type: 'UserSelect',
      validate: true,
      property: { disabledOption },
    },
  ],
  uploadFileItems: ({
    libraryId,
    parentFolder,
    uploadOk,
  }: UploadFileItemParams): FormItemConfig[] => [
      { key: 'appName', label: '应用名称', readonly: true },
      { key: 'path', label: '当前路径', readonly: true },
      {
        key: 'fileId',
        label: ' ',
        type: 'Upload',
        attrs: { colon: false },
        property: { libraryId: String(libraryId ?? ''), folderPath: parentFolder, ok: uploadOk },
      },
    ],
  setFolderItems: [
    { key: 'appName', label: '应用名称', readonly: true },
    { key: 'path', label: '当前路径', readonly: true },
    { key: 'folderName', label: '名称', type: 'Input', validate: true },
    {
      key: 'readPower',
      label: '读取权限',
      type: 'DictSelect',
      validate: true,
      property: { catalogCode: 'FOLDER_POWER' },
    },
    {
      key: 'writePower',
      label: '写入权限',
      type: 'DictSelect',
      validate: true,
      property: { catalogCode: 'FOLDER_POWER' },
    },
  ] as FormItemConfig[],
  setHelpItems: (options: AppPageRow[] = []): FormItemConfig[] => [
    { key: 'appName', label: '应用名称', readonly: true },
    {
      key: 'parentDocId',
      label: '父级文档',
      type: 'TreeSelect',
      property: {
        options,
        fieldNames: { value: 'docId', label: 'docTitle' },
        treeNodeFilterProp: 'docTitle',
        allowClear: true,
        showSearch: true,
        treeDefaultExpandAll: true,
      },
    },
    { key: 'docTitle', label: '文档标题', type: 'Input', validate: true },
  ],
};

export const recycleItems = {
  reloadPageItems: [{ key: 'pageName', ...inputItem() } as FormItemConfig, buttonItem],
  reloadDdeItems: [{ key: 'optName', ...inputItem() } as FormItemConfig, buttonItem],
  reloadFlowItems: [{ key: 'flowName', ...inputItem() } as FormItemConfig, buttonItem],
};


