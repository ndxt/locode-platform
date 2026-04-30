const inputItem = (label = '名称') => ({
  label,
  type: 'Input',
  property: { allowClear: true, style: { width: '180px' } },
});
const buttonItem = [
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];
export const settingItems = {
  infoItem: ({ appInfo, uploadOk }) => [
    {
      key: 'logoFileId',
      label: 'Logo',
      type: 'Upload',
      property: {
        listType: 'picture-card',
        libraryId: appInfo?.applicationId,
        folderPath: 'static',
        ok: uploadOk,
      },
    },
    { key: 'applicationId', label: '应用ID', readonly: true },
    { key: 'appName', label: '名称', type: 'Input', validate: true },
    { key: 'topUnit', label: '机构', type: 'UnitSelect', validate: true },
  ],
  infoSetUpItem: ({ appInfo, loginPageOption }) => [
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
      key: 'pageCode',
      label: '应用入口',
      type: 'ModulePageSelect',
      property: { appInfo },
    },
    {
      key: 'powerLimit',
      label: '限制登录权限',
      type: 'Switch',
      attrs: { help: '需要显式配置权限的用户才能访问' },
    },
    { key: 'heartbeat', label: '禁用心跳', type: 'Switch', attrs: { help: '需要刷新页面生效' } },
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
  ],
  exportAppItem: ({ appInfo }) => [
    { key: 'appName', label: '名称', readonly: true },
    {
      key: 'moduleId',
      label: '模块名称',
      type: 'ModuleSelect',
      validate: true,
      property: { appInfo, useAll: true },
    },
  ],
  importAppItem: [{ key: 'appName', label: '名称', readonly: true }],
  removeAppItem: [
    {
      key: 'appName',
      label: '名称',
      type: 'Input',
      validate: (value, { appNameConf }) => {
        if (!value) return Promise.reject('名称不能为空');
        if (appNameConf !== value) return Promise.reject('当前应用名称不正确');
        return Promise.resolve(true);
      },
    },
  ],
  reloadDatabaseItem: ({ reload }) => [
    { key: 'serviceName', ...inputItem() },
    {
      key: 'serviceType',
      label: '类型',
      type: 'DictSelect',
      property: { catalogCode: 'serviceType', onChange: reload, style: { width: '180px' } },
    },
    ...buttonItem,
  ],
  reloadDictItem: ({ reload }) => [
    { key: 'catalogCode', ...inputItem('编码') },
    { key: 'catalogName', ...inputItem() },
    {
      key: 'catalogType',
      label: '类别',
      type: 'Select',
      property: {
        options: [
          { label: '列表', value: 'L' },
          { label: '树型', value: 'T' },
        ],
        onChange: reload,
        style: { width: '180px' },
      },
    },
    ...buttonItem,
  ],
  reloadRuleItem: ({ reload }) => [
    { key: 'ruleName', ...inputItem() },
    {
      key: 'ruleType',
      label: '类别',
      type: 'DictSelect',
      property: { catalogCode: 'RULE_TYPE', onChange: reload, style: { width: '180px' } },
    },
    ...buttonItem,
  ],
  reloadRoleItem: [{ key: 'roleName', ...inputItem() }, ...buttonItem],
  reloadVersionItem: ({ reload }) => [
    { key: 'versionLabel', ...inputItem('标签') },
    {
      key: 'creator',
      label: '创建人',
      type: 'UserSelect',
      property: { onChange: reload, style: { width: '180px' } },
    },
    {
      key: 'createTime',
      label: '创建日期',
      type: 'RangePicker',
      property: { format: 'YYYY-MM-DD', onChange: reload, style: { width: '230px' } },
    },
    ...buttonItem,
  ],
  setVersionItem: [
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
  ],
  uploadVersionItem: ({ formData: { applicationId }, uploadOk }) => [
    { key: 'appName', label: '名称', readonly: true },
    { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
    {
      key: 'zipFilePath',
      label: 'ZIP路径',
      type: 'Upload',
      property: { libraryId: applicationId, folderPath: 'static', ok: uploadOk },
    },
    { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
};
export const developItems = {
  setModuleItem: ({ appInfo, formData: { moduleId } = {} }) => [
    {
      key: 'preModuleId',
      label: '父级模块',
      type: 'ModuleSelect',
      validate: true,
      property: { appInfo, disabledOption: [moduleId] },
    },
    { key: 'moduleName', label: '模块名称', type: 'Input', validate: true },
    { key: 'iconUri', label: '图标', type: 'IconSelect' },
    {
      key: 'pageCode',
      label: '入口页面',
      type: 'ModulePageSelect',
      property: { appInfo },
    },
    {
      key: 'orderInd',
      label: '排序',
      type: 'InputNumber',
      property: { min: 0, precision: 0, style: { width: '100%' } },
    },
    { key: 'requirementDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
  copyChunkItem: ({ code, name, title }) => [
    { key: code, label: `${title}代码`, readonly: true },
    { key: name, label: `${title}名称`, type: 'Input', validate: true },
  ],
};
export const developPageItems = {
  reloadPageItem: [{ key: 'pageName', ...inputItem() }, ...buttonItem],
  setPageItem: ({ appInfo }) => [
    { key: 'appName', label: '应用名称', type: 'Input', readonly: true },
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
  reloadDdeItem: ({ reload }) => [
    { key: 'optName', ...inputItem() },
    {
      key: 'taskType',
      label: '类型',
      type: 'DictSelect',
      property: { catalogCode: 'DDE_TYPE', onChange: reload, style: { width: '180px' } },
    },
    ...buttonItem,
  ],
  setDdeItem: ({ appInfo }) => [
    { key: 'appName', label: '应用名称', type: 'Input', readonly: true },
    {
      key: 'moduleId',
      label: '模块名称',
      type: 'ModuleSelect',
      validate: true,
      property: { appInfo, useAll: true },
    },
    { key: 'optName', label: '接口名称', type: 'Input', validate: true },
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
    { key: 'optDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
  setDdeScopeItem: ({ appInfo }) => [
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
  reloadFlowItem: ({ reload }) => [
    { key: 'flowName', ...inputItem() },
    ...buttonItem,
  ],
  setFlowItem: ({ appInfo }) => [
    { key: 'appName', label: '应用名称', type: 'Input', readonly: true },
    {
      key: 'moduleId',
      label: '模块名称',
      type: 'ModuleSelect',
      validate: true,
      property: { appInfo, useAll: true },
    },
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
    { key: 'flowName', label: '流程名称', type: 'Input', validate: true },
    { key: 'flowDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ],
  setFlowVariableItem: [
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
  ],
  setFlowStageItem: [
    { key: 'stageCode', label: '代码', type: 'Input', validate: true },
    { key: 'stageName', label: '名称', type: 'Input' },
    { key: 'timeLimit', label: '时间限制', type: 'Input' },
    { key: 'expireOpt', label: '超时操作', type: 'Input' },
    {
      key: 'stageOrder',
      label: '顺序',
      type: 'InputNumber',
      property: { style: { width: '100%' }, min: 0 },
    },
    { key: 'expireCallApi', label: '超时调用API', type: 'Input' },
    { key: 'warningParam', label: '预警参数', type: 'Input' },
  ],
  setFlowRoleItem: [
    { key: 'roleCode', label: '代码', type: 'Input', validate: true },
    { key: 'roleName', label: '名称', type: 'Input' },
    { key: 'formulaCode', label: '约束范围', type: 'Input' },
    {
      key: 'roleOrder',
      label: '排序',
      type: 'InputNumber',
      property: { style: { width: '100%' }, min: 0 },
    },
  ],
  setFlowOrganizeItem: [
    { key: 'roleCode', label: '代码', type: 'Input', validate: true },
    { key: 'roleName', label: '名称', type: 'Input' },
    {
      key: 'roleOrder',
      label: '排序',
      type: 'InputNumber',
      property: { style: { width: '100%' }, min: 0 },
    },
  ],
  reloadFlowInstanceItem: ({ reload, userResult }) => [
    { key: 'flowInstId', ...inputItem('实例号') },
    { key: 'flowOptName', ...inputItem('实例名称') },
    {
      key: 'instState',
      label: '状态',
      type: 'DictSelect',
      property: { catalogCode: 'FLOW_INSTANCE_STATE', onChange: reload, style: { width: '180px' } },
    },
    {
      key: 'userCode',
      label: '发起人',
      type: 'UserSelect',
      property: { onResult: userResult, onChange: reload, style: { width: '180px' } },
    },
    ...buttonItem,
  ],
  setFlowInstanceItem: [
    { key: 'flowCode', label: '流程代码', readonly: true },
    { key: 'flowName', label: '流程名称', readonly: true },
    { key: 'flowOptName', label: '实例名称', type: 'Input', validate: true },
    { key: 'flowOptTag', label: '业务号', type: 'Input', validate: true },
    { key: 'userCode', label: '发起人', type: 'UserSelect', validate: true },
    { key: 'unitCode', label: '机构', type: 'UnitSelect', validate: true },
  ],
};
export const recycleItems = {
  reloadPageItem: [{ key: 'pageName', ...inputItem() }, ...buttonItem],
  reloadDdeItem: [{ key: 'optName', ...inputItem() }, ...buttonItem],
  reloadFlowItem: [{ key: 'flowName', ...inputItem() }, ...buttonItem],
};
export const toolbarItems = {
  inviteMemberItem: ({ disabledOption }) => [
    { key: 'appName', label: '应用名称', readonly: true },
    {
      key: 'userCode',
      label: '用户',
      type: 'UserSelect',
      validate: true,
      property: { disabledOption },
    },
  ],
  uploadFileItem: ({ formData: { libraryId, parentFolder }, uploadOk }) => [
    { key: 'appName', label: '应用名称', readonly: true },
    { key: 'path', label: '当前路径', readonly: true },
    {
      key: 'fileId',
      label: ' ',
      type: 'Upload',
      attrs: { colon: false },
      property: { libraryId, folderPath: parentFolder, ok: uploadOk },
    },
  ],
  setFolderItem: [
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
  ],
  setHelpItem: ({ options }) => [
    { key: 'appName', label: '应用名称', readonly: true },
    {
      key: 'parentDocId',
      label: '父级文档',
      type: 'TreeSelect',
      property: {
        options,
        fieldNames: { value: 'docId', label: 'docTitle' },
        treeNodeFilterProp: 'docTitle',
      },
    },
    { key: 'docTitle', label: '文档标题', type: 'Input', validate: true },
  ],
};
