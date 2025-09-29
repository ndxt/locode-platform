```javascript
/**
 * 删除工作流实例，用于终止或删除指定的工作流实例
 * @param {string} *flowInstId - 工作流实例ID
 * @param {string} deleteType - 删除类型：terminate(终止流程)、delete(物理删除)、suspend(挂起流程)
 * @param {string} reason - 删除原因
 * @param {string} userCode - 操作用户代码
 * @param {boolean} forceDelete - 强制删除，默认false
 * @param {boolean} checkPermission - 检查权限，默认true
 * @returns {boolean} 返回删除操作是否成功
 */
function deleteWorkflow({flowInstId, deleteType, reason, userCode, forceDelete, checkPermission}) {}
```