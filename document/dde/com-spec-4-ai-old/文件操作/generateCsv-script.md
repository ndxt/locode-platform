```javascript
/**
 * CSV文件写入操作，将数据集数据导出为CSV格式文件
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} fileName - 输出文件名
 * @param {string} delimiter - 分隔符，默认为逗号","
 * @param {string} encoding - 文件编码，默认UTF-8
 * @param {boolean} includeHeader - 是否包含表头，默认true
 * @param {array} columns - 导出列配置，包含columnName和expression
 * @returns File文件对象
 */
function writeCsv({source, id, fileName, delimiter, encoding, includeHeader, columns}) {}
```