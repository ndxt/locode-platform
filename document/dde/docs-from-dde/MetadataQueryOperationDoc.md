```javascript
/**
 * 元数据查询操作，用于查询系统中的元数据信息
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *queryType - 查询类型：table(数据表)、field(字段)、service(服务)、datasource(数据源)
 * @param {object} queryCondition - 查询条件
 * @param {string} catalogCode - 目录代码
 * @param {string} schemaName - 模式名称
 * @param {string} tableName - 表名
 * @returns {array} 返回查询到的元数据列表
 */
function metadataQuery({id, queryType, queryCondition, catalogCode, schemaName, tableName}) {}
```