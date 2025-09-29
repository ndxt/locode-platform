```javascript
/**
 * 数据集交集操作，计算多个数据集的交集
 * @param {string} *target - 目标数据集名称
 * @param {array} *sources - 源数据集名称列表
 * @param {array} compareFields - 比较字段列表，用于判断记录是否相同
 * @param {string} intersectType - 交集类型：inner(内交集)、outer(外交集)，默认inner
 * @returns {number} 返回交集中的记录数量
 */
function intersectDataSet({target, sources, compareFields, intersectType}) {}
```