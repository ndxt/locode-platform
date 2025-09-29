## ftp 下载

### 接口参数描述

### 示例json 
```json 
{
	"id":"ftpDownload9ZAQYhBR",
	"type":"ftpDownload",
	"x":200,
	"y":3740,
	"properties":{
		"id":"ftpDownload9ZAQYhBR",
		"type":"ftpDownload",
		"typeName":"ftp 下载",
		"isSource":true,
		"isBranch":false,
		"processName":"ftp 下载",
		"exceptionAsError":true,
		"filePath":"/app/doc/opt",
		"fileName":"newFileNameLabel",
		"isCheck":true,
		"fileName2":"newFileNameLabel"
	},
	"text":{
		"x":200,
		"y":3740,
		"value":"ftp 下载"
	}
}
```

---

# FtpDownloadOperation - FTP下载操作

## 操作名称
FTP下载操作

## 操作键值
`ftpDownload`

## 描述
从FTP服务器下载指定文件的操作组件。支持通过配置的FTP服务连接信息，下载指定路径和文件名的文件到数据集中。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，用于存储下载的文件
- **ftpService** (string): FTP服务配置ID，从元数据管理中获取
- **filePath** (string): 文件路径，默认为根目录"/"
- **fileName** (string): 要下载的文件名

### FTP服务配置参数
FTP服务需要在元数据管理中预先配置，包含以下信息：
- **host**: FTP服务器地址
- **port**: FTP服务器端口
- **username**: 用户名
- **password**: 密码
- **pathEncoding**: 路径编码格式（可选）

## 使用示例

### 基本下载示例
```json
{
  "id": "downloadedFile",
  "ftpService": "ftp001",
  "filePath": "/data/files",
  "fileName": "document.pdf"
}
```

### 使用表达式动态指定文件
```json
{
  "id": "downloadedFile",
  "ftpService": "ftp001",
  "filePath": "${model.targetPath}",
  "fileName": "${model.targetFile}"
}
```

### 下载根目录文件
```json
{
  "id": "downloadedFile",
  "ftpService": "ftp001",
  "filePath": "/",
  "fileName": "config.xml"
}
```

## 返回值
返回下载操作的结果状态。
- 成功时返回1（表示成功下载1个文件）
- 失败时返回错误信息

## 生成的数据集结构
下载成功后，在指定数据集中包含以下字段：
- **fileName**: 文件名
- **fileSize**: 文件大小（字节数）
- **fileContent**: 文件内容（ByteArrayOutputStream对象）
- **changeDir**: 是否成功切换到目标目录

## 注意事项
1. 需要预先在元数据管理中配置FTP服务信息
2. 支持通过pathEncoding参数处理中文路径和文件名
3. filePath和fileName支持使用表达式动态获取值
4. 下载的文件内容存储在内存中，适用于中小型文件
5. 确保FTP服务器连接正常且具有读取权限