## 第三方调用

### 接口参数描述

### 示例json 
```json 
{
	"id":"httpWjLaJsGG",
	"type":"http",
	"x":200,
	"y":1220,
	"properties":{
		"id":"httpWjLaJsGG",
		"type":"http",
		"typeName":"第三方调用",
		"isSource":true,
		"isBranch":false,
		"processName":"第三方调用",
		"exceptionAsError":true,
		"autoUnpack":true,
		"timeout":300000,
		"requestType":"multipart",
		"fileContent":"",
		"databaseId":"TOvL42kDSZmwGX8kEnXwZg",
		"requestMode":"POST",
		"httpUrl":"/post/data/id1",
		"fileFieldName":"file",
		"source":"__request_body",
		"requestBody":"{\n  hello : \"@word\"\n}",
		"inheritParameter":true,
		"inheritHeader":true,
		"parameterList":[
			{
				"urlname":"reqParam",
				"urlValue":"paramValue"
			}
		],
		"inheritCookie":true,
		"headList":[
			{
				"headName":"headerName",
				"headValue":"headValue"
			}
		],
		"cookieList":[
			{
				"cookieName":"cookieName",
				"cookieValue":"cookieValue"
			}
		]
	},
	"text":{
		"x":200,
		"y":1220,
		"value":"第三方调用"
	}
}
```

---

# HttpServiceOperation - HTTP服务操作

## 操作名称
HTTP服务操作

## 操作键值
`http`

## 描述
HTTP服务调用操作组件，用于调用REST API、Web服务和HTTP接口，支持各种HTTP方法和数据格式。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **url** (string): 请求URL，必填
- **method** (string): HTTP方法，默认GET
  - GET、POST、PUT、DELETE、PATCH、HEAD、OPTIONS
- **requestType** (string): 请求类型，默认json
  - json、form、multipart、xml、text

### 请求参数
- **headers** (object): 请求头
- **params** (object): URL参数
- **body** (object): 请求体数据
- **timeout** (int): 超时时间（毫秒），默认30000
- **retryCount** (int): 重试次数，默认0

### 认证参数
- **auth** (object): 认证信息
  - type: 认证类型 (basic/bearer/oauth2/apikey)
  - username/password: 基础认证
  - token: 令牌认证
  - apiKey: API密钥

### 响应处理
- **responseType** (string): 响应类型，默认auto
  - auto、json、xml、text、binary
- **dataPath** (string): 数据提取路径，如"data.items"
- **errorPath** (string): 错误信息路径

## 使用示例

### GET请求查询数据
```json
{
  "id": "apiResponse",
  "url": "https://api.example.com/users",
  "method": "GET",
  "headers": {
    "Content-Type": "application/json",
    "Authorization": "Bearer token123"
  },
  "params": {
    "page": 1,
    "size": 20,
    "status": "active"
  },
  "dataPath": "data.users"
}
```

### POST请求提交数据
```json
{
  "id": "createResult",
  "url": "https://api.example.com/users",
  "method": "POST",
  "requestType": "json",
  "headers": {
    "Content-Type": "application/json",
    "Authorization": "Bearer token123"
  },
  "body": {
    "name": "张三",
    "email": "zhangsan@example.com",
    "department": "IT"
  }
}
```

### 表单数据提交
```json
{
  "id": "formSubmit",
  "url": "https://api.example.com/upload",
  "method": "POST",
  "requestType": "form",
  "body": {
    "title": "测试文档",
    "description": "文档描述",
    "file": "@file:document.pdf"
  }
}
```

### 文件上传
```json
{
  "id": "uploadResult",
  "url": "https://api.example.com/files",
  "method": "POST",
  "requestType": "multipart",
  "body": {
    "file": "@dataset:fileData",
    "metadata": {
      "title": "上传文件",
      "tags": ["document", "important"]
    }
  }
}
```

### 带重试的请求
```json
{
  "id": "reliableRequest",
  "url": "https://unstable-api.example.com/data",
  "method": "GET",
  "timeout": 10000,
  "retryCount": 3,
  "retryDelay": 1000,
  "auth": {
    "type": "basic",
    "username": "api_user",
    "password": "api_pass"
  }
}
```

### OAuth2认证请求
```json
{
  "id": "oauth2Request",
  "url": "https://secure-api.example.com/protected",
  "method": "GET",
  "auth": {
    "type": "oauth2",
    "tokenUrl": "https://auth.example.com/token",
    "clientId": "client123",
    "clientSecret": "secret456",
    "scope": "read write"
  }
}
```

## 认证类型

### Basic认证
```json
{
  "auth": {
    "type": "basic",
    "username": "user",
    "password": "pass"
  }
}
```

### Bearer Token
```json
{
  "auth": {
    "type": "bearer",
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

### API Key
```json
{
  "auth": {
    "type": "apikey",
    "key": "X-API-Key",
    "value": "your-api-key"
  }
}
```

## 请求体格式

### JSON格式
```json
{
  "requestType": "json",
  "body": {
    "name": "value",
    "nested": {
      "field": "value"
    }
  }
}
```

### XML格式
```json
{
  "requestType": "xml",
  "body": "<user><name>张三</name><email>zhangsan@example.com</email></user>"
}
```

### 表单格式
```json
{
  "requestType": "form",
  "body": {
    "field1": "value1",
    "field2": "value2"
  }
}
```

## 响应处理
- **自动类型检测**: 根据Content-Type自动解析
- **JSON解析**: 自动解析JSON响应
- **XML解析**: 支持XML响应解析
- **二进制数据**: 支持文件下载
- **错误处理**: 自动处理HTTP错误状态

## 数据提取
使用JSONPath表达式提取响应数据：
- `data.items`: 提取data对象中的items数组
- `results[*].name`: 提取results数组中所有对象的name字段
- `$.data`: 提取根级data字段

## 返回值
返回HTTP请求的响应数据：
- **响应数据**: 解析后的响应内容
- **状态码**: HTTP状态码
- **响应头**: 响应头信息
- **耗时**: 请求耗时

## 错误处理
- **连接超时**: 网络连接超时
- **读取超时**: 数据读取超时
- **4xx错误**: 客户端错误
- **5xx错误**: 服务器错误
- **网络异常**: 网络不可达

## 性能优化
- 连接池管理
- 请求缓存
- 压缩传输
- 并发控制
- 超时设置