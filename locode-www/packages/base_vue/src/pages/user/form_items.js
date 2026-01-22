const updateUserItem = [
    { key: 'userName', label: '姓名', type: 'Input', validate: true },
    { key: 'unitCode', label: '主机构', type: 'UnitSelect', validate: true },
    { key: 'userType', label: '类型', type: 'DictSelect', validate: true, attrs: { catalogCode: 'UT' } },
    { key: 'userStation', label: '岗位', type: 'DictSelect', validate: true, attrs: { catalogCode: 'ST' } },
    { key: 'userRank', label: '职务', type: 'DictSelect', validate: true, attrs: { catalogCode: 'RT' } },
    { key: 'postRank', label: '职级', type: 'DictSelect', validate: true, attrs: { catalogCode: 'PR' } },
    { key: 'relType', label: '关系', type: 'DictSelect', attrs: { catalogCode: 'UserUnitRelType' } },
    { key: 'userWord', label: '工号', type: 'Input' },
    { key: 'phoneNumber', label: '手机', type: 'Input' },
    { key: 'emailId', label: '邮箱', type: 'Input' },
    { key: 'userOrder', label: '排序', type: 'InputNumber' },
    { key: 'userTag', label: '标签', type: 'Select', attrs: { mode: 'tags' } },
]
const userStatus = { key: 'userStatus', label: '启用', type: 'Switch', attrs: { checkedValue: 'T', unCheckedValue: 'F' } }

export const addUserItem = [
    { key: 'loginName', label: '登录名', type: 'Input', validate: true },
    ...updateUserItem,
    { key: 'newPassword', label: '密码', type: 'Slot' },
    userStatus,
]
export const setUserItem = [
    { key: 'userCode', label: '用户ID', readonly: true },
    { key: 'loginName', label: '登录名', readonly: true },
    ...updateUserItem,
    userStatus,
]