```javascript
/**
 * 数据集连接操作，用于关联多个数据集
 * @param {string} *target - 目标数据集名称
 * @param {string} *leftSource - 左数据集名称
 * @param {string} *rightSource - 右数据集名称
 * @param {string} joinType - 连接类型：inner(内连接)、left(左连接)、right(右连接)、full(全连接)，默认inner
 * @param {array} *joinConditions - 连接条件，包含left和right字段对应关系
 * @param {array} selectFields - 选择字段列表
 * @returns {number} 返回连接后的记录数量
 */
function joinData({target, leftSource, rightSource, joinType, joinConditions, selectFields}) {}
```