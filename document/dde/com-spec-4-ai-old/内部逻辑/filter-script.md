```javascript
/**
 * 数据过滤
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *configfield - 过滤条件配置，每项包含paramValidateRegex（条件表达式）、cName、dataType、isStatData
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 返回过滤后的新数据集，是数据源的子集
 */
function filter({source, configfield, exceptionAsError}) {}
```