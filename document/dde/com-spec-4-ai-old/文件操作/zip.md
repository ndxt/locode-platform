## 压缩与解压

### 接口参数描述

### 示例json 
```json 
{
	"id":"zipqIRbc4QL",
	"type":"zip",
	"x":200,
	"y":4960,
	"properties":{
		"id":"zipqIRbc4QL",
		"type":"zip",
		"typeName":"压缩与解压",
		"isSource":true,
		"isBranch":false,
		"processName":"压缩与解压",
		"exceptionAsError":true,
		"readType":"allAsMap",
		"optType":"zip",
		"source":"__request_file",
		"fileName":"zipFile.rar"
	},
	"text":{
		"x":200,
		"y":4960,
		"value":"压缩与解压"
	}
}
```

---

# 压缩解压操作 (ZipUnzipOperation)

## 操作名称
压缩解压操作

## 操作标识
`zip`

## 功能描述
对文件进行压缩和解压操作。支持将多个文件压缩为ZIP包，或将ZIP包解压为多个文件。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| source | String | 否 | 模型名称 | 源数据集名称 |
| id | String | 否 | source值 | 目标数据集名称 |
| optType | String | 否 | "zip" | 操作类型：zip-压缩，unzip-解压 |
| fileName | String | 否 | 自动生成 | 压缩包文件名，支持表达式 |

### 操作类型说明

| optType | 说明 |
|---------|------|
| zip | 压缩多个文件为ZIP包 |
| unzip | 解压ZIP包为多个文件 |

## 使用示例

### 压缩文件
```json
{
  "source": "fileList",
  "id": "zipFile",
  "optType": "zip",
  "fileName": "文档包.zip"
}
```

### 解压文件
```json
{
  "source": "zipData",
  "id": "extractedFiles",
  "optType": "unzip"
}
```

### 使用表达式文件名压缩
```json
{
  "source": "documentFiles",
  "id": "compressedDocs",
  "optType": "zip",
  "fileName": "${projectName}_文档_${F:currentDate:yyyyMMdd}.zip"
}
```

### 批量文件压缩
```json
{
  "source": "uploadedFiles",
  "id": "archiveFile",
  "optType": "zip",
  "fileName": "批量上传文件"
}
```

## 压缩操作详解

### 输入数据格式
压缩操作需要源数据集包含文件信息，支持以下格式：

**单个文件**：
```json
{
  "fileName": "document.pdf",
  "fileSize": 1024000,
  "fileContent": "文件输入流"
}
```

**多个文件数组**：
```json
[
  {
    "fileName": "file1.txt",
    "fileSize": 1024,
    "fileContent": "文件1内容"
  },
  {
    "fileName": "file2.pdf",
    "fileSize": 2048,
    "fileContent": "文件2内容"
  }
]
```

### 压缩结果
压缩操作返回一个ZIP文件的FileDataSet：

```json
{
  "fileName": "archive.zip",
  "fileSize": 3072,
  "fileContent": "ZIP文件流"
}
```

## 解压操作详解

### 输入数据格式
解压操作需要源数据集包含ZIP文件：

```json
{
  "fileName": "archive.zip",
  "fileSize": 3072,
  "fileContent": "ZIP文件输入流"
}
```

### 解压结果
解压操作返回文件列表数组：

```json
[
  {
    "fileName": "file1.txt",
    "fileSize": 1024,
    "fileContent": "解压后的文件1内容"
  },
  {
    "fileName": "file2.pdf",
    "fileSize": 2048,
    "fileContent": "解压后的文件2内容"
  }
]
```

## 文件名处理
- **压缩文件名**：fileName参数支持表达式语法
- **自动生成**：未指定时使用"yyyyMMDD_HHmm.zip"格式
- **扩展名处理**：压缩时自动添加.zip扩展名
- **中文支持**：正确处理中文文件名

## 临时目录
解压操作会使用系统配置的临时目录：
- 目录位置：`{appHome}/temp`
- 自动创建：如果目录不存在会自动创建
- 文件清理：解压后的临时文件会被适当管理

## 返回值
- **压缩操作**：返回状态码1，压缩包保存到目标数据集
- **解压操作**：返回解压文件数量，文件列表保存到目标数据集

## 错误处理
常见错误情况：

1. **文件数据为空**：压缩时没有找到有效文件
2. **ZIP格式错误**：解压时ZIP文件损坏或格式不正确
3. **临时目录错误**：无法创建或访问临时目录
4. **内存不足**：处理大文件时内存溢出

## 使用场景

### 文档归档
```json
{
  "source": "monthlyReports",
  "id": "reportArchive",
  "optType": "zip",
  "fileName": "${year}年${month}月报告归档.zip"
}
```

### 批量下载
```json
{
  "source": "selectedFiles",
  "id": "downloadPackage",
  "optType": "zip",
  "fileName": "批量下载_${F:currentTime:HHmmss}.zip"
}
```

### 文件分发
```json
{
  "source": "distributionPackage",
  "id": "extractedContent",
  "optType": "unzip"
}
```

## 注意事项
1. **数据源要求**：源数据集必须包含有效的文件数据
2. **内存使用**：大文件处理时注意内存消耗
3. **文件格式**：仅支持标准ZIP格式
4. **路径处理**：解压时保持文件的目录结构
5. **编码格式**：正确处理文件名的中文编码
6. **临时空间**：确保有足够的临时磁盘空间
7. **并发安全**：支持多线程并发操作
8. **文件权限**：确保有足够的文件读写权限
9. **大小限制**：注意系统对文件大小的限制
10. **安全性**：解压时防止路径穿越攻击