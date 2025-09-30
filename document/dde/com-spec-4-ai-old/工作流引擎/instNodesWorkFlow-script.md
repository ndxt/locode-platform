```javascript
/**
 * 工作流实例节点操作，用于获取工作流实例的节点信息
 * @param {string} *flowInstId - 工作流实例ID
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} nodeType - 节点类型过滤：current(当前节点)、completed(已完成节点)、pending(待处理节点)、all(所有节点)
 * @param {boolean} includeHistory - 是否包含历史节点，默认true
 * @returns {array} 返回工作流节点信息列表
 */
function workFlowInstNodes({flowInstId, id, nodeType, includeHistory}) {}
```