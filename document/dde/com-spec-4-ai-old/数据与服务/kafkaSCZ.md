## 推送kafka消息

### 接口参数描述

### 示例json 
```json 
{
	"id":"kafkaSCZs3IcT7aR",
	"type":"kafkaSCZ",
	"x":200,
	"y":920,
	"properties":{
		"id":"kafkaSCZs3IcT7aR",
		"type":"kafkaSCZ",
		"typeName":"推送kafka消息",
		"isSource":false,
		"isBranch":false,
		"processName":"推送kafka消息",
		"exceptionAsError":true,
		"source":"__request_body",
		"partition":"1",
		"key":"keyValue",
		"isAsyn":true
	},
	"text":{
		"x":200,
		"y":920,
		"value":"推送kafka消息"
	}
}
```

---

# Kafka生产者操作 (ProducerBizOperation)

## 操作名称
Kafka生产者操作

## 操作标识
`kafkaProducer`

## 功能描述
向Kafka消息队列发送消息。支持同步和异步发送模式，可以指定分区和消息键。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 是 | - | 目标数据集名称 |
| databaseId | String | 是 | - | Kafka服务资源标识 |
| topic | String | 是 | - | Kafka主题名称 |
| source | String | 是 | - | 消息数据源名称 |
| partition | Integer | 否 | - | 指定发送分区 |
| key | String | 否 | - | 消息键，支持表达式 |
| isAsyn | Boolean | 否 | false | 是否异步发送 |

## 使用示例

### 基本消息发送
```json
{
  "id": "sendResult",
  "databaseId": "kafka_cluster_01",
  "topic": "user_events",
  "source": "eventData",
  "isAsyn": false
}
```

### 异步发送消息
```json
{
  "id": "asyncResult",
  "databaseId": "order_kafka",
  "topic": "order_notifications",
  "source": "orderData",
  "key": "${orderId}",
  "isAsyn": true
}
```

### 指定分区发送
```json
{
  "id": "partitionResult",
  "databaseId": "log_kafka",
  "topic": "application_logs",
  "source": "logData",
  "partition": 2,
  "key": "${logLevel}",
  "isAsyn": false
}
```

### 用户事件推送
```json
{
  "id": "userEventResult",
  "databaseId": "event_kafka",
  "topic": "user_behavior",
  "source": "userAction",
  "key": "${userId}",
  "partition": 1,
  "isAsyn": true
}
```

## 发送模式说明

### 同步发送（isAsyn=false）
- **阻塞等待**：等待消息发送确认
- **可靠性高**：确保消息成功发送
- **性能较低**：会阻塞当前线程
- **错误处理**：立即返回发送结果

### 异步发送（isAsyn=true）
- **非阻塞**：不等待发送确认
- **性能较高**：不阻塞当前线程
- **回调处理**：通过回调函数处理结果
- **适用场景**：高吞吐量消息发送

## 返回值格式

### 同步发送成功
```json
{
  "result": "消息发送成功，topic=user_events，分区=0，offset=12345"
}
```

### 异步发送回调
- **成功回调**：包含主题、分区和偏移量信息
- **失败回调**：包含异常信息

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
    "key.serializer": "org.apache.kafka.common.serialization.StringSerializer",
    "value.serializer": "org.apache.kafka.common.serialization.StringSerializer",
    "acks": "all",
    "retries": 3
  }
}
```

## 消息分区策略
1. **指定分区**：通过partition参数指定目标分区
2. **键哈希**：根据消息键的哈希值选择分区
3. **轮询分配**：在没有键的情况下轮询分配

## 消息键处理
- **表达式支持**：key参数支持表达式语法
- **变量引用**：可以引用数据集中的字段值
- **分区选择**：影响消息分区的选择
- **消息排序**：同一键的消息在同一分区内有序

## 数据转换
- **字符串化**：数据集数据会自动转换为字符串
- **JSON序列化**：复杂对象会转换为JSON格式
- **编码处理**：自动处理UTF-8编码

## 错误处理
常见错误情况：

1. **连接失败**：Kafka服务不可达
2. **主题不存在**：指定的主题不存在
3. **权限问题**：没有发送权限
4. **分区无效**：指定的分区不存在
5. **消息过大**：消息大小超过限制

## 性能优化
1. **批量发送**：Kafka会自动进行批量发送优化
2. **压缩配置**：在生产者配置中启用压缩
3. **缓冲设置**：合理设置缓冲区大小
4. **连接复用**：考虑连接池管理

## 注意事项
1. **连接配置**：必须预先配置有效的Kafka连接信息
2. **主题存在性**：确保指定的主题在Kafka中存在
3. **数据源要求**：source参数指定的数据集必须存在
4. **分区范围**：指定的分区号必须在有效范围内
5. **键值处理**：消息键支持表达式，会在发送前计算
6. **异步模式**：异步发送时结果通过回调处理
7. **资源管理**：操作完成后会自动关闭生产者连接
8. **消息顺序**：同一分区内的消息保持发送顺序
9. **重试机制**：发送失败时会根据配置进行重试
10. **内存使用**：大消息发送时注意内存消耗