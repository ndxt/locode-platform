```javascript
/**
 * SQLite数据库导入操作，从SQLite数据库文件导入数据
 * @param {string} *source - 源SQLite文件数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *tableName - 源表名
 * @param {string} sql - 自定义SQL查询语句（可选，用于替代tableName）
 * @param {number} pageSize - 分页大小，默认1000
 * @param {object} fieldMapping - 字段映射配置
 * @returns {array} 返回导入的数据列表
 */
function sqliteImport({source, id, tableName, sql, pageSize, fieldMapping}) {}
```