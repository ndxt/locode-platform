```javascript
/**
 * 机构过滤操作，用于根据机构权限过滤数据
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} unitField - 机构字段名，默认为"unitCode"
 * @param {string} userCode - 用户代码，默认为当前用户
 * @param {boolean} includeSubUnits - 是否包含下级机构，默认true
 * @param {array} excludeUnits - 排除的机构代码列表
 * @returns {number} 返回过滤后的记录数量
 */
function unitFilter({source, id, unitField, userCode, includeSubUnits, excludeUnits}) {}
```