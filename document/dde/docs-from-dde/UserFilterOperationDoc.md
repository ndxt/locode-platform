```javascript
/**
 * 用户过滤操作，用于根据用户权限过滤数据
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} userField - 用户字段名，默认为"userCode"
 * @param {string} userCode - 用户代码，默认为当前用户
 * @param {array} roleFilter - 角色过滤列表
 * @param {string} filterType - 过滤类型：include(包含)、exclude(排除)，默认include
 * @returns {number} 返回过滤后的记录数量
 */
function userFilter({source, id, userField, userCode, roleFilter, filterType}) {}
```