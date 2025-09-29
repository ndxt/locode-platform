```javascript
/**
 * 事务提交操作，用于提交数据库事务
 * @param {string} transactionId - 事务ID，不填则提交当前事务
 * @param {boolean} rollbackOnError - 发生错误时是否回滚，默认true
 * @returns {boolean} 返回事务提交是否成功
 */
function transactionCommit({transactionId, rollbackOnError}) {}
```