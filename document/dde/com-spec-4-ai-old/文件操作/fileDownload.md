## 文件下载

### 接口参数描述

### 示例json 
```json 
{
	"id":"fileDownloadx8YnMFaX",
	"type":"fileDownload",
	"x":200,
	"y":3560,
	"properties":{
		"id":"fileDownloadx8YnMFaX",
		"type":"fileDownload",
		"typeName":"文件下载",
		"isSource":true,
		"isBranch":false,
		"processName":"文件下载",
		"exceptionAsError":true,
		"source":"__request_params",
		"fileName":"newFileNameLabel",
		"fileName2":"newFileNameLabel",
		"fileId":"fileId",
		"isCheck":true
	},
	"text":{
		"x":200,
		"y":3560,
		"value":"文件下载"
	}
}
```

---

# FileDownloadOperation - 文件下载操作

## 操作名称
文件下载操作

## 操作键值
`fileDownload`

## 描述
文件下载操作组件，用于从文件服务器或URL下载文件到本地数据集中。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **fileId** (string): 文件ID（从文件服务器下载）
- **url** (string): 文件URL地址
- **fileName** (string): 指定下载文件名

### 下载参数
- **headers** (object): HTTP请求头
- **timeout** (int): 超时时间（毫秒），默认30000
- **retryCount** (int): 重试次数，默认3
- **bufferSize** (int): 缓冲区大小，默认8192

### 验证参数
- **checkSize** (boolean): 是否检查文件大小，默认true
- **expectedSize** (long): 期望文件大小
- **checksum** (string): 文件校验和
- **checksumType** (string): 校验和类型 (MD5/SHA1/SHA256)

## 使用示例

### 从文件服务器下载
```json
{
  "id": "downloadedFile",
  "fileId": "FILE_123456789",
  "fileName": "report.pdf",
  "checkSize": true
}
```

### 从URL下载文件
```json
{
  "id": "webFile",
  "url": "https://example.com/files/document.pdf",
  "fileName": "document.pdf",
  "headers": {
    "User-Agent": "DDE-FileDownloader/1.0",
    "Authorization": "Bearer token123"
  },
  "timeout": 60000,
  "retryCount": 5
}
```

### 带校验的下载
```json
{
  "id": "secureDownload",
  "url": "https://secure.example.com/file.zip",
  "fileName": "secure_file.zip",
  "expectedSize": 1024000,
  "checksum": "d41d8cd98f00b204e9800998ecf8427e",
  "checksumType": "MD5",
  "headers": {
    "Authorization": "Bearer secure_token"
  }
}
```

### 批量下载
```json
{
  "id": "batchDownload",
  "downloadList": [
    {
      "fileId": "FILE_001",
      "fileName": "file1.pdf"
    },
    {
      "url": "https://example.com/file2.doc",
      "fileName": "file2.doc"
    },
    {
      "url": "https://example.com/file3.xls",
      "fileName": "file3.xls"
    }
  ],
  "concurrent": 3,
  "timeout": 45000
}
```

### FTP下载
```json
{
  "id": "ftpDownload",
  "ftpConfig": {
    "host": "ftp.example.com",
    "port": 21,
    "username": "ftpuser",
    "password": "ftppass",
    "passive": true
  },
  "remotePath": "/uploads/data.csv",
  "fileName": "downloaded_data.csv"
}
```

## 支持的协议
- **HTTP/HTTPS**: 网络文件下载
- **FTP/FTPS**: FTP服务器下载
- **FILE**: 本地文件系统
- **文件服务器**: 内部文件管理系统

## 下载配置
```json
{
  "downloadConfig": {
    "maxFileSize": 104857600,
    "allowedExtensions": [".pdf", ".doc", ".xls", ".zip"],
    "virusCheck": true,
    "autoUnzip": false,
    "preserveStructure": true
  }
}
```

## 返回值
返回下载的文件数据集，包含：
- **fileName**: 文件名
- **fileSize**: 文件大小
- **fileContent**: 文件内容（二进制）
- **mimeType**: MIME类型
- **downloadTime**: 下载耗时
- **checksum**: 文件校验和

## 错误处理
- **404**: 文件不存在
- **403**: 权限不足
- **408**: 下载超时
- **413**: 文件过大
- **500**: 服务器错误
- **网络异常**: 连接失败

## 性能优化
- 并发下载控制
- 断点续传支持
- 分块下载大文件
- 压缩传输
- 缓存机制

## 安全考虑
- 文件类型验证
- 文件大小限制
- 病毒扫描
- 来源验证
- 传输加密

## 监控和日志
- 下载进度跟踪
- 错误率统计
- 性能监控
- 审计日志