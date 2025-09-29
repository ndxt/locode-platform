```javascript
/**
 * 字段映射
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *config - 字段映射配置，每项包含columnName、expression、dataType、isStatData
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 返回映射生成的新数据集，数据条目数量与数据源一致
 */
function map({source, config, exceptionAsError}) {}
```