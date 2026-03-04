export const reloadLogItem = ({ reload }) => [
    { key: 'userCode', label: '操作用户', type: 'UserSelect', property: { onChange: reload, style: { width: '150px' } } },
    { key: 'optId', label: '操作模块', type: 'Input', property: { allowClear: true, style: { width: '150px' } } },
    { key: 'optMethod', label: '操作方法', type: 'Input', property: { allowClear: true, style: { width: '150px' } } },
    { key: 'date', label: '操作时间', type: 'RangePicker', property: { format: 'YYYY-MM-DD', onChange: reload, style: { width: '230px' } } },
    {
        key: 'logLevel', label: '日志级别', type: 'RadioGroup',
        property: {
            options: [{ label: '操作日志', value: '0' }, { label: '错误日志', value: '1' }],
            onChange: reload,
        }
    },
    { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
]