## 元数据操作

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
| 0 | 新建 | 向元数据表新增数据记录 |
| 1 | 修改 | 更新元数据表中的数据记录 |
| 2 | 删除 | 删除元数据表中的数据记录 |
| 3 | 查询 | 查询元数据表中的数据记录 |
| 4 | 查看 | 查看元数据表中的单条数据记录 |
| 5 | 批量删除 | 批量删除元数据表中的数据记录 |
| 6 | 合并 | 合并元数据表中的数据记录 |

## 使用示例

### 新建元数据记录
```json
{
  "id": "newRecord",
  "tableLabelName": "user_info",
  "templateType": 0,
  "sourceType": "dataSet",
  "source": "userData"
}
```

### 查询元数据记录
```json
{
  "id": "queryResult",
  "tableLabelName": "user_info",
  "templateType": 3,
  "pageNo": 1,
  "pageSize": 20
}
```

### 修改元数据记录
```json
{
  "id": "updateResult",
  "tableLabelName": "user_info",
  "templateType": 1,
  "sourceType": "dataSet",
  "source": "updateData"
}
```

### 删除元数据记录
```json
{
  "id": "deleteResult",
  "tableLabelName": "user_info",
  "templateType": 2,
  "sourceType": "customSource",
  "parameterList": [
    {"key": "userId", "value": "12345"}
  ]
}
```

## 权限控制
- 支持行级数据权限控制
- 支持字段级权限控制
- 支持操作权限验证

## 级联操作
- 支持关联表级联查询
- 支持级联删除
- 可控制级联深度

## 返回值
根据操作类型返回不同结果：
- **新建**: 返回新建记录的主键
- **修改**: 返回影响的记录数
- **删除**: 返回删除的记录数
- **查询**: 返回查询结果数据集
- **查看**: 返回单条记录详情