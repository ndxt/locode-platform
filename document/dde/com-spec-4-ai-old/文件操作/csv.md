## 读取csv文件

### 接口参数描述

### 示例json 
```json 
{
	"id":"csvVx7CgWPy",
	"type":"csv",
	"x":200,
	"y":4000,
	"properties":{
		"id":"csvVx7CgWPy",
		"type":"csv",
		"typeName":"读取csv文件",
		"isSource":true,
		"isBranch":false,
		"processName":"读取csv文件",
		"exceptionAsError":true,
		"source":"__request_file",
		"fileContent":"fileContent",
		"firstRowAsHeader":true,
		"isCheck":true,
		"charsetType":"utf-8"
	},
	"text":{
		"x":200,
		"y":4000,
		"value":"读取csv文件"
	}
}
```

---

# 读取CSV操作 (ReadCsvOperation)

## 操作名称
读取CSV操作

## 操作标识
`csv`

## 功能描述
从CSV文件中读取数据并转换为数据集。支持从文件数据集中获取CSV文件流并解析为结构化数据。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| source | String | 否 | 模型名称 | 源数据集名称（包含CSV文件） |
| id | String | 否 | source值 | 目标数据集名称 |

### CSV解析参数
这些参数会传递给CsvDataSet进行解析配置：

| 参数名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| encoding | String | UTF-8 | 文件编码格式 |
| delimiter | String | , | 字段分隔符 |
| hasHeader | Boolean | true | 是否包含表头 |
| skipLines | Integer | 0 | 跳过的行数 |

## 使用示例

### 基本CSV读取
```json
{
  "source": "csvFile",
  "id": "csvData"
}
```

### 指定编码格式
```json
{
  "source": "csvFile",
  "id": "csvData",
  "encoding": "GBK"
}
```

### 自定义分隔符
```json
{
  "source": "tsvFile",
  "id": "tsvData",
  "delimiter": "\t",
  "hasHeader": true
}
```

### 跳过标题行
```json
{
  "source": "csvFile",
  "id": "csvData",
  "hasHeader": false,
  "skipLines": 2
}
```

### 处理分号分隔的文件
```json
{
  "source": "semicolonFile",
  "id": "parsedData",
  "delimiter": ";",
  "encoding": "ISO-8859-1"
}
```

## 返回值
返回解析后的数据记录数量，解析的数据保存到指定的目标数据集中。

### 解析后的数据结构
CSV数据会被解析为Map<String, Object>的列表结构：

```json
[
  {
    "column1": "value1",
    "column2": "value2",
    "column3": "value3"
  },
  {
    "column1": "value4",
    "column2": "value5",
    "column3": "value6"
  }
]
```

## 文件来源处理
操作会从源数据集中获取CSV文件，支持以下方式：

1. **直接文件数据集**：源数据集本身就是FileDataSet
2. **包含文件字段的数据集**：数据集中包含文件信息字段
3. **文件引用**：通过文件ID引用外部文件

## 注意事项
1. **数据源要求**：源数据集必须存在且包含有效的CSV文件数据
2. **文件格式**：仅支持标准的CSV格式文件
3. **编码处理**：默认使用UTF-8编码，其他编码需显式指定
4. **内存使用**：大文件会完全加载到内存中，注意内存消耗
5. **分隔符识别**：需要正确指定分隔符，否则解析会失败
6. **表头处理**：hasHeader参数决定是否将第一行作为列名
7. **数据类型**：所有数据都会被解析为字符串类型
8. **错误处理**：文件不存在或格式错误时会返回相应错误信息
9. **空行处理**：空行会被自动跳过
10. **特殊字符**：包含特殊字符的字段会被正确处理