## 元数据更新

### 接口参数描述

### 示例json 
```json 
{
	"id":"metadataUpdatekILzNehl",
	"type":"metadataUpdate",
	"x":200,
	"y":500,
	"properties":{
		"id":"metadataUpdatekILzNehl",
		"type":"metadataUpdate",
		"typeName":"元数据更新",
		"isSource":true,
		"isBranch":false,
		"processName":"元数据更新",
		"exceptionAsError":true,
		"withChildrenDeep":3,
		"appendRequest":false,
		"databaseName":"M5jRUEX2SamSy9YYsdWW_g",
		"tableLabelName":[
			
		],
		"tableId":"XOGCPf6GTICvuexZi_cTHw",
		"updateType":5,
		"batchOpt":true,
		"sourceType":"paramSource",
		"source":"__request_params"
	},
	"text":{
		"x":200,
		"y":500,
		"value":"元数据更新"
	}
}
```

---

# 元数据更新操作 (MetadataUpdateOperation)

## 操作名称
元数据更新操作

## 操作标识
`metadataUpdate`

## 功能描述
专门用于元数据表的更新操作，支持新建、修改、删除、合并、逻辑删除和带版本更新等多种操作类型。包含数据权限验证和批量操作功能。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 是 | - | 目标数据集名称 |
| tableId | String | 是 | - | 元数据表ID |
| updateType | Integer | 是 | - | 更新操作类型 |
| batchOpt | Boolean | 否 | false | 是否批量操作 |
| sourceType | String | 否 | "dataSet" | 参数来源类型 |
| source | String | 否 | "requestData" | 源数据集名称 |
| parameterList | JSONArray | 否 | - | 自定义参数列表（非批量时） |
| withChildrenDeep | Integer | 否 | 1 | 级联操作深度 |

### 更新操作类型说明

| updateType | 操作 | 说明 |
|------------|------|------|
| 1 | 新建 | 创建新的元数据记录 |
| 2 | 修改 | 更新现有元数据记录 |
| 3 | 删除 | 物理删除元数据记录 |
| 4 | 合并 | 合并元数据记录（存在则更新，不存在则创建） |
| 5 | 逻辑删除 | 软删除元数据记录 |
| 6 | 带版本更新 | 带乐观锁版本控制的更新 |

### 批量操作说明

| batchOpt | 说明 |
|----------|------|
| false | 单条记录操作，使用参数构建单个对象 |
| true | 批量操作，从源数据集获取多条记录 |

## 使用示例

### 新建单条记录
```json
{
  "id": "newUser",
  "tableId": "user_info",
  "updateType": 1,
  "batchOpt": false,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "userName", "value": "${userName}"},
    {"key": "userCode", "value": "${userCode}"},
    {"key": "email", "value": "${email}"}
  ],
  "withChildrenDeep": 1
}
```

### 批量新建记录
```json
{
  "id": "batchNewUsers",
  "tableId": "user_info",
  "updateType": 1,
  "batchOpt": true,
  "sourceType": "dataSet",
  "source": "newUserList",
  "withChildrenDeep": 1
}
```

### 修改记录
```json
{
  "id": "updateResult",
  "tableId": "user_info",
  "updateType": 2,
  "sourceType": "dataSet",
  "source": "updateData",
  "withChildrenDeep": 1
}
```

### 删除记录
```json
{
  "id": "deleteResult",
  "tableId": "user_info",
  "updateType": 3,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "userId", "value": "${targetUserId}"}
  ]
}
```

### 合并记录
```json
{
  "id": "mergeResult",
  "tableId": "user_info",
  "updateType": 4,
  "batchOpt": true,
  "sourceType": "dataSet",
  "source": "mergeData",
  "withChildrenDeep": 2
}
```

### 逻辑删除
```json
{
  "id": "softDeleteResult",
  "tableId": "user_info",
  "updateType": 5,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "userId", "value": "${targetUserId}"}
  ]
}
```

### 带版本更新
```json
{
  "id": "versionUpdateResult",
  "tableId": "user_info",
  "updateType": 6,
  "sourceType": "dataSet",
  "source": "updateDataWithVersion"
}
```

## 返回值
返回操作影响的记录数量，操作成功的数据会保存到指定的数据集中。

## 注意事项
1. **数据权限验证**：所有更新操作都会进行数据权限检查，不允许操作超出权限范围的数据
2. **批量操作支持**：通过batchOpt参数控制是单条还是批量操作
3. **级联操作**：通过withChildrenDeep控制级联操作的深度
4. **会话数据**：除删除操作外，其他操作都会自动添加当前用户的会话数据
5. **版本控制**：updateType=6支持乐观锁版本控制，防止并发修改冲突
6. **逻辑删除**：updateType=5执行软删除，不会物理删除数据
7. **权限过滤**：基于用户的数据权限规则进行操作验证
8. **错误处理**：权限验证失败时会抛出相应异常
9. **顶级单位**：权限验证时会自动获取用户的顶级单位信息
10. **参数灵活性**：支持自定义参数和数据集参数两种方式