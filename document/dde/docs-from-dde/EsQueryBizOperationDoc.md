```javascript
/**
 * Elasticsearch数据查询操作，用于从Elasticsearch集群中查询和检索数据
 * @param {string} *indexName - 索引名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} queryType - 查询类型，默认search
 * @param {object} query - 查询条件（DSL格式）
 * @param {array} sort - 排序条件
 * @param {number} from - 起始位置，默认0
 * @param {number} size - 返回记录数，默认10
 * @param {array} fields - 返回字段列表
 * @returns {array} 返回查询结果数据列表
 */
function esQuery({indexName, id, queryType, query, sort, from, size, fields}) {}
```