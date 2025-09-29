```javascript
/**
 * 数据库持久化操作，用于将数据集数据保存到数据库中
 * @param {string} *source - 源数据集名称
 * @param {string} *databaseName - 数据库连接标识
 * @param {string} *tableName - 目标表名
 * @param {string} operationType - 操作类型：insert(插入)、update(更新)、delete(删除)、merge(合并)，默认insert
 * @param {array} keyFields - 主键字段列表（update和delete操作必填）
 * @param {object} fieldMapping - 字段映射配置
 * @param {boolean} truncateFirst - 是否先清空表数据，默认false
 * @param {number} batchSize - 批处理大小，默认1000
 * @returns {number} 返回处理的记录数量
 */
function persistenceDatabase({source, databaseName, tableName, operationType, keyFields, fieldMapping, truncateFirst, batchSize}) {}
```