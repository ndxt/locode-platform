export const settingItems = {
    infoItem: ({ uploadOk }) => [
        { key: 'logoFileId', label: 'Logo', type: 'Upload', property: { listType: 'picture-card', applicationId: 'locode', path: 'static', ok: uploadOk } },
        { key: 'applicationId', label: '应用ID', readonly: true },
        { key: 'appName', label: '名称', type: 'Input', validate: true },
        { key: 'topUnit', label: '机构', type: 'UnitSelect', validate: true },
    ],
    infoSetUpItem: ({ loginPageOption }) => [
        {
            key: 'logLevel', label: '日志级别', type: 'RadioGroup',
            property: { options: [{ value: '0', label: '默认' }, { value: '1', label: 'ERROR' }, { value: '3', label: 'INFO' }, { value: '7', label: 'DEBUG' }] },
        },
        {
            key: 'loginPage', label: '登录页', type: 'Select',
            property: { options: [{ value: '', label: '无需登录' }, { value: 'default', label: '通用登录页' }, ...loginPageOption] },
        },
        { key: 'powerLimit', label: '限制登录权限', type: 'Switch', attrs: { help: '需要显式配置权限的用户才能访问' } },
        { key: 'heartbeat', label: '禁用心跳', type: 'Switch', attrs: { help: '需要刷新页面生效' } },
        {
            key: 'i18n', label: '国际化', type: 'Select',
            property: { options: [{ value: 'zh_CN', label: '简体中文' }, { value: 'zh_TW', label: '繁體中文' }, { value: 'en_US', label: 'English' }] },
        },
        { key: 'useCssCode', label: '样式脚本', type: 'Switch' },
        { key: 'useJsCode', label: 'JS脚本', type: 'Switch' },
        { key: 'useRouteCode', label: '路由脚本', type: 'Switch' },
    ],
    exportAppItem: [
        { key: 'appName', label: '名称', readonly: true },
        { key: 'moduleId', label: '业务模块', type: 'Select', validate: true },
    ],
    importAppItem: [
        { key: 'appName', label: '名称', readonly: true },
    ],
    removeAppItem: [
        {
            key: 'appName', label: '名称', type: 'Input',
            validate: (value, { appNameConf }) => {
                if (!value) return Promise.reject('名称不能为空')
                if (appNameConf !== value) return Promise.reject('当前应用名称不正确')
                return Promise.resolve(true)
            },
        },
    ],
    reloadDatabaseItem: ({ reload }) => [
        { key: 'resourceName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        { key: 'resourceType', label: '类型', type: 'DictSelect', property: { catalogCode: 'DATABASE_CATEGORY', onChange: reload, style: { width: '180px' } } },
        { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
        { key: 'operation' },
    ],
    reloadDictItem: ({ reload }) => [
        { key: 'catalogCode', label: '编码', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        { key: 'catalogName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        {
            key: 'catalogType', label: '类别', type: 'Select',
            property: {
                options: [{ label: '列表', value: 'L' }, { label: '树型', value: 'T' }],
                onChange: reload, style: { width: '180px' },
            },
        },
        { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
        { key: 'operation' },
    ],
    reloadRuleItem: ({ reload }) => [
        { key: 'ruleName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        { key: 'ruleType', label: '类别', type: 'DictSelect', property: { catalogCode: 'RULE_TYPE', onChange: reload, style: { width: '180px' } } },
        { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
        { key: 'operation' },
    ],
    reloadRoleItem: [
        { key: 'roleName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
        { key: 'operation' },
    ],
    reloadVersionItem: ({ reload }) => [
        { key: 'versionLabel', label: '标签', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        { key: 'creator', label: '创建人', type: 'UserSelect', property: { onChange: reload, style: { width: '180px' } } },
        { key: 'createTime', label: '创建日期', type: 'RangePicker', property: { format: 'YYYY-MM-DD', onChange: reload, style: { width: '230px' } } },
        { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
        { key: 'operation' },
    ],
    setVersionItem: [
        { key: 'appName', label: '名称', readonly: true },
        { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
        { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
    ],
}
const buttonItem = [
    { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
    { key: 'operation' },
]
export const developItems = {
    reloadPageItem: [
        { key: 'pageName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        ...buttonItem,
    ],
    reloadDdeItem: [
        { key: 'optName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        ...buttonItem,
    ],
    reloadFlowItem: [
        { key: 'flowName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        ...buttonItem,
    ],
}
export const recycleItems = {
    reloadPageItem: [
        { key: 'pageName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        ...buttonItem,
    ],
    reloadDdeItem: [
        { key: 'optName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        ...buttonItem,
    ],
    reloadFlowItem: [
        { key: 'flowName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
        ...buttonItem,
    ],
}