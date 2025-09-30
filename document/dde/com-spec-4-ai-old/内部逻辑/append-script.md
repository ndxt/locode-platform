```javascript
/**
 * 添加派生字段
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *config - 派生字段配置，每项包含columnName、cName、expression
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 不生成新的数据集，会更改数据源数据集，在原数据集中添加新字段
 */
function append({source, config, exceptionAsError}) {}
```