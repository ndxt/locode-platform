export const reloadUserItem = ({ reloadLeft, banCheckbox }) => [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: '130px' } },
  },
  {
    key: 'phoneNumber',
    label: '手机',
    type: 'Input',
    property: { allowClear: true, style: { width: '130px' } },
  },
  {
    key: 'unitCode',
    label: '部门',
    type: 'UnitSelect',
    property: { onChange: reloadLeft, style: { width: '130px' } },
  },
  {
    key: 'userStation',
    label: '岗位',
    type: 'DictSelect',
    property: { catalogCode: 'ST', onChange: reloadLeft, style: { width: '130px' } },
  },
  {
    key: 'userRank',
    label: '职务',
    type: 'DictSelect',
    property: { catalogCode: 'RT', onChange: reloadLeft, style: { width: '130px' } },
  },
  {
    key: 'userTag',
    label: '标签',
    type: 'Input',
    property: { allowClear: true, style: { width: '130px' } },
  },
  {
    key: 'subUnit',
    type: 'Checkbox',
    property: { disabled: banCheckbox, text: '包含下级部门', onChange: reloadLeft },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];
const updateUserItem = [
  { key: 'jobNumber', label: '工号', type: 'Input' },
  { key: 'phoneNumber', label: '手机', type: 'Input' },
  { key: 'emailId', label: '邮箱', type: 'Input' },
  { key: 'userOrder', label: '排序', type: 'InputNumber' },
  { key: 'userTag', label: '标签', type: 'Input' },
];
const dictItem = [
  {
    key: 'userStation',
    label: '岗位',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'ST' },
  },
  {
    key: 'userRank',
    label: '职务',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'RT' },
  },
  {
    key: 'postRank',
    label: '职级',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'PR' },
  },
  {
    key: 'relType',
    label: '关系',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'relType' },
  },
];
export const addUserItem = [
  { key: 'loginName', label: '登录名', type: 'Input', validate: true },
  { key: 'userName', label: '姓名', type: 'Input', validate: true },
  { key: 'unitCode', label: '主机构', type: 'UnitSelect', validate: true },
  ...dictItem,
  ...updateUserItem,
  { key: 'newPassword', label: '密码', type: 'Input' },
  {
    key: 'userStatus',
    label: '启用',
    type: 'Switch',
    property: { checkedValue: 'T', unCheckedValue: 'F' },
  },
];
export const getUserSetItem = (userWord) => [
  { key: 'userCode', label: '用户ID', readonly: true },
  { key: 'loginName', label: '登录名', readonly: true },
  { key: 'userName', label: '姓名', type: 'Input', validate: true },
  ...updateUserItem,
  {
    key: 'userStatus',
    label: '启用',
    type: 'Switch',
    property: { checkedValue: 'T', unCheckedValue: 'F' },
  },
  ...(userWord ? [{ key: 'userWord', label: 'LDAP标识', readonly: true }] : []),
];
export const setPasswordItem = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'loginName', label: '登录名', readonly: true },
  { key: 'newPassword', label: '新密码', type: 'Input', validate: true },
];
export const checkUserItem = ({ clearValidate }) => [
  { key: 'userName', label: '姓名', readonly: true },
  {
    key: 'isAccept',
    label: '回复',
    type: 'RadioGroup',
    validate: true,
    property: {
      options: [
        { label: '同意', value: true },
        { label: '拒绝', value: false },
      ],
      onChange: clearValidate,
    },
  },
];
export const acceptUserItem = ({ clearValidate }) => [
  ...checkUserItem({ clearValidate }),
  {
    key: 'userStation',
    label: '岗位',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'ST' },
  },
  {
    key: 'userRank',
    label: '职务',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'RT' },
  },
];
export const rejectUserItem = ({ clearValidate }) => [
  ...checkUserItem({ clearValidate }),
  { key: 'approveRemark', label: '理由', type: 'Textarea', validate: true, property: { rows: 3 } },
];
export const setUserRoleItem = ({ disabledDate }) => [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'roleCode', label: '角色名称', type: 'RoleSelect', validate: true },
  {
    key: 'date',
    label: '生效日期',
    type: 'RangePicker',
    validate: true,
    property: { format: 'YYYY-MM-DD', disabledDate },
  },
  { key: 'changeDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
const updateUserUnitItem = [
  ...dictItem,
  { key: 'userOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  {
    key: 'rankMemo',
    label: '描述',
    type: 'Textarea',
    attrs: { class: 'full-width', labelCol: { span: 4 } },
    property: { rows: 3 },
  },
];
export const addUserUnitItem = ({ disabledOption }) => [
  { key: 'userName', label: '姓名', readonly: true },
  {
    key: 'unitCode',
    label: '机构',
    type: 'UnitSelect',
    validate: true,
    property: { disabledOption },
  },
  ...updateUserUnitItem,
];
export const setUserUnitItem = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'unitName', label: '机构', readonly: true },
  ...updateUserUnitItem,
];
