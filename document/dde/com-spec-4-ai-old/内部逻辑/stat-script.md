```javascript
/**
 * 分组统计
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} exconfig - 分组字段配置，每项包含columnName
 * @param {array} *config - 统计方式配置，每项包含columnName、cName、statType（min、max、mean、sum、sumSq、sumLog、prod、geometricMean、variance、concat、gather、count）
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 返回统计结果数据集
 */
function stat({source, exconfig, config, exceptionAsError}) {}
```