## 数据字典

### 接口参数描述

### 示例json 
```json 
{
	"id":"dictionarytI0dTtdc",
	"type":"dictionary",
	"x":200,
	"y":5400,
	"properties":{
		"id":"dictionarytI0dTtdc",
		"type":"dictionary",
		"typeName":"数据字典",
		"isSource":true,
		"isBranch":false,
		"processName":"数据字典",
		"exceptionAsError":true,
		"catalog":"dataCatalog",
		"asTree":true,
		"startCode":"extraCode"
	},
	"text":{
		"x":200,
		"y":5400,
		"value":"数据字典"
	}
}
```

---

# DataDictionaryOperation - 数据字典操作

## 操作名称
数据字典操作

## 操作键值
`dictionary`

## 描述
数据字典查询和操作组件，用于获取系统中的数据字典信息，支持字典数据的查询、缓存和转换。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称
- **catalogCode** (string): 字典类别代码
- **fieldCode** (string): 字典字段代码
- **extraCondition** (object): 额外查询条件

### 查询参数
- **includeSubItems** (boolean): 是否包含子项，默认为true
- **orderByCode** (boolean): 是否按代码排序，默认为true
- **lang** (string): 语言代码，用于多语言支持

## 使用示例

### 查询基本数据字典
```json
{
  "id": "statusDict",
  "catalogCode": "USER_STATUS",
  "includeSubItems": true,
  "orderByCode": true
}
```

### 查询带条件的字典
```json
{
  "id": "regionDict",
  "catalogCode": "REGION",
  "extraCondition": {
    "parentCode": "CHINA",
    "isValid": "T"
  },
  "orderByCode": true
}
```

### 查询多语言字典
```json
{
  "id": "multiLangDict",
  "catalogCode": "COUNTRY",
  "lang": "en",
  "includeSubItems": false
}
```

### 查询字段字典
```json
{
  "id": "fieldDict",
  "catalogCode": "TABLE_FIELDS",
  "fieldCode": "USER_INFO",
  "extraCondition": {
    "isRequired": "T"
  }
}
```

## 返回值
返回字典数据集，包含以下字段：
- **code**: 字典代码
- **value**: 字典值
- **name**: 字典名称
- **desc**: 字典描述
- **orderNo**: 排序号
- **parentCode**: 父级代码
- **isValid**: 是否有效
- **createTime**: 创建时间
- **updateTime**: 更新时间

## 常用字典类别
- **USER_STATUS**: 用户状态
- **UNIT_TYPE**: 机构类型
- **ROLE_TYPE**: 角色类型
- **DATA_TYPE**: 数据类型
- **REGION**: 地区信息
- **INDUSTRY**: 行业分类
- **EDUCATION**: 学历信息

## 特殊功能
- 支持层级字典查询
- 自动缓存字典数据
- 支持多语言字典
- 支持动态条件过滤
- 提供字典值转换功能

## 性能优化
- 字典数据会被缓存以提高查询性能
- 支持增量更新机制
- 提供批量查询接口