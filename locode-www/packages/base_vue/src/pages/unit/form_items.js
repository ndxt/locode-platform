const updateUnitItem = [
  { key: 'depNo', label: '编码', type: 'Input', validate: true },
  { key: 'unitName', label: '名称', type: 'Input', validate: true },
  { key: 'unitShortName', label: '简称', type: 'Input', validate: true },
  { key: 'englishName', label: '英文名', type: 'Input' },
  { key: 'unitOrder', label: '排序', type: 'InputNumber', validate: true, property: { min: 1 } },
  { key: 'unitType', label: '类别', type: 'DictSelect', property: { catalogCode: 'DT' } },
  { key: 'unitTag', label: '标签', type: 'Input' },
  { key: 'unitDesc', label: '描述', type: 'Textarea', attrs: { class: 'full-width', labelCol: { span: 3 } }, property: { rows: 3 } },
  { key: 'unitStatus', label: '启用', type: 'Switch', property: { checkedValue: 'T', unCheckedValue: 'F' } }
]
export const addUnitItem = [
  { key: 'parentUnitName', label: '父机构', readonly: true },
  ...updateUnitItem,
]
export const setUnitItem = [
  { key: 'parentUnit', label: '父机构', type: 'UnitSelect', validate: true },
  ...updateUnitItem,
]
const updateUnitUserItem = [
  { key: 'userStation', label: '岗位', type: 'DictSelect', validate: true, property: { catalogCode: 'ST' } },
  { key: 'userRank', label: '职务', type: 'DictSelect', validate: true, property: { catalogCode: 'RT' } },
  { key: 'postRank', label: '职级', type: 'DictSelect', property: { catalogCode: 'PR' } },
  { key: 'relType', label: '关系', type: 'DictSelect', property: { catalogCode: 'relType' } },
  { key: 'userOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  { key: 'rankMemo', label: '描述', type: 'Textarea', attrs: { class: 'full-width', labelCol: { span: 4 } }, property: { rows: 3 } }
]
export const addUnitUserItem = [
  { key: 'unitName', label: '机构', readonly: true },
  { key: 'userCode', label: '姓名', type: 'UserSelect', validate: true },
  ...updateUnitUserItem,
]
export const setUnitUserItem = [
  { key: 'unitName', label: '机构', readonly: true },
  { key: 'userName', label: '姓名', readonly: true },
  ...updateUnitUserItem,
]

