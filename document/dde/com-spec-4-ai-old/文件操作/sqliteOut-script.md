```javascript
/**
 * SQLite数据库导出操作，将数据集数据导出到SQLite数据库文件
 * @param {string} *source - 源数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *tableName - 目标表名
 * @param {string} fileName - SQLite文件名，默认自动生成
 * @param {boolean} createTable - 是否创建表，默认true
 * @param {boolean} truncateFirst - 是否先清空表数据，默认false
 * @param {object} fieldMapping - 字段映射配置
 * @returns File文件对象
 */
function sqliteExport({source, id, tableName, fileName, createTable, truncateFirst, fieldMapping}) {}
```