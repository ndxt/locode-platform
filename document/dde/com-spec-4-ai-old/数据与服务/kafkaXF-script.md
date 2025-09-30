```javascript
/**
 * Kafka消费者操作，从Kafka主题中消费消息数据
 * @param {string} *databaseId - Kafka服务配置ID
 * @param {string} *topic - Kafka主题名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} groupId - 消费者组ID
 * @param {number} timeout - 消费超时时间（毫秒），默认5000
 * @param {number} maxRecords - 最大消费记录数，默认100
 * @param {string} offsetReset - 偏移量重置策略：earliest、latest，默认latest
 * @returns {array} 返回消费到的消息列表
 */
function kafkaConsumer({databaseId, topic, id, groupId, timeout, maxRecords, offsetReset}) {}
```