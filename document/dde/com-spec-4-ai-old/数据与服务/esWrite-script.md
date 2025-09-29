```javascript
/**
 * Elasticsearch数据写入操作，用于向Elasticsearch集群中插入、更新或删除数据
 * @param {string} *source - 源数据集名称
 * @param {string} *indexName - 索引名称
 * @param {string} operation - 操作类型：index(插入或更新文档)、create(创建新文档)、update(更新现有文档)、delete(删除文档)，默认index
 * @param {string} idField - 文档ID字段名，默认为"id"
 * @param {string} docType - 文档类型（ES7+已废弃）
 * @returns {number} 返回处理的文档数量
 */
function esWrite({source, indexName, operation, idField, docType}) {}
```