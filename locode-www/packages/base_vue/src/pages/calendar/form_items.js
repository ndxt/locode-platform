export const setFlagItem = ({ options }) => [
    { key: 'workDate', label: '日期', readonly: true },
    { key: 'dayType', label: '类型', type: 'Select', validate: true, property: { options } },
    { key: 'workDayDesc', label: '描述', type: 'Textarea', validate: true, property: { rows: 3 } }
]


