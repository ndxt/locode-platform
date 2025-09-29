```javascript
/**
 * 对象比较操作，用于比较两个数据集或对象的差异
 * @param {string} *leftSource - 左数据集名称
 * @param {string} *rightSource - 右数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {array} compareFields - 比较字段列表
 * @param {string} compareType - 比较类型：equal(相等比较)、diff(差异比较)、deep(深度比较)，默认equal
 * @param {boolean} ignoreCase - 是否忽略大小写，默认false
 * @returns {object} 返回比较结果，包含相同、不同和新增的记录
 */
function objectCompare({leftSource, rightSource, id, compareFields, compareType, ignoreCase}) {}
```