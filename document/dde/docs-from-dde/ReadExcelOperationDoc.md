```javascript
/**
 * Excel文件读取操作，用于读取Excel文件（.xls和.xlsx格式）的数据到数据集中
 * @param {string} *source - 源文件数据集名称或文件路径
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} sheetName - 工作表名称，默认读取第一个工作表
 * @param {number} sheetIndex - 工作表索引，从0开始
 * @param {number} startRow - 起始行号，从0开始，默认0
 * @param {number} endRow - 结束行号，-1表示读取到最后，默认-1
 * @param {number} startCol - 起始列号，从0开始，默认0
 * @param {number} endCol - 结束列号，-1表示读取到最后，默认-1
 * @param {number} headerRow - 表头行号，默认0
 * @returns {array} 返回读取的Excel数据列表
 */
function excel({source, id, sheetName, sheetIndex, startRow, endRow, startCol, endCol, headerRow}) {}
```