export const settingInfoItem = ({ uploadOk }) => [
    { key: 'logoFileId', label: 'Logo', type: 'Upload', property: { listType: 'picture-card', applicationId: 'locode', path: 'static', ok: uploadOk } },
    { key: 'applicationId', label: '应用ID', readonly: true },
    { key: 'appName', label: '名称', type: 'Input', validate: true },
    { key: 'topUnit', label: '机构', type: 'UnitSelect', validate: true },
]
export const settingInfoSetUpItem = ({ loginPageOption }) => [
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
]
