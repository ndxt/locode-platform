```javascript
/**
 * 数据排序
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *config - 排序字段配置，每项包含columnName、orderBy（asc/desc）
 * @param {boolean} nullAsFist - 空值排在前面
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 不生成新的数据集，只对数据来源内部的数据进行排序
 */
function sort({source, config, nullAsFist, exceptionAsError}) {}
```