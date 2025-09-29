## 写入关系数据库

### 接口参数描述

### 示例json 
```json 
{
	"id":"persistenceo99EaTqP",
	"type":"persistence",
	"x":200,
	"y":260,
	"properties":{
		"id":"persistenceo99EaTqP",
		"type":"persistence",
		"typeName":"写入关系数据库",
		"isSource":false,
		"isBranch":false,
		"processName":"写入关系数据库",
		"exceptionAsError":true,
		"result":"__rmdb_writer_result",
		"resultMsg":"__rmdb_writer_result_msg",
		"databaseName":"M5jRUEX2SamSy9YYsdWW_g",
		"tableLabelName":"6q6AniiDSuiWcYU48o0MWA",
		"tablefield":[
			{
				"accessType":"N",
				"autoCreateParam":"",
				"autoCreateRule":"",
				"columnComment":"创建时间",
				"columnLength":0,
				"columnName":"create_time",
				"columnOrder":99,
				"columnType":"DATETIME",
				"fieldLabelName":"create_time",
				"fieldType":"datetime",
				"javaType":"java.util.Date",
				"lastModifyDate":"2023-10-20 15:04:51",
				"lazyFetch":false,
				"mandatory":false,
				"primaryKey":false,
				"propertyName":"createTime",
				"recorder":"u0000000",
				"referenceData":"",
				"referenceType":"",
				"scale":0,
				"sensitiveType":"none",
				"tableId":"6q6AniiDSuiWcYU48o0MWA"
			},
			{
				"accessType":"N",
				"autoCreateParam":"",
				"autoCreateRule":"",
				"columnComment":"文件MD5编码",
				"columnLength":32,
				"columnName":"file_md5",
				"columnOrder":99,
				"columnType":"VARCHAR",
				"fieldLabelName":"file_md5",
				"fieldType":"string",
				"javaType":"java.lang.String",
				"lastModifyDate":"2023-10-20 15:04:51",
				"lazyFetch":false,
				"mandatory":true,
				"primaryKey":true,
				"propertyName":"fileMd5",
				"recorder":"u0000000",
				"referenceData":"",
				"referenceType":"",
				"scale":0,
				"sensitiveType":"none",
				"tableId":"6q6AniiDSuiWcYU48o0MWA"
			},
			{
				"accessType":"N",
				"autoCreateParam":"",
				"autoCreateRule":"",
				"columnComment":"文件引用次数",
				"columnLength":6,
				"columnName":"file_reference_count",
				"columnOrder":99,
				"columnType":"DECIMAL",
				"fieldLabelName":"file_reference_count",
				"fieldType":"long",
				"javaType":"java.lang.Long",
				"lastModifyDate":"2023-10-20 15:04:51",
				"lazyFetch":false,
				"mandatory":false,
				"primaryKey":false,
				"propertyName":"fileReferenceCount",
				"recorder":"u0000000",
				"referenceData":"",
				"referenceType":"",
				"scale":0,
				"sensitiveType":"none",
				"tableId":"6q6AniiDSuiWcYU48o0MWA"
			},
			{
				"accessType":"N",
				"autoCreateParam":"",
				"autoCreateRule":"",
				"columnComment":"文件大小",
				"columnLength":20,
				"columnName":"file_size",
				"columnOrder":99,
				"columnType":"DECIMAL",
				"fieldLabelName":"file_size",
				"fieldType":"long",
				"javaType":"java.lang.Long",
				"lastModifyDate":"2023-10-20 15:04:51",
				"lazyFetch":false,
				"mandatory":false,
				"primaryKey":false,
				"propertyName":"fileSize",
				"recorder":"u0000000",
				"referenceData":"",
				"referenceType":"",
				"scale":0,
				"sensitiveType":"none",
				"tableId":"6q6AniiDSuiWcYU48o0MWA"
			},
			{
				"accessType":"N",
				"autoCreateParam":"",
				"autoCreateRule":"",
				"columnComment":"文件存储位置",
				"columnLength":200,
				"columnName":"file_store_path",
				"columnOrder":99,
				"columnType":"VARCHAR",
				"fieldLabelName":"file_store_path",
				"fieldType":"string",
				"javaType":"java.lang.String",
				"lastModifyDate":"2023-10-20 15:04:51",
				"lazyFetch":false,
				"mandatory":false,
				"primaryKey":false,
				"propertyName":"fileStorePath",
				"recorder":"u0000000",
				"referenceData":"",
				"referenceType":"",
				"scale":0,
				"sensitiveType":"none",
				"tableId":"6q6AniiDSuiWcYU48o0MWA"
			},
			{
				"accessType":"N",
				"autoCreateParam":"",
				"autoCreateRule":"",
				"columnComment":"是否临时文件",
				"columnLength":1,
				"columnName":"is_temp",
				"columnOrder":99,
				"columnType":"VARCHAR",
				"fieldLabelName":"is_temp",
				"fieldType":"string",
				"javaType":"java.lang.String",
				"lastModifyDate":"2023-10-20 15:04:51",
				"lazyFetch":false,
				"mandatory":false,
				"primaryKey":false,
				"propertyName":"isTemp",
				"recorder":"u0000000",
				"referenceData":"",
				"referenceType":"",
				"scale":0,
				"sensitiveType":"none",
				"tableId":"6q6AniiDSuiWcYU48o0MWA"
			}
		],
		"source":"__request_body",
		"writerType":"merge",
		"saveAsWhole":true,
		"config":[
			{
				"columnName":"is_temp",
				"propertyName":"tempValue + 2"
			},
			{
				"columnName":"file_md5",
				"propertyName":"md5"
			},
			{
				"columnName":"file_size",
				"propertyName":"fileSize"
			},
			{
				"columnName":"create_time",
				"propertyName":"createTime"
			},
			{
				"columnName":"file_store_path",
				"propertyName":"storePath"
			},
			{
				"columnName":"file_reference_count",
				"propertyName":"refCount+1"
			}
		]
	},
	"text":{
		"x":200,
		"y":260,
		"value":"写入关系数据库"
	}
}
```

---

# 数据持久化操作 (PersistenceDBOperation)

## 操作名称
数据持久化操作

## 操作标识
`persistence`

## 功能描述
将数据集中的数据持久化到指定的数据库表中，支持追加、合并、更新等多种写入模式。通过元数据配置实现灵活的字段映射。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| source | String | 否 | 模型名称 | 源数据集名称 |
| databaseName | String | 是 | - | 数据库连接标识 |
| tableLabelName | String | 是 | - | 元数据表标识 |
| writerType | String | 否 | "merge" | 写入模式 |
| config | JSONArray | 是 | - | 字段映射配置 |
| saveAsWhole | String | 否 | "false" | 是否整体提交 |
| result | String | 否 | "__rmdb_writer_result" | 结果标识字段名 |
| resultMsg | String | 否 | "__rmdb_writer_result_msg" | 结果消息字段名 |

### 写入模式说明

| writerType | 说明 |
|------------|------|
| append | 追加模式，直接插入新记录 |
| merge | 合并模式，存在则更新，不存在则插入 |
| update | 更新模式，与merge模式相同 |
| 其他值 | 保存模式，默认行为 |

### 字段映射配置格式
config参数是一个数组，每个元素包含字段映射关系：

```json
[
  {
    "columnName": "数据库字段名",
    "propertyName": "数据集字段名"
  },
  {
    "propertyName": "主键字段名",
    "primaryKey1": "数据库主键字段名"
  }
]
```

## 使用示例

### 基本数据持久化
```json
{
  "source": "userData",
  "databaseName": "mainDB",
  "tableLabelName": "user_info",
  "writerType": "merge",
  "config": [
    {"columnName": "user_id", "propertyName": "userId"},
    {"columnName": "user_name", "propertyName": "userName"},
    {"columnName": "email", "propertyName": "email"}
  ]
}
```

### 追加模式写入
```json
{
  "source": "newRecords",
  "databaseName": "logDB",
  "tableLabelName": "operation_log",
  "writerType": "append",
  "config": [
    {"columnName": "log_id", "propertyName": "logId"},
    {"columnName": "operation", "propertyName": "operation"},
    {"columnName": "create_time", "propertyName": "createTime"}
  ],
  "saveAsWhole": "true"
}
```

### 主键映射配置
```json
{
  "source": "updateData",
  "databaseName": "businessDB",
  "tableLabelName": "order_info",
  "writerType": "update",
  "config": [
    {"propertyName": "orderId", "primaryKey1": "order_id"},
    {"columnName": "order_status", "propertyName": "status"},
    {"columnName": "update_time", "propertyName": "updateTime"}
  ]
}
```

### 批量数据处理
```json
{
  "source": "batchData",
  "databaseName": "dataWarehouse",
  "tableLabelName": "fact_sales",
  "writerType": "merge",
  "config": [
    {"columnName": "sale_id", "propertyName": "saleId"},
    {"columnName": "product_id", "propertyName": "productId"},
    {"columnName": "amount", "propertyName": "amount"},
    {"columnName": "sale_date", "propertyName": "saleDate"}
  ],
  "saveAsWhole": "false",
  "result": "writeResult",
  "resultMsg": "writeMessage"
}
```

## 返回值
- **成功**：返回成功写入的记录数量
- **部分成功**：返回成功数量、错误数量和错误消息
- **失败**：返回错误信息

### 返回数据结构
```json
{
  "code": 0,
  "data": 成功记录数,
  "message": "操作结果消息"
}
```

## 注意事项
1. **元数据依赖**：需要预先配置数据库连接和表元数据信息
2. **字段映射**：config参数必须正确配置数据集字段与数据库字段的映射关系
3. **主键处理**：使用primaryKey1字段标识主键映射，用于merge和update模式
4. **事务处理**：saveAsWhole控制是否作为整体事务提交
5. **错误处理**：支持部分成功场景，会返回成功和失败的记录数量
6. **数据类型**：自动根据元数据进行数据类型转换
7. **批量操作**：支持大批量数据的高效写入
8. **并发安全**：写入操作支持并发访问
9. **权限检查**：会验证数据库连接和表的访问权限
10. **数据验证**：根据元数据约束进行数据验证