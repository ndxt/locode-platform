## 元数据查询

### 接口参数描述

### 示例json 
```json 
{
	"id":"metadataQuerysfrpU65L",
	"type":"metadataQuery",
	"x":200,
	"y":420,
	"properties":{
		"id":"metadataQuerysfrpU65L",
		"type":"metadataQuery",
		"typeName":"元数据查询",
		"isSource":true,
		"isBranch":false,
		"processName":"元数据查询",
		"exceptionAsError":true,
		"desensitize":true,
		"withChildrenDeep":1,
		"isReturnPageInfo":true,
		"appendRequest":true,
		"databaseName":"M5jRUEX2SamSy9YYsdWW_g",
		"tableId":"AkClMKDgRZi2vN6ckFsVPg",
		"queryType":1,
		"sourceType":"paramSource",
		"source":"__last_return"
	},
	"text":{
		"x":200,
		"y":420,
		"value":"元数据查询"
	}
}
```

---

# 元数据查询操作 (MetadataQueryOperation)

## 操作名称
元数据查询操作

## 操作标识
`metadataQuery`

## 功能描述
专门用于元数据表的查询操作，支持分页查询列表和查看单个对象详情。包含数据权限控制和数据脱敏功能。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 是 | - | 目标数据集名称 |
| tableId | String | 是 | - | 元数据表ID |
| queryType | Integer | 是 | - | 查询类型：1-查询列表，2-查看对象 |
| sourceType | String | 否 | "dataSet" | 参数来源类型 |
| source | String | 否 | "requestData" | 源数据集名称 |
| parameterList | JSONArray | 否 | - | 自定义参数列表 |
| desensitize | Boolean | 否 | false | 是否启用数据脱敏 |
| withChildrenDeep | Integer | 否 | 1 | 级联查询深度（仅queryType=2时有效） |
| isReturnPageInfo | Boolean | 否 | false | 是否返回分页信息（仅queryType=1时有效） |
| pageNo | Integer | 否 | - | 页码（在参数数据中） |
| pageSize | Integer | 否 | - | 页大小（在参数数据中） |

### 查询类型说明

| queryType | 操作 | 说明 |
|-----------|------|------|
| 1 | 查询列表 | 分页查询多条记录，支持数据权限过滤 |
| 2 | 查看对象 | 查询单个对象详情，支持级联查询 |

## 使用示例

### 分页查询列表（返回分页信息）
```json
{
  "id": "userList",
  "tableId": "user_info",
  "queryType": 1,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "userName", "value": "${searchName}"},
    {"key": "pageNo", "value": "1"},
    {"key": "pageSize", "value": "10"}
  ],
  "isReturnPageInfo": true,
  "desensitize": true
}
```

### 查询列表（仅返回数据）
```json
{
  "id": "userList",
  "tableId": "user_info",
  "queryType": 1,
  "sourceType": "dataSet",
  "source": "queryParams",
  "isReturnPageInfo": false
}
```

### 查看单个对象详情
```json
{
  "id": "userDetail",
  "tableId": "user_info",
  "queryType": 2,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "userId", "value": "${selectedUserId}"}
  ],
  "withChildrenDeep": 2,
  "desensitize": true
}
```

### 使用数据集参数查询
```json
{
  "id": "queryResult",
  "tableId": "order_info",
  "queryType": 1,
  "sourceType": "dataSet",
  "source": "searchConditions"
}
```

## 返回值
- **查询列表（isReturnPageInfo=true）**：返回包含分页信息的PageQueryResult对象
- **查询列表（isReturnPageInfo=false）**：返回纯数据数组
- **查看对象**：返回单个对象的详细信息
- **操作结果**：返回查询到的记录数量

## 注意事项
1. **数据权限**：查询列表时会自动应用用户的数据权限过滤规则
2. **数据脱敏**：当desensitize=true时，会根据元数据表配置进行数据脱敏
3. **分页查询**：pageNo和pageSize参数需要在查询参数中提供，不是操作配置参数
4. **级联查询**：queryType=2时支持通过withChildrenDeep控制级联查询深度
5. **参数来源**：支持customSource（自定义参数）和dataSet（数据集参数）两种方式
6. **顶级单位**：权限过滤时会自动获取用户的顶级单位信息
7. **表别名**：权限过滤时使用空字符串作为表别名
8. **错误处理**：queryType参数错误时返回相应错误信息