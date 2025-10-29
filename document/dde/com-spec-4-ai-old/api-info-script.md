```javascript
/**
 * 接口API基本信息配置
 * @param {string} *optCode - 操作代码
 * @param {string} *optId - 操作ID
 * @param {string} *osId - 操作系统ID
 * @param {string} *packetDesc - 接口描述
 * @param {string} *packetId - 接口ID
 * @param {string} *packetName - 接口名称
 * @param {array} *packetParams - 接口参数配置数组，每项包含paramName、paramLabel、paramType、paramDefaultValue等
 * @param {array} packetTag - 接口标签数组
 * @param {string} requestBodyType - 请求体类型，如"file"
 * @param {string} routeUrl - 路由URL
 * @param {string} taskCron - 定时任务cron表达式
 * @param {string} taskType - 任务类型 1:GET 2:POST 3:PUT 4:DELETE 5:kafka 6:定时任务 7:子任务
 * @param {number} logLevel - 日志级别 1:ERROR 2:INFO 3:DEBUG
 * @param {number} bufferFreshPeriod - 缓存刷新周期
 * @param {number} bufferFreshPeriodType - 缓存刷新周期类型
 * @param {string} fallBackLevel - 降级级别
 * @param {boolean} needRollback - 是否需要回滚
 * @param {boolean} isDisable - 是否禁用
 * @param {boolean} isValid - 是否有效
 * @param {object} exProps - 扩展属性
 * @returns API配置对象
 */
function apiInfo({optCode, optId, osId, packetDesc, packetId, packetName, packetParams, packetTag, requestBodyType, routeUrl, taskCron, taskType, logLevel, bufferFreshPeriod, bufferFreshPeriodType, fallBackLevel, needRollback, isDisable, isValid, exProps}) {}
```
