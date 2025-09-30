```javascript
/**
 * Redis数据写入操作，将数据集数据写入Redis
 * @param {string} *source - 源数据集名称
 * @param {string} *redisService - Redis服务配置ID
 * @param {string} *key - Redis键名
 * @param {string} operation - 操作类型：set(设置字符串)、hset(设置哈希)、lpush(列表左推入)、sadd(集合添加)，默认set
 * @param {number} expire - 过期时间（秒），0表示不过期
 * @param {string} valueField - 值字段名（从数据集中获取值）
 * @returns {number} 返回写入的记录数量
 */
function redisWrite({source, redisService, key, operation, expire, valueField}) {}
```