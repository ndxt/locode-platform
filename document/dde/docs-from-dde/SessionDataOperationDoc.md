```javascript
/**
 * 会话数据操作，用于管理用户会话中的数据
 * @param {string} operation - 操作类型：get(获取)、set(设置)、remove(删除)、clear(清空)
 * @param {string} key - 数据键名
 * @param {object} value - 数据值（设置操作时必填）
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @returns {object} 返回会话数据操作结果
 */
function sessionData({operation, key, value, id}) {}
```