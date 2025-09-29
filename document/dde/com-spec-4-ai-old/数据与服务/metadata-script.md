```javascript
/**
 * 元数据操作，用于管理和操作系统元数据信息
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} operation - 操作类型：query(查询)、create(创建)、update(更新)、delete(删除)
 * @param {string} metadataType - 元数据类型：table(数据表)、field(字段)、service(服务)、datasource(数据源)
 * @param {object} metadata - 元数据对象
 * @param {object} queryCondition - 查询条件
 * @returns {object} 返回元数据操作结果
 */
function metadata({id, operation, metadataType, metadata, queryCondition}) {}
```