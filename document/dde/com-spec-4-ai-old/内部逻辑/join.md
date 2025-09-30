## 左右连接

### 接口参数描述

### 示例json 
```json 
{
	"id":"joina4LkhZP6",
	"type":"join",
	"x":200,
	"y":1900,
	"properties":{
		"id":"joina4LkhZP6",
		"type":"join",
		"typeName":"左右连接",
		"isSource":true,
		"isBranch":false,
		"processName":"左右连接",
		"exceptionAsError":true,
		"source1":"databasetbFqHazY",
		"source2":"redisReadYBMQzsMM",
		"operation":"leftAppend",
		"configfield":[
			{
				"primaryKey1":"fileCategory",
				"primaryKey2":"fileCat"
			},
			{
				"primaryKey1":"fileCount",
				"primaryKey2":"count"
			}
		]
	},
	"text":{
		"x":200,
		"y":1900,
		"value":"左右连接"
	}
}
```

---

# JoinDataOperation - 数据连接操作

## 操作名称
数据连接操作

## 操作键值
`join`

## 描述
连接两个数据集的操作组件。支持多种连接类型，包括内连接、左连接、右连接、外连接和追加连接，根据指定的主键字段进行数据关联。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **source1** (string): 第一个数据集名称（主数据集）
- **source2** (string): 第二个数据集名称（从数据集）
- **operation** (string): 连接类型，默认为"join"
  - `join`: 内连接（INNER JOIN）
  - `leftjoin`: 左连接（LEFT JOIN）
  - `rightjoin`: 右连接（RIGHT JOIN）
  - `outjoin`: 外连接（FULL OUTER JOIN）
  - `append`: 追加连接（LEFT APPEND）

### 连接字段配置
- **configfield** (array): 连接字段映射配置
  - **primaryKey1** (string): 第一个数据集中的主键字段
  - **primaryKey2** (string): 第二个数据集中对应的主键字段

## 使用示例

### 内连接示例
```json
{
  "id": "joinedData",
  "source1": "employees",
  "source2": "departments",
  "operation": "join",
  "configfield": [
    {
      "primaryKey1": "deptId",
      "primaryKey2": "id"
    }
  ]
}
```

### 左连接示例
```json
{
  "id": "employeeWithDept",
  "source1": "employees",
  "source2": "departments",
  "operation": "leftjoin",
  "configfield": [
    {
      "primaryKey1": "deptId",
      "primaryKey2": "deptCode"
    }
  ]
}
```

### 多字段连接
```json
{
  "id": "complexJoin",
  "source1": "orders",
  "source2": "orderDetails",
  "operation": "join",
  "configfield": [
    {
      "primaryKey1": "orderId",
      "primaryKey2": "orderNo"
    },
    {
      "primaryKey1": "customerId",
      "primaryKey2": "clientId"
    }
  ]
}
```

### 追加连接示例
```json
{
  "id": "appendedData",
  "source1": "mainData",
  "source2": "supplementData",
  "operation": "append",
  "configfield": [
    {
      "primaryKey1": "id",
      "primaryKey2": "refId"
    }
  ]
}
```

## 连接类型说明

### 内连接 (join)
只返回两个数据集中都有匹配记录的行。

### 左连接 (leftjoin)
返回左数据集的所有记录，以及右数据集中匹配的记录。

### 右连接 (rightjoin)
返回右数据集的所有记录，以及左数据集中匹配的记录。

### 外连接 (outjoin)
返回两个数据集的所有记录，无论是否匹配。

### 追加连接 (append)
将右数据集的字段追加到左数据集中，基于主键匹配。

## 返回值
返回连接操作的结果。
- 成功时返回连接后数据集的记录数量
- 如果连接失败或结果为空，返回0
- 失败时返回错误信息

## 数据处理逻辑
1. **字段映射**: 根据configfield配置建立字段对应关系
2. **记录匹配**: 基于主键字段值进行匹配
3. **结果生成**: 根据连接类型生成最终数据集
4. **字段合并**: 合并两个数据集的字段（重名字段处理策略根据连接类型而定）

## 使用场景
- **主外键关联**: 订单表与客户表的关联
- **数据补充**: 为主表补充详细信息
- **报表统计**: 多表联合查询
- **数据整合**: 不同来源数据的合并

## 注意事项
1. 两个源数据集都必须存在
2. 连接字段在对应数据集中必须存在
3. 支持多字段组合主键连接
4. 不同连接类型的结果数量和字段结构可能不同
5. 连接操作的性能与数据集大小相关
6. 主键字段值的比较是精确匹配
7. 追加连接与其他连接类型的处理逻辑不同