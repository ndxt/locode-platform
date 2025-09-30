## 生成csv文件

### 接口参数描述

### 示例json 
```json 
{
	"id":"generateCsvPbLebK5w",
	"type":"generateCsv",
	"x":200,
	"y":4100,
	"properties":{
		"id":"generateCsvPbLebK5w",
		"type":"generateCsv",
		"typeName":"生成csv文件",
		"isSource":true,
		"isBranch":false,
		"processName":"生成csv文件",
		"exceptionAsError":true,
		"source":"__request_file",
		"firstRowAsHeader":true,
		"fileName":"csvfileData"
	},
	"text":{
		"x":200,
		"y":4100,
		"value":"生成csv文件"
	}
}
```

---

# 生成CSV操作 (WriteCsvOperation)

## 操作名称
生成CSV操作

## 操作标识
`generateCsv`

## 功能描述
将数据集中的数据转换为CSV格式文件。支持自定义文件名和CSV格式参数。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| source | String | 否 | 模型名称 | 源数据集名称 |
| id | String | 否 | source值 | 目标数据集名称 |
| fileName | String | 否 | 自动生成 | CSV文件名，支持表达式 |

### CSV格式参数
这些参数会传递给CsvDataSet进行格式化：

| 参数名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| encoding | String | UTF-8 | 文件编码格式 |
| delimiter | String | , | 字段分隔符 |
| includeHeader | Boolean | true | 是否包含表头 |
| quote | String | " | 字段引用符 |

## 使用示例

### 基本CSV生成
```json
{
  "source": "userData",
  "id": "csvFile",
  "fileName": "用户数据导出"
}
```

### 自定义文件名
```json
{
  "source": "reportData",
  "id": "csvExport",
  "fileName": "${reportTitle}_${F:currentDate:yyyyMMdd}"
}
```

### 指定编码格式
```json
{
  "source": "chineseData",
  "id": "csvFile",
  "fileName": "中文数据.csv",
  "encoding": "GBK"
}
```

### 自定义分隔符
```json
{
  "source": "tabData",
  "id": "tsvFile",
  "fileName": "tab分隔数据",
  "delimiter": "\t"
}
```

### 不包含表头
```json
{
  "source": "rawData",
  "id": "csvFile",
  "fileName": "原始数据",
  "includeHeader": false
}
```

### 分号分隔格式
```json
{
  "source": "europeanData",
  "id": "csvFile",
  "fileName": "欧洲格式数据",
  "delimiter": ";",
  "encoding": "ISO-8859-1"
}
```

## 返回值
返回源数据集的记录数量，生成的CSV文件会保存为FileDataSet到指定的目标数据集中。

## 数据转换示例

### 源数据格式
```json
[
  {
    "id": 1,
    "name": "张三",
    "age": 30,
    "email": "zhang@example.com"
  },
  {
    "id": 2,
    "name": "李四",
    "age": 25,
    "email": "li@example.com"
  }
]
```

### 生成的CSV内容
```csv
id,name,age,email
1,张三,30,zhang@example.com
2,李四,25,li@example.com
```

### 包含特殊字符的数据
```json
[
  {
    "product": "高级产品",
    "description": "这是一个\"特殊\"产品",
    "price": "1,299.99"
  }
]
```

### 对应的CSV输出
```csv
product,description,price
高级产品,"这是一个""特殊""产品","1,299.99"
```

## 文件名处理
- **表达式支持**：fileName参数支持表达式语法，可以使用变量引用
- **自动生成**：如果未指定fileName，使用"yyyyMMDD_HHmm.csv"格式生成
- **扩展名处理**：自动添加.csv扩展名（如果文件名没有的话）
- **特殊字符**：文件名中的特殊字符会被正确处理

## 编码格式支持

| 编码格式 | 适用场景 |
|----------|----------|
| UTF-8 | 通用格式，支持多语言 |
| GBK | 中文Windows系统 |
| ISO-8859-1 | 西欧语言 |
| UTF-16 | Unicode格式 |

## 注意事项
1. **数据源要求**：源数据集必须存在且包含有效数据
2. **内存使用**：大数据集会完全加载到内存中生成CSV
3. **字符编码**：选择合适的编码格式以确保字符正确显示
4. **特殊字符处理**：包含分隔符或引号的字段会被自动引用
5. **表头生成**：表头使用数据集中第一条记录的字段名
6. **空值处理**：空值会被输出为空字符串
7. **数据类型**：所有数据都会被转换为字符串格式
8. **文件大小**：注意生成文件的大小，避免内存溢出
9. **分隔符选择**：确保分隔符不与数据内容冲突
10. **兼容性**：不同系统对CSV格式的支持可能有差异