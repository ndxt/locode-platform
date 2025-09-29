## 获取kafka消息

### 接口参数描述

### 示例json 
```json 
{
	"id":"kafkaXFw3qdOgR6",
	"type":"kafkaXF",
	"x":200,
	"y":840,
	"properties":{
		"id":"kafkaXFw3qdOgR6",
		"type":"kafkaXF",
		"typeName":"获取kafka消息",
		"isSource":true,
		"isBranch":false,
		"processName":"获取kafka消息",
		"exceptionAsError":true,
		"groupId":"kafkaGroupID"
	},
	"text":{
		"x":200,
		"y":840,
		"value":"获取kafka消息"
	}
}
```

---

# Kafka消费者操作 (ConsumerBizOperation)

## 操作名称
Kafka消费者操作

## 操作标识
`kafkaConsumer`

## 功能描述
从Kafka消息队列中消费消息。支持指定主题和消费者组，获取消息后将其存储到数据集中。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| id | String | 是 | 目标数据集名称 |
| databaseId | String | 是 | Kafka服务资源标识 |
| topic | String | 是 | Kafka主题名称 |
| groupId | String | 是 | 消费者组ID |

## 使用示例

### 基本消息消费
```json
{
  "id": "consumedMessages",
  "databaseId": "kafka_cluster_01",
  "topic": "user_events",
  "groupId": "dde_consumer_group"
}
```

### 处理订单事件
```json
{
  "id": "orderEvents",
  "databaseId": "order_kafka",
  "topic": "order_status_updates",
  "groupId": "order_processor"
}
```

### 日志收集
```json
{
  "id": "applicationLogs",
  "databaseId": "log_kafka",
  "topic": "app_logs",
  "groupId": "log_collector"
}
```

## 返回值
返回消费到的消息数量，消息内容以字符串数组形式保存到指定的数据集中。

### 消费结果格式
```json
[
  "消息内容1",
  "消息内容2",
  "消息内容3"
]
```

## Kafka配置
需要在元数据中预先配置Kafka连接信息：

```json
{
  "sourceId": "kafka_cluster_01",
  "sourceName": "Kafka集群",
  "sourceType": "kafka",
  "sourceUrl": "localhost:9092",
  "extProps": {
    "bootstrap.servers": "localhost:9092",
    "key.deserializer": "org.apache.kafka.common.serialization.StringDeserializer",
    "value.deserializer": "org.apache.kafka.common.serialization.StringDeserializer",
    "auto.offset.reset": "latest"
  }
}
```

## 消费者组管理
- **组ID唯一性**：每个消费者组需要唯一的groupId
- **偏移量管理**：自动提交偏移量，确保消息不重复消费
- **负载均衡**：同一组内的多个消费者会自动进行负载均衡

## 消费机制
1. **订阅主题**：自动订阅指定的Kafka主题
2. **轮询消息**：使用1秒轮询间隔获取消息
3. **自动提交**：消费完成后自动提交偏移量
4. **资源清理**：操作完成后自动关闭消费者连接

## 注意事项
1. **连接配置**：必须预先配置有效的Kafka连接信息
2. **主题存在性**：确保指定的主题在Kafka中存在
3. **消费者组**：groupId参数是必填的，用于标识消费者组
4. **消息格式**：仅支持字符串类型的消息值
5. **自动提交**：采用自动提交模式，无法手动控制偏移量
6. **连接管理**：每次操作都会创建新的消费者实例
7. **错误处理**：连接失败或主题不存在时返回错误信息
8. **超时设置**：轮询超时设置为1秒
9. **资源释放**：确保消费者连接正确关闭
10. **并发限制**：同一消费者组内的并发消费者数量不应超过主题分区数