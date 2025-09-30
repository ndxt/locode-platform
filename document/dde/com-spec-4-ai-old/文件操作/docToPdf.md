## 文档转pdf

### 接口参数描述

### 示例json 
```json 
{
	"id":"docToPdfi1uvM6dK",
	"type":"docToPdf",
	"x":200,
	"y":4760,
	"properties":{
		"id":"docToPdfi1uvM6dK",
		"type":"docToPdf",
		"typeName":"文档转pdf",
		"isSource":true,
		"isBranch":false,
		"processName":"文档转pdf",
		"exceptionAsError":true,
		"source":"__request_file",
		"fileType":"docx"
	},
	"text":{
		"x":200,
		"y":4760,
		"value":"文档转pdf"
	}
}
```

---

# DocToPdfOperation - 文档转PDF操作

## 操作名称
文档转PDF操作

## 操作键值
`docToPdf`

## 描述
将各种格式的文档转换为PDF格式的操作组件，支持Word、Excel、PowerPoint等常见办公文档的转换。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **source** (string): 源文档数据集名称
- **sourceFormat** (string): 源文档格式 (auto/doc/docx/xls/xlsx/ppt/pptx)
- **quality** (string): 转换质量 (high/medium/low)，默认medium

### 转换参数
- **pageRange** (string): 页面范围，如"1-10"或"1,3,5"
- **password** (string): 源文档密码（如果有）
- **watermark** (object): 水印设置
- **permissions** (object): PDF权限设置

### 输出参数
- **fileName** (string): 输出PDF文件名
- **compress** (boolean): 是否压缩，默认true
- **bookmarks** (boolean): 是否保留书签，默认true

## 使用示例

### Word转PDF
```json
{
  "id": "pdfDoc",
  "source": "wordDoc",
  "sourceFormat": "docx",
  "quality": "high",
  "fileName": "转换文档.pdf",
  "compress": true,
  "bookmarks": true
}
```

### Excel转PDF
```json
{
  "id": "pdfSpreadsheet",
  "source": "excelFile",
  "sourceFormat": "xlsx",
  "pageRange": "1-5",
  "quality": "medium",
  "fileName": "表格报告.pdf",
  "watermark": {
    "text": "内部资料",
    "position": "center",
    "opacity": 0.2
  }
}
```

### PowerPoint转PDF
```json
{
  "id": "pdfPresentation",
  "source": "pptFile",
  "sourceFormat": "pptx",
  "quality": "high",
  "fileName": "演示文稿.pdf",
  "permissions": {
    "allowPrint": true,
    "allowCopy": false,
    "allowEdit": false
  }
}
```

### 加密文档转换
```json
{
  "id": "pdfFromEncrypted",
  "source": "encryptedDoc",
  "sourceFormat": "doc",
  "password": "document_password",
  "quality": "medium",
  "fileName": "解密转换.pdf"
}
```

### 批量转换
```json
{
  "id": "batchPdfConversion",
  "source": "documentList",
  "sourceFormat": "auto",
  "quality": "medium",
  "compress": true,
  "watermark": {
    "text": "批量转换",
    "position": "footer",
    "fontSize": 12
  }
}
```

## 水印设置
```json
{
  "watermark": {
    "text": "机密文件",
    "position": "center",
    "fontSize": 14,
    "color": "#FF0000",
    "opacity": 0.3,
    "rotation": -45
  }
}
```

## PDF权限设置
```json
{
  "permissions": {
    "allowPrint": true,
    "allowCopy": false,
    "allowEdit": false,
    "allowAnnotations": true,
    "allowFormFill": true,
    "allowAccessibility": true,
    "allowAssembly": false,
    "allowHighQualityPrint": true
  }
}
```

## 支持的源格式
- **DOC/DOCX**: Microsoft Word文档
- **XLS/XLSX**: Microsoft Excel电子表格
- **PPT/PPTX**: Microsoft PowerPoint演示文稿
- **RTF**: 富文本格式
- **TXT**: 纯文本文件
- **HTML**: 网页文件

## 质量设置
- **high**: 高质量，文件较大，适合打印
- **medium**: 中等质量，平衡文件大小和质量
- **low**: 低质量，文件较小，适合预览

## 返回值
返回转换后的PDF文件数据集，包含：
- **fileName**: PDF文件名
- **fileSize**: 文件大小
- **fileContent**: PDF文件内容
- **pageCount**: 页数
- **convertTime**: 转换耗时

## 错误处理
- 不支持的文件格式
- 文档密码错误
- 文档损坏无法读取
- 转换过程中的错误
- 内存不足错误

## 性能优化
- 支持大文档分页转换
- 内存使用优化
- 并发转换支持
- 临时文件清理

## 注意事项
- 转换质量影响文件大小
- 加密文档需要正确密码
- 某些特殊格式可能不完全兼容
- 大文档转换可能需要较长时间