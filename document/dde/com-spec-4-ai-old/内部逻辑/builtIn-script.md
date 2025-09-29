```javascript
/**
 * 内置操作工具类，提供数据处理流程中常用的基础操作功能
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {array} config - 操作配置，包含columnName和expression的映射配置
 * @param {string} operationType - 操作类型：map(数据映射)、append(数据追加)、filter(数据过滤)、sort(数据排序)、group(数据分组)等
 * @param {string} condition - 过滤条件表达式（当operationType为filter时）
 * @param {array} orderBy - 排序配置（当operationType为sort时）
 * @returns {number} 返回处理的数据记录数量
 */
function builtInOperation({source, id, config, operationType, condition, orderBy}) {}
```