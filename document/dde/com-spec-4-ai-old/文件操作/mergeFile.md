## 文件合并

### 接口参数描述

### 示例json 
```json 
{
	"id":"mergeFileQftHYEyA",
	"type":"mergeFile",
	"x":200,
	"y":5040,
	"properties":{
		"id":"mergeFileQftHYEyA",
		"type":"mergeFile",
		"typeName":"文件合并",
		"isSource":true,
		"isBranch":false,
		"processName":"文件合并",
		"exceptionAsError":true,
		"fileType":"pdf",
		"source":"httpWjLaJsGG",
		"fileName":"unionfiles.pdf"
	},
	"text":{
		"x":200,
		"y":5040,
		"value":"文件合并"
	}
}
```

---

# 文件合并操作 (MergeFileOperation)

## 操作名称
文件合并操作

## 操作标识
`mergeFile`

## 功能描述
用于合并多个文件，目前主要支持PDF文件的合并操作。可以将多个PDF文件合并成一个PDF文件。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| source | String | 否 | 模型名称 | 源数据集名称 |
| id | String | 否 | source值 | 目标数据集名称 |
| fileType | String | 否 | "pdf" | 文件类型，目前支持pdf |
| fileName | String | 否 | 自动生成 | 合并后的文件名 |

### 文件类型支持

| fileType | 说明 |
|----------|------|
| pdf | PDF文件合并（目前唯一支持的类型） |

## 使用示例

### 基本PDF合并
```json
{
  "source": "pdfFiles",
  "id": "mergedPdf",
  "fileType": "pdf",
  "fileName": "合并文档.pdf"
}
```

### 使用默认文件名
```json
{
  "source": "pdfFiles",
  "fileType": "pdf"
}
```

### 使用变量文件名
```json
{
  "source": "pdfFiles",
  "fileType": "pdf",
  "fileName": "${documentTitle}_合并.pdf"
}
```

## 返回值
- 成功时返回状态码1，并在指定的数据集中创建合并后的文件
- 如果源数据为空或合并失败，抛出异常

## 注意事项
1. 目前仅支持PDF文件的合并操作
2. 源数据集必须包含有效的文件数据
3. 如果未指定fileName，系统会自动生成格式为"yyyyMMDD_HHmm.pdf"的文件名
4. fileName参数支持变量替换，可以使用表达式语法
5. 合并操作会将多个PDF文件按顺序合并成一个文件
6. 合并后的文件会以FileDataSet的形式存储在目标数据集中
7. 如果源数据集为空或无法获取文件，操作会抛出异常