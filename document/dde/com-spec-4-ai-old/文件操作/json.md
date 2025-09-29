## 读取对象文件

### 接口参数描述

### 示例json 
```json 
{
	"id":"json18Xi4mf3",
	"type":"json",
	"x":200,
	"y":3820,
	"properties":{
		"id":"json18Xi4mf3",
		"type":"json",
		"typeName":"读取对象文件",
		"isSource":true,
		"isBranch":false,
		"processName":"读取对象文件",
		"exceptionAsError":true,
		"source":"__request_file",
		"fileContent":"fileContent",
		"isCheck":true,
		"fileType":"xml"
	},
	"text":{
		"x":200,
		"y":3820,
		"value":"读取对象文件"
	}
}
```

---

# 读取对象文件操作 (ReadObjectFileOperation)

## 操作名称
读取对象文件操作

## 操作标识
`json`

## 功能描述
从文件中读取结构化对象数据（JSON或XML格式），并转换为数据集。支持JSON和XML两种文件格式的解析。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| source | String | 否 | 模型名称 | 源数据集名称（包含对象文件） |
| id | String | 否 | source值 | 目标数据集名称 |
| fileType | String | 否 | "json" | 文件类型：json或xml |

### 文件类型说明

| fileType | 说明 |
|----------|------|
| json | JSON格式文件，直接解析为对象 |
| xml | XML格式文件，转换为JSON对象后解析 |

## 使用示例

### 读取JSON文件
```json
{
  "source": "jsonFile",
  "id": "jsonData",
  "fileType": "json"
}
```

### 读取XML文件
```json
{
  "source": "xmlFile",
  "id": "xmlData",
  "fileType": "xml"
}
```

### 默认JSON处理
```json
{
  "source": "objectFile",
  "id": "parsedData"
}
```

### 处理配置文件
```json
{
  "source": "configFile",
  "id": "configuration",
  "fileType": "json"
}
```

## 返回值
返回解析后的数据记录数量，解析的对象数据保存到指定的目标数据集中。

### 解析后的数据结构
根据文件内容，可能返回：

**单个对象**：
```json
{
  "key1": "value1",
  "key2": "value2",
  "nested": {
    "subkey": "subvalue"
  }
}
```

**对象数组**：
```json
[
  {"id": 1, "name": "张三"},
  {"id": 2, "name": "李四"}
]
```

**复杂嵌套结构**：
```json
{
  "metadata": {
    "version": "1.0",
    "created": "2024-01-01"
  },
  "data": [
    {"item": "value1"},
    {"item": "value2"}
  ]
}
```

## 文件来源处理
操作会从源数据集中获取对象文件，支持以下方式：

1. **直接文件数据集**：源数据集本身就是FileDataSet
2. **包含文件字段的数据集**：数据集中包含文件信息字段
3. **文件引用**：通过文件ID引用外部文件

## JSON文件示例
```json
{
  "users": [
    {
      "id": 1,
      "name": "张三",
      "email": "zhang@example.com",
      "roles": ["admin", "user"]
    },
    {
      "id": 2,
      "name": "李四",
      "email": "li@example.com",
      "roles": ["user"]
    }
  ],
  "pagination": {
    "total": 2,
    "pageSize": 10
  }
}
```

## XML文件示例
```xml
<?xml version="1.0" encoding="UTF-8"?>
<root>
  <users>
    <user>
      <id>1</id>
      <name>张三</name>
      <email>zhang@example.com</email>
    </user>
    <user>
      <id>2</id>
      <name>李四</name>
      <email>li@example.com</email>
    </user>
  </users>
</root>
```

## 注意事项
1. **数据源要求**：源数据集必须存在且包含有效的文件数据
2. **文件格式**：仅支持标准的JSON和XML格式
3. **编码处理**：自动处理文件编码，建议使用UTF-8编码
4. **内存使用**：大文件会完全加载到内存中，注意内存消耗
5. **JSON解析**：使用FastJSON进行JSON解析，支持标准JSON语法
6. **XML转换**：XML文件会先转换为JSON格式再解析
7. **空文件处理**：空文件或空内容会返回null对象
8. **错误处理**：文件不存在或格式错误时会返回相应错误信息
9. **嵌套结构**：支持任意深度的嵌套对象和数组
10. **数据类型**：保持原始数据类型（字符串、数字、布尔值等）