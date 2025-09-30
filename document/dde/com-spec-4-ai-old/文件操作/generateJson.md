## 生成对象文件

### 接口参数描述

### 示例json 
```json 
{
	"id":"generateJsongkJFubKC",
	"type":"generateJson",
	"x":200,
	"y":3900,
	"properties":{
		"id":"generateJsongkJFubKC",
		"type":"generateJson",
		"typeName":"生成对象文件",
		"isSource":true,
		"isBranch":false,
		"processName":"生成对象文件",
		"exceptionAsError":true,
		"source":"metadataQuerysfrpU65L",
		"addTypeAttr":true,
		"fieldAsKey":true,
		"fileName":"object.json",
		"fileType":"json"
	},
	"text":{
		"x":200,
		"y":3900,
		"value":"生成对象文件"
	}
}
```

---

# 生成对象文件操作 (WriteObjectFileOperation)

## 操作名称
生成对象文件操作

## 操作标识
`generateJson`

## 功能描述
将数据集转换为JSON或XML格式的文件。支持自定义文件名和XML特定配置参数。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| source | String | 否 | 模型名称 | 源数据集名称 |
| id | String | 否 | source值 | 目标数据集名称 |
| fileType | String | 否 | "json" | 文件类型：json或xml |
| fileName | String | 否 | 自动生成 | 文件名，支持表达式 |

### XML专用参数

| 参数名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| rootName | String | "object" | XML根元素名称 |
| addTypeAttr | Boolean | true | 是否添加类型属性 |
| fieldAsKey | Boolean | true | 字段作为键名 |

### 文件类型说明

| fileType | 说明 |
|----------|------|
| json | JSON格式文件 |
| xml | XML格式文件 |

## 使用示例

### 生成JSON文件
```json
{
  "source": "userData",
  "id": "jsonFile",
  "fileType": "json",
  "fileName": "用户数据.json"
}
```

### 生成XML文件
```json
{
  "source": "configData",
  "id": "xmlFile",
  "fileType": "xml",
  "fileName": "配置文件.xml",
  "rootName": "configuration",
  "addTypeAttr": false,
  "fieldAsKey": true
}
```

### 使用表达式文件名
```json
{
  "source": "reportData",
  "id": "reportFile",
  "fileType": "json",
  "fileName": "${reportTitle}_${F:currentDate:yyyyMMdd}.json"
}
```

### 基本XML生成
```json
{
  "source": "xmlData",
  "id": "xmlOutput",
  "fileType": "xml",
  "rootName": "root"
}
```

## 数据转换示例

### 源数据格式
```json
{
  "users": [
    {
      "id": 1,
      "name": "张三",
      "email": "zhang@example.com"
    },
    {
      "id": 2,
      "name": "李四",
      "email": "li@example.com"
    }
  ],
  "total": 2
}
```

### JSON输出
```json
{
  "users": [
    {
      "id": 1,
      "name": "张三",
      "email": "zhang@example.com"
    },
    {
      "id": 2,
      "name": "李四",
      "email": "li@example.com"
    }
  ],
  "total": 2
}
```

### XML输出（默认配置）
```xml
<?xml version="1.0" encoding="UTF-8"?>
<object>
  <users>
    <item id="1">
      <name>张三</name>
      <email>zhang@example.com</email>
    </item>
    <item id="2">
      <name>李四</name>
      <email>li@example.com</email>
    </item>
  </users>
  <total>2</total>
</object>
```

### XML输出（自定义根元素）
```xml
<?xml version="1.0" encoding="UTF-8"?>
<userList>
  <users>
    <item id="1">
      <name>张三</name>
      <email>zhang@example.com</email>
    </item>
    <item id="2">
      <name>李四</name>
      <email>li@example.com</email>
    </item>
  </users>
  <total>2</total>
</userList>
```

## 数据类型处理

### 字符串数据
如果源数据是字符串，直接作为文件内容输出。

### 字节数组
如果源数据是byte[]，直接作为二进制内容输出。

### 对象数据
如果源数据是对象，转换为JSON或XML格式。

## 文件名处理
- **表达式支持**：fileName参数支持表达式语法
- **自动生成**：未指定时使用"yyyyMMDD_HHmm.文件类型"格式
- **扩展名处理**：自动添加相应的文件扩展名

## XML配置说明

### addTypeAttr参数
- **true**：在XML元素中添加数据类型属性
- **false**：不添加类型属性，生成更简洁的XML

### fieldAsKey参数
- **true**：对象字段作为XML元素名
- **false**：使用通用的item元素名

## 返回值
返回生成文件的大小，文件内容会保存为FileDataSet到指定的目标数据集中。

## 注意事项
1. **数据源要求**：源数据集必须存在且包含有效数据
2. **编码格式**：默认使用UTF-8编码
3. **内存使用**：大数据量时注意内存消耗
4. **JSON格式**：使用FastJSON进行序列化，支持复杂对象结构
5. **XML格式**：使用自定义XML转换器，支持各种数据类型
6. **文件扩展名**：会根据fileType自动添加相应扩展名
7. **特殊字符**：XML格式会正确处理特殊字符转义
8. **数组处理**：JSON和XML都能正确处理数组结构
9. **嵌套对象**：支持任意深度的嵌套对象转换
10. **表达式计算**：fileName中的表达式会在生成前计算