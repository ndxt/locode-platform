```javascript
/**
 * SQL数据库查询操作，用于执行SQL查询语句，从数据库中检索数据
 * @param {string} *sql - SQL查询语句
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} dataSource - 数据源名称
 * @param {number} fetchSize - 每次获取记录数，默认1000
 * @param {string} driverClassName - 数据库驱动类名
 * @param {string} url - 数据库连接URL
 * @param {string} username - 用户名
 * @param {string} password - 密码
 * @returns {array} 返回查询结果数据列表
 */
function database({sql, id, dataSource, fetchSize, driverClassName, url, username, password}) {}
```