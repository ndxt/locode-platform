# 元数据操作 (MetadataOperation)

## 操作名称
元数据操作

## 操作标识
`metadata`

## 功能描述
用于对元数据表进行完整的CRUD操作，包括新建、修改、删除、查询、查看、批量删除和合并等操作。支持级联操作和数据权限控制。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| id | String | 是 | 目标数据集名称 |
| tableLabelName | String | 是 | 元数据表标识名称 |
| templateType | Integer | 是 | 操作类型 |
| sourceType | String | 否 | 参数来源类型："customSource"或"dataSet" |
| source | String | 部分 | 源数据集名称（当sourceType为dataSet时） |
| parameterList | JSONArray | 部分 | 自定义参数列表（当sourceType为customSource时） |
| withChildrenDeep | Integer | 否 | 级联深度，默认为1 |
| pageNo | Integer | 否 | 页码（查询操作时） |
| pageSize | Integer | 否 | 页大小（查询操作时） |
| closePage | Object | 否 | 关闭分页（查询操作时） |

### 操作类型说明

| templateType | 操作 | 说明 |
|--------------|------|------|
| 1 | 新建 | 创建新的元数据记录 |
| 2 | 修改 | 更新现有元数据记录 |
| 3 | 删除 | 删除元数据记录 |
| 4 | 查询 | 分页查询元数据记录（已废弃） |
| 5 | 查看 | 获取单个元数据记录详情（已废弃） |
| 9 | 批量删除 | 批量删除多条记录 |
| 11 | 合并 | 合并元数据记录 |

### 参数来源类型

| sourceType | 说明 |
|------------|------|
| customSource | 使用自定义参数列表 |
| dataSet | 使用数据集作为参数来源 |

## 使用示例

### 新建元数据记录
```json
{
  "id": "newRecord",
  "tableLabelName": "user_info",
  "templateType": 1,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "userName", "value": "${userName}"},
    {"key": "userCode", "value": "${userCode}"},
    {"key": "email", "value": "${email}"}
  ],
  "withChildrenDeep": 1
}
```

### 修改元数据记录
```json
{
  "id": "updateResult",
  "tableLabelName": "user_info",
  "templateType": 2,
  "sourceType": "dataSet",
  "source": "userData",
  "withChildrenDeep": 1
}
```

### 删除元数据记录
```json
{
  "id": "deleteResult",
  "tableLabelName": "user_info",
  "templateType": 3,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "id", "value": "123"}
  ]
}
```

### 分页查询（已废弃）
```json
{
  "id": "queryResult",
  "tableLabelName": "user_info",
  "templateType": 4,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "pageNo", "value": "1"},
    {"key": "pageSize", "value": "10"},
    {"key": "userName", "value": "${searchName}"}
  ]
}
```

### 批量删除
```json
{
  "id": "batchDeleteResult",
  "tableLabelName": "user_info",
  "templateType": 9,
  "sourceType": "dataSet",
  "source": "deleteList",
  "withChildrenDeep": 1
}
```

### 合并记录
```json
{
  "id": "mergeResult",
  "tableLabelName": "user_info",
  "templateType": 11,
  "sourceType": "dataSet",
  "source": "mergeData",
  "withChildrenDeep": 1
}
```

## 返回值
- **新建操作**：返回新建记录的数量和数据
- **修改操作**：返回更新记录的数量
- **删除操作**：返回删除记录的数量
- **查询操作**：返回查询结果（带分页信息或纯数据）
- **查看操作**：返回单条记录详情
- **批量删除**：返回删除记录的数量
- **合并操作**：返回合并操作影响的记录数量

## 注意事项
1. **权限控制**：查询操作会自动应用数据权限过滤
2. **级联操作**：通过withChildrenDeep参数控制级联操作深度
3. **参数转换**：支持变量表达式转换，可以使用${variable}语法
4. **废弃功能**：templateType为4和5的查询、查看操作已废弃，建议使用专门的查询操作
5. **批量操作**：批量删除时必须使用dataSet作为参数来源
6. **分页查询**：支持pageNo、pageSize参数进行分页，closePage参数可关闭分页
7. **会话数据**：修改和合并操作会自动添加当前用户的会话数据
8. **URL参数**：自定义参数会自动合并URL请求参数