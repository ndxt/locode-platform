import type { FormItemConfig } from '@/components/types';

const inputItem = (label = '名称'): FormItemConfig => ({
  label,
  type: 'Input',
  property: { allowClear: true, style: { width: 180 } },
});

export const developPageItems = {
  reloadPageItems: [
    { key: 'pageName', ...inputItem() } as FormItemConfig,
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
  ],
  setPageItems: [
    { key: 'appName', label: '应用名称', readonly: true },
    { key: 'moduleId', label: '模块名称', type: 'Input', validate: true },
    { key: 'pageName', label: '页面名称', type: 'Input', validate: true },
    { key: 'modelComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ] as FormItemConfig[],
};

export const developDdeItems = {
  reloadDdeItems: (reload: () => void): FormItemConfig[] => [
    { key: 'optName', ...inputItem() },
    {
      key: 'taskType',
      label: '类型',
      type: 'Select',
      property: {
        allowClear: true,
        options: [
          { value: 'G', label: 'GET请求' },
          { value: 'P', label: 'POST请求' },
          { value: 'U', label: 'PUT请求' },
          { value: 'D', label: 'DELETE请求' },
          { value: 'T', label: '定时任务' },
          { value: 'M', label: '消息触发任务' },
          { value: 'S', label: '子模块' },
        ],
        onChange: reload,
        style: { width: 180 },
      },
    },
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
  ],
  setDdeItems: [
    { key: 'appName', label: '应用名称', readonly: true },
    { key: 'moduleId', label: '模块名称', type: 'Input', validate: true },
    { key: 'optName', label: '接口名称', type: 'Input', validate: true },
    {
      key: 'taskType',
      label: '接口类型',
      type: 'Select',
      validate: true,
      property: {
        options: [
          { value: 'G', label: 'GET请求' },
          { value: 'P', label: 'POST请求' },
          { value: 'U', label: 'PUT请求' },
          { value: 'D', label: 'DELETE请求' },
          { value: 'T', label: '定时任务' },
          { value: 'M', label: '消息触发任务' },
          { value: 'S', label: '子模块' },
        ],
      },
    },
    {
      key: 'logLevel',
      label: '日志级别',
      type: 'Select',
      validate: true,
      property: {
        options: [
          { value: 1, label: 'ERROR' },
          { value: 3, label: 'INFO' },
          { value: 7, label: 'DEBUG' },
        ],
      },
    },
    {
      key: 'bufferFreshPeriodType',
      label: '缓存周期',
      type: 'Select',
      property: {
        options: [
          { value: -1, label: '不缓存' },
          { value: 1, label: '分' },
          { value: 2, label: '时' },
          { value: 3, label: '日' },
        ],
      },
    },
    { key: 'exitWhenError', label: '报错时退出', type: 'Switch' },
    { key: 'optDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ] as FormItemConfig[],
  setDdeScopeItems: [
    { key: 'moduleId', label: '模块名称', readonly: true },
    { key: 'scopeName', label: '名称', type: 'Input', validate: true },
    { key: 'filterCondition', label: '过滤条件', type: 'Textarea', property: { rows: 4 } },
    { key: 'scopeMemo', label: '权限说明', type: 'Textarea', property: { rows: 4 } },
  ] as FormItemConfig[],
};

export const developItems = {
  setModuleItems: [
    { key: 'preModuleId', label: '父级模块', type: 'Input', validate: true },
    { key: 'moduleName', label: '模块名称', type: 'Input', validate: true },
    { key: 'iconUri', label: '图标', type: 'Input' },
    { key: 'requirementDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ] as FormItemConfig[],
};

export const copyChunkItems = ({
  code,
  name,
  title,
}: {
  code: string;
  name: string;
  title: string;
}): FormItemConfig[] => [
  { key: code, label: `${title}代码`, readonly: true },
  { key: name, label: `${title}名称`, type: 'Input', validate: true },
];

export const settingInfoItems: FormItemConfig[] = [
  { key: 'logoFileId', label: 'Logo', type: 'Input' },
  { key: 'applicationId', label: '应用ID', readonly: true },
  { key: 'appName', label: '名称', type: 'Input', validate: true },
  { key: 'topUnit', label: '机构', type: 'Input', validate: true },
];

export const settingSetupItems: FormItemConfig[] = [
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
      ],
    },
  },
  { key: 'powerLimit', label: '限制登录权限', type: 'Switch' },
  { key: 'heartbeat', label: '禁用心跳', type: 'Switch' },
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
  { key: 'useCssCode', label: '样式脚本', type: 'Switch' },
  { key: 'useJsCode', label: 'JS脚本', type: 'Switch' },
  { key: 'useRouteCode', label: '路由脚本', type: 'Switch' },
];

export const settingItems = {
  reloadDatabaseItems: (reload: () => void): FormItemConfig[] => [
    { key: 'serviceName', ...inputItem() },
    {
      key: 'serviceType',
      label: '类型',
      type: 'Select',
      property: {
        allowClear: true,
        options: [
          { value: 'D', label: '数据库' },
          { value: 'H', label: 'HTTP服务' },
          { value: 'S', label: 'SOAP服务' },
        ],
        onChange: reload,
        style: { width: 180 },
      },
    },
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
  ],
  reloadDictItems: (reload: () => void): FormItemConfig[] => [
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
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
  ],
  reloadRuleItems: (reload: () => void): FormItemConfig[] => [
    { key: 'ruleName', ...inputItem() },
    {
      key: 'ruleType',
      label: '类别',
      type: 'Input',
      property: { allowClear: true, onPressEnter: reload, style: { width: 180 } },
    },
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
  ],
  reloadRoleItems: [
    { key: 'roleName', ...inputItem() },
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
  ] as FormItemConfig[],
  reloadVersionItems: (reload: () => void): FormItemConfig[] => [
    { key: 'versionLabel', ...inputItem('标签') },
    {
      key: 'creator',
      label: '创建人',
      type: 'Input',
      property: { allowClear: true, style: { width: 180 }, onPressEnter: reload },
    },
    {
      key: 'createTime',
      label: '创建日期',
      type: 'RangePicker',
      property: { format: 'YYYY-MM-DD', onChange: reload, style: { width: 230 } },
    },
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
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
  uploadVersionItems: [
    { key: 'appName', label: '名称', readonly: true },
    { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
    { key: 'zipFilePath', label: 'ZIP路径', type: 'Input', validate: true },
    { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ] as FormItemConfig[],
  importAppItems: [
    { key: 'appName', label: '名称', readonly: true },
    { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
    { key: 'zipFilePath', label: 'ZIP路径', type: 'Input', validate: true },
    { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ] as FormItemConfig[],
  removeAppItems: [
    {
      key: 'appName',
      label: '名称',
      type: 'Input',
      validate: (value, { appNameConf }) => {
        if (!value) return Promise.reject(new Error('名称不能为空'));
        if (appNameConf !== value) return Promise.reject(new Error('当前应用名称不正确'));
        return Promise.resolve(true);
      },
    },
  ] as FormItemConfig[],
};

export const toolbarItems = {
  inviteMemberItems: [
    { key: 'appName', label: '应用名称', readonly: true },
    { key: 'userCode', label: '用户', type: 'Input', validate: true },
  ] as FormItemConfig[],
  uploadFileItems: [
    { key: 'appName', label: '应用名称', readonly: true },
    { key: 'path', label: '当前路径', readonly: true },
    { key: 'fileId', label: '文件', readonly: true },
  ] as FormItemConfig[],
  setFolderItems: [
    { key: 'appName', label: '应用名称', readonly: true },
    { key: 'path', label: '当前路径', readonly: true },
    { key: 'folderName', label: '名称', type: 'Input', validate: true },
    {
      key: 'readPower',
      label: '读取权限',
      type: 'Select',
      validate: true,
      property: {
        options: [
          { value: 'A', label: '可公开静态资源' },
          { value: 'G', label: '需用户登录' },
          { value: 'T', label: '同租户' },
          { value: 'W', label: '同工作组' },
          { value: 'U', label: '同机构' },
          { value: 'O', label: '仅所有者' },
          { value: 'P', label: '仅平台组件' },
        ],
      },
    },
    {
      key: 'writePower',
      label: '写入权限',
      type: 'Select',
      validate: true,
      property: {
        options: [
          { value: 'A', label: '可公开静态资源' },
          { value: 'G', label: '需用户登录' },
          { value: 'T', label: '同租户' },
          { value: 'W', label: '同工作组' },
          { value: 'U', label: '同机构' },
          { value: 'O', label: '仅所有者' },
          { value: 'P', label: '仅平台组件' },
        ],
      },
    },
  ] as FormItemConfig[],
  setHelpItems: [
    { key: 'appName', label: '应用名称', readonly: true },
    { key: 'parentDocId', label: '父级文档' },
    { key: 'docTitle', label: '文档标题', type: 'Input', validate: true },
  ] as FormItemConfig[],
};

export const recycleItems = {
  reloadPageItems: [
    { key: 'pageName', ...inputItem() } as FormItemConfig,
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
  ],
  reloadDdeItems: [
    { key: 'optName', ...inputItem() } as FormItemConfig,
    { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
  ],
};
