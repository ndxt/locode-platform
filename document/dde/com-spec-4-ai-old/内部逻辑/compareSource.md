## 数据对比

### 接口参数描述

### 示例json 
```json 
{
	"id":"compareSourcePyiUqMFB",
	"type":"compareSource",
	"x":200,
	"y":2200,
	"properties":{
		"id":"compareSourcePyiUqMFB",
		"type":"compareSource",
		"typeName":"数据对比",
		"isSource":true,
		"isBranch":false,
		"processName":"数据对比，一般用于记录日志",
		"exceptionAsError":true,
		"oldSource":"metadataQuerysfrpU65L",
		"newSource":"databasetbFqHazY"
	},
	"text":{
		"x":200,
		"y":2200,
		"value":"数据对比，一般用于记录日志"
	}
}
```

---

# 对象比较操作 (ObjectCompareOperation)

## 操作名称
对象比较操作

## 操作标识
`compareSource`

## 功能描述
比较两个数据对象的差异，生成字段级别的变更记录。用于追踪数据变更历史或实现数据审计功能。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| id | String | 是 | 目标数据集名称 |
| oldSource | String | 是 | 原始数据源名称 |
| newSource | String | 是 | 新数据源名称 |

## 使用示例

### 基本对象比较
```json
{
  "id": "changeLog",
  "oldSource": "originalUser",
  "newSource": "updatedUser"
}
```

### 数据审计场景
```json
{
  "id": "auditTrail",
  "oldSource": "beforeUpdate",
  "newSource": "afterUpdate"
}
```

## 返回值
返回比较结果的变更记录数量，变更详情保存到指定的目标数据集中。

### 变更记录格式
每个变更记录包含以下字段：

| 字段名 | 说明 |
|--------|------|
| fieldName | 发生变更的字段名 |
| oldValue | 原始值（仅在修改或删除时存在） |
| newValue | 新值（仅在新增或修改时存在） |

### 变更类型识别
- **新增字段**：仅包含fieldName和newValue
- **修改字段**：包含fieldName、oldValue和newValue
- **删除字段**：仅包含fieldName和oldValue

## 使用示例结果

### 输入数据
原始对象（oldSource）：
```json
{
  "name": "张三",
  "age": 25,
  "email": "zhang@example.com"
}
```

更新对象（newSource）：
```json
{
  "name": "张三",
  "age": 26,
  "email": "zhang@newmail.com",
  "phone": "13800138000"
}
```

### 输出结果
```json
[
  {
    "fieldName": "age",
    "oldValue": 25,
    "newValue": 26
  },
  {
    "fieldName": "email",
    "oldValue": "zhang@example.com",
    "newValue": "zhang@newmail.com"
  },
  {
    "fieldName": "phone",
    "newValue": "13800138000"
  }
]
```

## 注意事项
1. **数据源要求**：两个数据源都必须存在且各自只能包含一条记录
2. **空对象处理**：支持原始对象为空的情况，所有新对象字段都视为新增
3. **字段比较**：使用GeneralAlgorithm.compareTwoObject进行值比较
4. **完整比较**：会比较两个对象的所有字段，包括新增和删除的字段
5. **数据类型**：支持各种数据类型的比较
6. **错误处理**：如果数据源不符合要求（为空或记录数不为1）会返回错误
7. **应用场景**：适用于数据变更追踪、审计日志、版本控制等场景