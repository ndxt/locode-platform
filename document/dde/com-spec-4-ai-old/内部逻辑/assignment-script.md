```javascript
/**
 * 数据赋值操作，用于在不同数据集之间进行数据复制、属性设置、追加和合并等操作
 * @param {string} *target - 赋值目标数据集名称
 * @param {string} *source - 数据来源数据集名称
 * @param {string} assignType - 赋值类型：assign(直接赋值)、property(对属性赋值)、append(追加元素)、merge(合并属性)，默认为assign
 * @param {string} formula - 取值表达式，默认为"."表示取全部数据
 * @param {string} attributeName - 属性名称，当assignType为property时必填，支持嵌套属性路径
 * @returns {number} 返回处理的数据记录数量
 */
function assignment({target, source, assignType, formula, attributeName}) {}
```