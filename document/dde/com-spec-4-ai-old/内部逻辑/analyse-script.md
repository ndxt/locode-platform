```javascript
/**
 * 跨行计算
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *exconfig - 分组字段配置，每项包含groupName
 * @param {array} *sortconfig - 排序字段配置，每项包含order（asc/desc）
 * @param {array} *configfield - 新增字段配置，每项包含columnName、cName、expression
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 跨行计算结果数据集，记录条数等于数据来源数据集的记录条数
 */
function analyse({source, exconfig, sortconfig, configfield, exceptionAsError}) {}
```