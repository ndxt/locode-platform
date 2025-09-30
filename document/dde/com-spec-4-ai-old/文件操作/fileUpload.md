## 文件上传

### 接口参数描述

### 示例json 
```json 
{
	"id":"fileUploadjdj1GPMw",
	"type":"fileUpload",
	"x":200,
	"y":3460,
	"properties":{
		"id":"fileUploadjdj1GPMw",
		"type":"fileUpload",
		"typeName":"文件上传",
		"isSource":true,
		"isBranch":false,
		"processName":"文件上传",
		"exceptionAsError":true,
		"source":"__request_file",
		"fileName":"fileName\r\n",
		"fileContent":"fileCountent",
		"isCheck1":true,
		"isCheck2":true
	},
	"text":{
		"x":200,
		"y":3460,
		"value":"文件上传"
	}
}
```

---

# FileUploadOperation - 文件上传操作

## 操作名称
文件上传操作

## 操作键值
`fileUpload`

## 描述
文件上传操作组件，用于将本地文件或数据集中的文件上传到文件服务器或指定位置。

## 参数说明

### 基础参数
- **source** (string): 源文件数据集名称，必填
- **uploadPath** (string): 上传路径
- **fileName** (string): 上传文件名，可覆盖原文件名
- **overwrite** (boolean): 是否覆盖同名文件，默认false

### 上传配置
- **chunkSize** (int): 分块大小（字节），默认1048576（1MB）
- **timeout** (int): 超时时间（毫秒），默认60000
- **retryCount** (int): 重试次数，默认3
- **compress** (boolean): 是否压缩，默认false

### 验证参数
- **maxFileSize** (long): 最大文件大小限制
- **allowedTypes** (array): 允许的文件类型
- **virusCheck** (boolean): 是否进行病毒检查，默认false

## 使用示例

### 基本文件上传
```json
{
  "source": "localFile",
  "uploadPath": "/uploads/documents/",
  "fileName": "document.pdf",
  "overwrite": true
}
```

### 批量文件上传
```json
{
  "source": "fileList",
  "uploadPath": "/uploads/batch/",
  "overwrite": false,
  "maxFileSize": 10485760,
  "allowedTypes": [".pdf", ".doc", ".docx", ".xls", ".xlsx"]
}
```

### 分块上传大文件
```json
{
  "source": "largeFile",
  "uploadPath": "/uploads/large/",
  "fileName": "large_dataset.zip",
  "chunkSize": 5242880,
  "timeout": 300000,
  "retryCount": 5,
  "compress": true
}
```

### 带验证的安全上传
```json
{
  "source": "secureFile",
  "uploadPath": "/secure/uploads/",
  "maxFileSize": 52428800,
  "allowedTypes": [".pdf", ".jpg", ".png"],
  "virusCheck": true,
  "encrypt": true,
  "permissions": {
    "read": ["admin", "user"],
    "write": ["admin"]
  }
}
```

### FTP上传
```json
{
  "source": "dataFile",
  "ftpConfig": {
    "host": "ftp.example.com",
    "port": 21,
    "username": "ftpuser",
    "password": "ftppass",
    "passive": true,
    "binary": true
  },
  "remotePath": "/remote/uploads/",
  "fileName": "data.csv"
}
```

## 上传配置选项
```json
{
  "uploadConfig": {
    "autoCreatePath": true,
    "preserveStructure": true,
    "generateThumbnail": true,
    "watermark": {
      "enabled": true,
      "text": "Confidential",
      "position": "bottom-right"
    },
    "metadata": {
      "author": "system",
      "department": "IT",
      "classification": "internal"
    }
  }
}
```

## 支持的上传方式
- **本地文件系统**: 上传到本地目录
- **文件服务器**: 上传到内部文件管理系统
- **FTP/SFTP**: 上传到FTP服务器
- **云存储**: 上传到云存储服务
- **HTTP上传**: 通过HTTP协议上传

## 文件类型验证
```json
{
  "fileValidation": {
    "allowedMimeTypes": [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "text/plain"
    ],
    "blockedExtensions": [".exe", ".bat", ".sh"],
    "maxFileSize": 104857600,
    "scanVirus": true,
    "checkIntegrity": true
  }
}
```

## 返回值
返回上传结果信息：
- **fileId**: 上传后的文件ID
- **filePath**: 文件存储路径
- **fileName**: 实际文件名
- **fileSize**: 文件大小
- **uploadTime**: 上传耗时
- **checksum**: 文件校验和
- **status**: 上传状态

## 错误处理
- **413**: 文件过大
- **415**: 不支持的文件类型
- **507**: 存储空间不足
- **409**: 文件已存在（且不允许覆盖）
- **408**: 上传超时
- **500**: 服务器错误

## 性能优化
- 分块并发上传
- 断点续传
- 压缩传输
- 缓存机制
- 负载均衡

## 安全措施
- 文件类型检查
- 病毒扫描
- 权限验证
- 加密传输
- 审计日志

## 监控功能
- 上传进度跟踪
- 成功率统计
- 性能监控
- 存储使用情况
- 错误分析