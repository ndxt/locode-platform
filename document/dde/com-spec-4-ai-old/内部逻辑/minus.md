## 差集

### 接口参数描述

### 示例json 
```json 
{
	"id":"minuswdRjKSVP",
	"type":"minus",
	"x":200,
	"y":2100,
	"properties":{
		"id":"minuswdRjKSVP",
		"type":"minus",
		"typeName":"差集",
		"isSource":true,
		"isBranch":false,
		"processName":"差集",
		"exceptionAsError":true,
		"mainDataSet":"databasetbFqHazY",
		"slaveDataSet":"metadataQuerysfrpU65L",
		"primaryFields":[
			{
				"mainField":"fileCategory",
				"slaveField":"accessUsercode"
			},
			{
				"mainField":"fileCount",
				"slaveField":"libraryId"
			}
		]
	},
	"text":{
		"x":200,
		"y":2100,
		"value":"差集"
	}
}
```

---

# 数据集差集操作 (MinusDataSetOperation)

## 操作名称
数据集差集操作

## 操作标识
`minus`

## 功能描述
计算两个数据集的差集，返回在主数据集中存在但在从数据集中不存在的记录。通过指定主键字段进行比较。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| id | String | 是 | 目标数据集名称 |
| mainDataSet | String | 是 | 主数据集名称 |
| slaveDataSet | String | 是 | 从数据集名称 |
| primaryFields | JSONArray | 是 | 主键字段映射列表 |

### primaryFields数组格式
```json
[
  {"mainField": "主数据集字段名", "slaveField": "从数据集字段名"},
  {"mainField": "id", "slaveField": "userId"}
]
```

## 使用示例

### 基本差集操作
```json
{
  "id": "diffResult",
  "mainDataSet": "allUsers",
  "slaveDataSet": "activeUsers",
  "primaryFields": [
    {"mainField": "userId", "slaveField": "userId"}
  ]
}
```

### 多字段主键差集
```json
{
  "id": "complexDiff",
  "mainDataSet": "allOrders",
  "slaveDataSet": "processedOrders",
  "primaryFields": [
    {"mainField": "orderId", "slaveField": "orderId"},
    {"mainField": "customerId", "slaveField": "customerId"}
  ]
}
```

### 不同字段名映射
```json
{
  "id": "mappedDiff",
  "mainDataSet": "products",
  "slaveDataSet": "soldItems",
  "primaryFields": [
    {"mainField": "productCode", "slaveField": "itemCode"}
  ]
}
```

## 返回值
返回差集结果的记录数量，差集数据保存到指定的目标数据集中。

## 注意事项
1. **差集逻辑**：返回在mainDataSet中存在但在slaveDataSet中不存在的记录
2. **主键比较**：通过primaryFields指定的字段进行记录匹配
3. **字段映射**：支持主从数据集字段名不同的映射关系
4. **多字段支持**：支持复合主键的差集操作
5. **数据完整性**：结果数据集包含主数据集中未匹配记录的完整字段
6. **空结果处理**：如果没有差集记录，返回空数据集
7. **性能考虑**：大数据集操作时需要注意内存使用情况