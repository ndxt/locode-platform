```javascript
/**
 * 数据脱敏
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {array} *fieldOptList - 脱敏字段列表，每项包含columnName、desensitizeOpt（脱敏类型：chineseName、idCard、phone、address、email、bankCard、account、password）
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 不生成新的数据集，会修改原始数据中的敏感数据
 */
function desensitize({source, fieldOptList, exceptionAsError}) {}
```