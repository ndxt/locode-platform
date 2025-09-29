```javascript
/**
 * CSV文件读取操作，用于读取CSV格式文件的数据到数据集中
 * @param {string} *source - 源文件数据集名称或文件路径
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} delimiter - 分隔符，默认为逗号","
 * @param {string} encoding - 文件编码，默认UTF-8
 * @param {boolean} hasHeader - 是否包含表头，默认true
 * @param {number} skipLines - 跳过的行数，默认0
 * @param {array} columnNames - 列名数组（当hasHeader为false时使用）
 * @returns {array} 返回读取的CSV数据列表
 */
function readCsv({source, id, delimiter, encoding, hasHeader, skipLines, columnNames}) {}
```