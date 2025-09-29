## 赋值

### 接口参数描述

### 示例json
```json
{
	"id":"assignmenthdRyyxhE",
	"type":"assignment",
	"x":200,
	"y":2700,
	"properties":{
		"id":"assignmenthdRyyxhE",
		"type":"assignment",
		"typeName":"赋值",
		"isSource":false,
		"isBranch":false,
		"processName":"赋值",
		"exceptionAsError":true,
		"target":"databasetbFqHazY",
		"assignType":"append",
		"source":"metadataQuerysfrpU65L",
		"formula":"formula-value"
	},
	"text":{
		"x":200,
		"y":2700,
		"value":"赋值"
	}
}
```

---

# AssignmentOperation - 赋值操作

## 操作名称
赋值操作

## 操作键值
`assignment`

## 描述
数据赋值操作组件，用于在不同数据集之间进行数据复制、属性设置、追加和合并等操作。

## 参数说明

### 基础参数
- **target** (string): 赋值目标数据集名称
- **source** (string): 数据来源数据集名称
- **assignType** (string): 赋值类型，默认为"assign"
  - `assign`: 直接赋值，完全替换目标数据
  - `property`: 对属性赋值
  - `append`: 追加元素到目标数据集
  - `merge`: 合并属性到目标数据对象
- **formula** (string): 取值表达式，默认为"."表示取全部数据

### 属性赋值参数 (assignType=property)
- **attributeName** (string): 属性名称，支持嵌套属性路径

## 使用示例

### 直接赋值
```json
{
  "target": "targetDataset",
  "source": "sourceDataset",
  "assignType": "assign",
  "formula": "."
}
```

### 属性赋值
```json
{
  "target": "userInfo",
  "source": "loginData",
  "assignType": "property",
  "attributeName": "userName",
  "formula": "loginName"
}
```

### 追加数据
```json
{
  "target": "dataList",
  "source": "newData",
  "assignType": "append",
  "formula": "records"
}
```

### 合并属性
```json
{
  "target": "userProfile",
  "source": "additionalInfo",
  "assignType": "merge",
  "formula": "."
}
```

### 使用复杂表达式
```json
{
  "target": "result",
  "source": "apiResponse",
  "assignType": "assign",
  "formula": "data.items[0]"
}
```

## 返回值
返回目标数据集的记录数量。
- 成功时返回目标数据集中的数据行数
- 失败时返回错误信息

## 特殊功能
- 支持对SESSION数据进行赋值操作
- 支持嵌套属性路径访问
- 自动类型转换和数据格式化
- 支持表达式计算取值
