## 写入Es

### 接口参数描述

### 示例json 
```json 
{
	"id":"esWriteztNsfx4O",
	"type":"esWrite",
	"x":200,
	"y":740,
	"properties":{
		"id":"esWriteztNsfx4O",
		"type":"esWrite",
		"typeName":"写入Es",
		"isSource":false,
		"isBranch":false,
		"processName":"写入Es",
		"exceptionAsError":true,
		"indexType":"custom",
		"databaseName":"Div9Km7ySQ-mQGxHh8ZYJg",
		"indexName":"indexName",
		"source":"__request_body",
		"primaryKey":"keyName",
		"operationType":"merge"
	},
	"text":{
		"x":200,
		"y":740,
		"value":"写入Es"
	}
}
```

---

# EsWriteBizOperation - Elasticsearch写入操作

## 操作名称
Elasticsearch写入操作

## 操作键值
`esWrite`

## 描述
Elasticsearch数据写入操作组件，用于向Elasticsearch集群中插入、更新或删除数据。

## 参数说明

### 基础参数
- **source** (string): 源数据集名称，必填
- **indexName** (string): 索引名称，必填
- **operation** (string): 操作类型，默认index
  - `index`: 插入或更新文档
  - `create`: 创建新文档
  - `update`: 更新现有文档
  - `delete`: 删除文档

### 文档参数
- **idField** (string): 文档ID字段名，默认为"id"
- **docType** (string): 文档类型（ES7+已废弃）
- **routing** (string): 路由字段
- **version** (string): 版本控制字段

### 连接参数
- **hosts** (array): ES集群地址
- **username** (string): 用户名
- **password** (string): 密码
- **timeout** (int): 超时时间（毫秒），默认30000

### 批量参数
- **batchSize** (int): 批量大小，默认1000
- **refreshPolicy** (string): 刷新策略，默认wait_for
  - `none`: 不刷新
  - `wait_for`: 等待刷新
  - `immediate`: 立即刷新

## 使用示例

### 批量插入文档
```json
{
  "source": "userData",
  "indexName": "user_index",
  "operation": "index",
  "idField": "userId",
  "batchSize": 500,
  "refreshPolicy": "wait_for"
}
```

### 创建新文档
```json
{
  "source": "newUsers",
  "indexName": "user_index",
  "operation": "create",
  "idField": "id",
  "routing": "companyId"
}
```

### 更新现有文档
```json
{
  "source": "userUpdates",
  "indexName": "user_index",
  "operation": "update",
  "idField": "userId",
  "version": "version"
}
```

### 删除文档
```json
{
  "source": "deleteList",
  "indexName": "user_index",
  "operation": "delete",
  "idField": "userIdToDelete"
}
```

### 带映射的索引创建
```json
{
  "source": "productData",
  "indexName": "product_index",
  "operation": "index",
  "idField": "productId",
  "mapping": {
    "properties": {
      "name": {
        "type": "text",
        "analyzer": "ik_max_word"
      },
      "price": {
        "type": "double"
      },
      "createTime": {
        "type": "date",
        "format": "yyyy-MM-dd HH:mm:ss"
      },
      "tags": {
        "type": "keyword"
      }
    }
  }
}
```

### 部分字段更新
```json
{
  "source": "partialUpdates",
  "indexName": "user_index",
  "operation": "update",
  "idField": "userId",
  "updateFields": ["status", "lastLoginTime", "updateTime"],
  "upsert": true
}
```

## 操作类型说明

### index
- 插入新文档或完全替换现有文档
- 如果文档ID已存在，会覆盖整个文档
- 适用于全量数据同步

### create
- 仅创建新文档
- 如果文档ID已存在，操作会失败
- 适用于确保数据唯一性的场景

### update
- 更新现有文档的部分字段
- 如果文档不存在且设置了upsert，会创建新文档
- 适用于增量数据更新

### delete
- 删除指定ID的文档
- 如果文档不存在，操作仍然成功
- 适用于数据清理

## 批量操作配置
```json
{
  "batchConfig": {
    "batchSize": 1000,
    "flushInterval": 5000,
    "concurrentRequests": 3,
    "retryOnConflict": 3,
    "maxRetries": 3
  }
}
```

## 索引设置
```json
{
  "indexSettings": {
    "number_of_shards": 3,
    "number_of_replicas": 1,
    "refresh_interval": "1s",
    "max_result_window": 10000
  }
}
```

## 返回值
返回写入操作的结果：
- **successful**: 成功处理的文档数
- **failed**: 失败的文档数
- **errors**: 错误详情列表
- **took**: 操作耗时（毫秒）

## 性能优化
- 合理设置批量大小
- 使用批量API而非单个操作
- 适当设置刷新策略
- 优化文档结构和映射
- 使用合适的分片数量

## 错误处理
- 连接失败重试
- 版本冲突处理
- 文档格式错误
- 索引容量限制
- 网络超时处理

## 注意事项
- 大批量数据建议分批处理
- 注意Elasticsearch集群的负载
- 合理设置刷新策略以平衡性能和实时性
- 监控写入速度和错误率