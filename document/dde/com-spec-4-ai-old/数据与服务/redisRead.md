## Redis读取

### 接口参数描述

### 示例json 
```json 
{
	"id":"redisReadYBMQzsMM",
	"type":"redisRead",
	"x":200,
	"y":1020,
	"properties":{
		"id":"redisReadYBMQzsMM",
		"type":"redisRead",
		"typeName":"Redis读取",
		"isSource":true,
		"isBranch":false,
		"processName":"Redis读取",
		"exceptionAsError":true,
		"redisKey":"keyValue + 2"
	},
	"text":{
		"x":200,
		"y":1020,
		"value":"Redis读取"
	}
}
```

---

# Redis读取操作 (RedisReadOperation)

## 操作名称
Redis读取操作

## 操作标识
`redisRead`

## 功能描述
从Redis数据库中读取指定键的值，并将JSON格式的数据解析为数据集。支持动态键名和表达式计算。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 否 | "redisRead" | 目标数据集名称 |
| databaseName | String | 是 | - | Redis数据库连接标识 |
| redisKey | String | 否 | "" | Redis键名，支持表达式 |

## 使用示例

### 基本Redis读取
```json
{
  "id": "redisData",
  "databaseName": "redisDB",
  "redisKey": "user:1001"
}
```

### 使用变量键名
```json
{
  "id": "userData",
  "databaseName": "cacheDB",
  "redisKey": "user:${userId}"
}
```

### 读取配置信息
```json
{
  "id": "systemConfig",
  "databaseName": "configDB",
  "redisKey": "config:${configType}"
}
```

### 读取会话数据
```json
{
  "id": "sessionData",
  "databaseName": "sessionDB",
  "redisKey": "session:${sessionId}"
}
```

### 读取缓存数据
```json
{
  "id": "cacheResult",
  "databaseName": "redisCluster",
  "redisKey": "cache:${moduleCode}:${dataKey}"
}
```

## 返回值
返回解析后的数据记录数量，Redis中的JSON数据会被解析并保存到指定的目标数据集中。

### Redis数据示例
假设Redis中存储的数据：

**键**: `user:1001`
**值**:
```json
{
  "id": 1001,
  "name": "张三",
  "email": "zhang@example.com",
  "profile": {
    "age": 30,
    "department": "技术部"
  },
  "roles": ["admin", "user"]
}
```

**解析结果**：
数据集将包含上述完整的JSON对象结构。

### 数组数据示例
**键**: `orders:pending`
**值**:
```json
[
  {
    "orderId": "ORD001",
    "amount": 299.99,
    "status": "pending"
  },
  {
    "orderId": "ORD002",
    "amount": 199.50,
    "status": "pending"
  }
]
```

**解析结果**：
数据集将包含订单数组，可以通过数据集操作进行进一步处理。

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
2. **键名处理**：redisKey参数支持表达式语法，可以使用变量引用
3. **数据格式**：Redis中的值必须是有效的JSON格式字符串
4. **空值处理**：如果指定的键不存在或值为空，操作会返回错误
5. **连接复用**：使用连接池机制，支持高并发访问
6. **JSON解析**：使用FastJSON进行JSON解析，支持复杂嵌套结构
7. **编码处理**：自动处理UTF-8编码的中文字符
8. **错误处理**：连接失败或键不存在时会返回相应错误信息
9. **安全性**：通过配置的认证信息进行安全访问
10. **性能考虑**：大数据量时注意内存使用和网络传输时间