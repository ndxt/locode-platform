```javascript
/**
 * 工作流用户任务操作，用于查询和处理用户的工作流任务
 * @param {string} userCode - 用户代码，默认为当前用户
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} taskType - 任务类型：todo(待办任务)、done(已办任务)、all(所有任务)，默认todo
 * @param {string} workflowCode - 工作流代码过滤
 * @param {number} pageSize - 每页记录数，默认10
 * @param {number} pageNo - 页号，默认1
 * @returns {array} 返回用户工作流任务列表
 */
function workFlowUserTask({userCode, id, taskType, workflowCode, pageSize, pageNo}) {}
```