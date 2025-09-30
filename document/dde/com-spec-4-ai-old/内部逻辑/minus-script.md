```javascript
/**
 * 数据集差集操作，计算数据集的差集（从第一个数据集中减去其他数据集的数据）
 * @param {string} *target - 目标数据集名称
 * @param {string} *leftSource - 左数据集名称（被减数）
 * @param {array} *rightSources - 右数据集名称列表（减数）
 * @param {array} compareFields - 比较字段列表，用于判断记录是否相同
 * @returns {number} 返回差集中的记录数量
 */
function minusDataSet({target, leftSource, rightSources, compareFields}) {}
```