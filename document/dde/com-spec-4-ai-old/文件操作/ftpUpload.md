## ftp 上传

### 接口参数描述

### 示例json 
```json 
{
	"id":"ftpUploadMoqAOlsd",
	"type":"ftpUpload",
	"x":200,
	"y":3640,
	"properties":{
		"id":"ftpUploadMoqAOlsd",
		"type":"ftpUpload",
		"typeName":"ftp 上传",
		"isSource":true,
		"isBranch":false,
		"processName":"ftp 上传",
		"exceptionAsError":true,
		"fileName":"fileName",
		"fileContent":"fileCountent",
		"filePath":"/user/doc",
		"source":"__request_params",
		"isCheck1":true,
		"isCheck2":true,
		"isCheck3":true
	},
	"text":{
		"x":200,
		"y":3640,
		"value":"ftp 上传"
	}
}
```

---

# FtpUploadOperation - FTP上传操作

## 操作名称
FTP上传操作

## 操作键值
`ftpUpload`

## 描述
将文件上传到FTP服务器的操作组件。支持将数据集中的文件上传到指定的FTP服务器路径。

## 参数说明

### 基础参数
- **source** (string): 源数据集名称，包含要上传的文件，默认为当前模型名称
- **ftpService** (string): FTP服务配置ID，从元数据管理中获取
- **filePath** (string): 目标文件路径，默认为根目录"/"

### 文件参数
- **fileName** (string): 文件名（如果数据集中没有指定）
- **fieldName** (string): 文件字段名（从数据集中获取文件）

### FTP服务配置参数
FTP服务需要在元数据管理中预先配置，包含以下信息：
- **host**: FTP服务器地址
- **port**: FTP服务器端口
- **username**: 用户名
- **password**: 密码

## 使用示例

### 基本上传示例
```json
{
  "source": "fileDataset",
  "ftpService": "ftp001",
  "filePath": "/upload/documents",
  "fileName": "report.pdf"
}
```

### 使用表达式动态指定路径
```json
{
  "source": "fileDataset",
  "ftpService": "ftp001",
  "filePath": "${model.uploadPath}",
  "fieldName": "fileContent"
}
```

### 上传到根目录
```json
{
  "source": "fileDataset",
  "ftpService": "ftp001",
  "filePath": "/",
  "fileName": "config.xml"
}
```

## 返回值
返回上传操作的结果状态。
- 成功时返回1（表示成功上传1个文件）
- 失败时返回错误信息

## 数据集要求
源数据集应包含文件信息，可以是：
1. **FileDataSet**: 包含文件名和文件输入流
2. **普通数据集**: 包含文件相关字段（通过fieldName指定）

## 注意事项
1. 需要预先在元数据管理中配置FTP服务信息
2. 确保FTP服务器连接正常且具有写入权限
3. filePath支持使用表达式动态获取值
4. 如果目标目录不存在，上传可能失败
5. 上传过程中会自动切换到指定目录
6. 源数据集必须存在，否则返回数据源未找到错误