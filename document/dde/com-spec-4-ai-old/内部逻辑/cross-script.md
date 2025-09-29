```javascript
/**
 * 交叉制表（行转列）
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *RowField - 行字段配置，每项包含primaryKey1
 * @param {array} *ColumnsField - 列字段配置，每项包含primaryKey2
 * @param {string} concatStr - 列头连接符，默认为"_"
 * @param {boolean} isOldField - 是否保留旧字段名称
 * @param {number} statisticalType - 统计方式，是否追加统计列
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 转换后的交叉制表数据集
 */
function cross({source, RowField, ColumnsField, concatStr, isOldField, statisticalType, exceptionAsError}) {}
```