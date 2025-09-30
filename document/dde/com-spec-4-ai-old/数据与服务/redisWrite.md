## Redis写入

### 接口参数描述

### 示例json 
```json 
{
	"id":"redisWriteouvJs6RS",
	"type":"redisWrite",
	"x":200,
	"y":1120,
	"properties":{
		"id":"redisWriteouvJs6RS",
		"type":"redisWrite",
		"typeName":"Redis写入",
		"isSource":false,
		"isBranch":false,
		"processName":"Redis写入",
		"exceptionAsError":true,
		"expireTimeUnit":"M",
		"redisKey":"keyValue",
		"source":"__request_body",
		"expireTime":5
	},
	"text":{
		"x":200,
		"y":1120,
		"value":"Redis写入"
	}
}
```

---

# Redis写入操作 (RedisWriteOperation)

## 操作名称
Redis写入操作

## 操作标识
`redisWrite`

## 功能描述
将数据集中的数据写入到Redis数据库中指定的键，支持设置过期时间。数据会被转换为JSON格式存储。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| databaseName | String | 是 | - | Redis数据库连接标识 |
| source | String | 否 | 模型名称 | 源数据集名称 |
| redisKey | String | 否 | "" | Redis键名，支持表达式 |
| expireTime | String | 否 | "30" | 过期时间数值 |
| expireTimeUnit | String | 否 | "D" | 过期时间单位 |

### 过期时间单位说明

| expireTimeUnit | 说明 |
|----------------|------|
| M | 分钟 |
| H | 小时 |
| D | 天 |

## 使用示例

### 基本Redis写入
```json
{
  "databaseName": "redisDB",
  "source": "userData",
  "redisKey": "user:1001"
}
```

### 写入缓存数据
```json
{
  "databaseName": "cacheDB",
  "source": "cacheData",
  "redisKey": "cache:${moduleCode}:${dataKey}",
  "expireTime": "60",
  "expireTimeUnit": "M"
}
```

### 写入会话数据
```json
{
  "databaseName": "sessionDB",
  "source": "sessionInfo",
  "redisKey": "session:${sessionId}",
  "expireTime": "2",
  "expireTimeUnit": "H"
}
```

### 写入配置信息
```json
{
  "databaseName": "configDB",
  "source": "systemConfig",
  "redisKey": "config:${configType}",
  "expireTime": "7",
  "expireTimeUnit": "D"
}
```

### 写入临时数据
```json
{
  "databaseName": "tempDB",
  "source": "tempData",
  "redisKey": "temp:${taskId}",
  "expireTime": "30",
  "expireTimeUnit": "M"
}
```

## 返回值
操作成功返回状态码1。

## 数据存储格式
数据会被转换为JSON字符串格式存储在Redis中：

### 原始数据集
```json
{
  "id": 1001,
  "name": "张三",
  "email": "zhang@example.com",
  "profile": {
    "age": 30,
    "department": "技术部"
  }
}
```

### Redis存储格式
**键**: `user:1001`
**值**: `{"id":1001,"name":"张三","email":"zhang@example.com","profile":{"age":30,"department":"技术部"}}`

### 数组数据存储
**原始数据**:
```json
[
  {"orderId": "ORD001", "amount": 299.99},
  {"orderId": "ORD002", "amount": 199.50}
]
```

**Redis存储**: 完整的JSON数组字符串

## 过期时间计算

| 时间单位 | 配置示例 | 实际秒数 |
|----------|----------|----------|
| 30分钟 | `"expireTime": "30", "expireTimeUnit": "M"` | 1800秒 |
| 2小时 | `"expireTime": "2", "expireTimeUnit": "H"` | 7200秒 |
| 7天 | `"expireTime": "7", "expireTimeUnit": "D"` | 604800秒 |

## 连接配置
需要在元数据中预先配置Redis连接信息：

```json
{
  "sourceId": "redisDB",
  "sourceName": "Redis缓存库",
  "sourceType": "redis",
  "sourceDesc": "主Redis缓存服务器",
  "sourceUrl": "redis://localhost:6379",
  "username": "",
  "password": "your_password",
  "databaseName": "0"
}
```

## 注意事项
1. **连接配置**：必须预先在系统中配置Redis数据源信息
2. **数据源要求**：源数据集必须存在且包含有效数据
3. **键名处理**：redisKey参数支持表达式语法，可以使用变量引用
4. **JSON转换**：数据会被自动转换为JSON格式存储
5. **过期时间**：支持分钟、小时、天三种时间单位
6. **覆盖写入**：相同键的数据会被覆盖
7. **连接复用**：使用连接池机制，支持高并发访问
8. **中文支持**：自动处理UTF-8编码的中文字符
9. **数据完整性**：整个数据集会作为一个整体存储
10. **错误处理**：连接失败或写入失败时会返回相应错误信息