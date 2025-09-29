```javascript
/**
 * 创建树形对象
 * @param {string} *source - 数据来源 ${统一数据源描述}
 * @param {string} *parentExpress - 父级字段表达式
 * @param {string} *childExpress - 子级字段表达式
 * @param {string} childrenFiled - 子属性名称，默认为"children"
 * @param {boolean} exceptionAsError - 异常作为错误返回
 * @returns 返回树形结构数据集，如果没有root则返回树林（多个树的列表）
 */
function toTree({source, parentExpress, childExpress, childrenFiled, exceptionAsError}) {}
```