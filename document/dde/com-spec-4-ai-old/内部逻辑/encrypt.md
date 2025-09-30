## 加密

### 接口参数描述

### 示例json 
```json 
{
	"id":"encrypt3hahHVEQ",
	"type":"encrypt",
	"x":200,
	"y":3100,
	"properties":{
		"id":"encrypt3hahHVEQ",
		"type":"encrypt",
		"typeName":"加密",
		"isSource":true,
		"isBranch":false,
		"processName":"加密",
		"exceptionAsError":true,
		"encryptData":"field",
		"algorithm":"SM4_CBC",
		"encodeType":"base64",
		"source":"__request_file",
		"fieldName":"fieldName",
		"encryptFieldName":"secFieldName",
		"password":"密码长度必须为32bytes"
	},
	"text":{
		"x":200,
		"y":3100,
		"value":"加密"
	}
}
```

---

# EncryptOperation - 加密操作

## 操作名称
加密操作

## 操作键值
`encrypt`

## 描述
数据加密操作组件，支持多种加密算法和模式，用于对敏感数据进行加密保护。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **source** (string): 源数据集名称
- **algorithm** (string): 加密算法，支持：
  - AES
  - DES
  - 3DES
  - RSA
  - SM4
  - BASE64

### 加密参数
- **key** (string): 加密密钥
- **mode** (string): 加密模式 (ECB/CBC/CFB/OFB)
- **padding** (string): 填充方式 (PKCS5Padding/PKCS7Padding/NoPadding)
- **iv** (string): 初始化向量 (CBC模式需要)
- **charset** (string): 字符编码，默认UTF-8

### 字段参数
- **fieldName** (string): 要加密的字段名称
- **targetField** (string): 加密后的目标字段名称
- **outputBase64** (boolean): 输出是否为Base64编码，默认true

## 使用示例

### AES加密
```json
{
  "id": "encryptedData",
  "source": "plainData",
  "algorithm": "AES",
  "key": "1234567890123456",
  "mode": "CBC",
  "padding": "PKCS5Padding",
  "iv": "abcdefghijklmnop",
  "fieldName": "sensitiveData",
  "targetField": "encryptedField",
  "outputBase64": true
}
```

### RSA加密
```json
{
  "id": "encryptedData",
  "source": "plainData",
  "algorithm": "RSA",
  "key": "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...",
  "fieldName": "message",
  "targetField": "encryptedMessage",
  "outputBase64": true
}
```

### Base64编码
```json
{
  "id": "encodedData",
  "source": "rawData",
  "algorithm": "BASE64",
  "fieldName": "originalString",
  "targetField": "base64String",
  "charset": "UTF-8"
}
```

### SM4加密（国密）
```json
{
  "id": "sm4EncryptedData",
  "source": "plainData",
  "algorithm": "SM4",
  "key": "0123456789abcdeffedcba9876543210",
  "mode": "ECB",
  "padding": "PKCS5Padding",
  "fieldName": "confidentialData",
  "targetField": "encryptedData"
}
```

### 批量字段加密
```json
{
  "id": "encryptedData",
  "source": "userData",
  "algorithm": "AES",
  "key": "1234567890123456",
  "mode": "ECB",
  "padding": "PKCS5Padding",
  "fields": [
    {
      "fieldName": "idCard",
      "targetField": "encryptedIdCard"
    },
    {
      "fieldName": "phoneNumber",
      "targetField": "encryptedPhone"
    },
    {
      "fieldName": "bankAccount",
      "targetField": "encryptedAccount"
    }
  ]
}
```

## 支持的加密算法

### 对称加密
- **AES**: 高级加密标准，安全性高，推荐使用
  - 密钥长度：128、192、256位
  - 性能好，适合大数据加密
- **DES**: 数据加密标准，安全性较低，不推荐
  - 密钥长度：56位
  - 已被破解，仅用于兼容性
- **3DES**: 三重DES，安全性中等
  - 密钥长度：112或168位
  - 性能较慢
- **SM4**: 国密算法，国产化首选
  - 密钥长度：128位
  - 符合国家标准

### 非对称加密
- **RSA**: 广泛使用的公钥加密算法
  - 密钥长度：1024、2048、4096位
  - 适合小数据和密钥交换

### 编码
- **BASE64**: Base64编码，非加密算法
  - 用于数据传输和存储

## 加密模式说明
- **ECB**: 电码本模式，简单但安全性较低
- **CBC**: 密码块链模式，需要初始化向量，安全性高
- **CFB**: 密码反馈模式，适合流数据
- **OFB**: 输出反馈模式，适合实时数据

## 返回值
返回加密后的数据集，包含原始数据和加密后的数据。

## 密钥管理建议
- 使用安全的随机数生成器生成密钥
- 密钥应安全存储，避免硬编码
- 定期更换密钥
- 分离密钥存储和数据存储
- 使用密钥管理系统

## 安全最佳实践
- 选择AES-256-CBC或SM4进行对称加密
- 使用RSA-2048或更高强度进行非对称加密
- 对于CBC模式，每次加密使用不同的IV
- 对敏感数据进行多层加密
- 加密前对数据进行压缩

## 性能考虑
- 对称加密性能高于非对称加密
- ECB模式性能最好，但安全性最低
- CBC模式平衡了安全性和性能
- 大数据建议分块加密

## 错误处理
- 密钥格式错误
- 算法不支持
- 数据格式错误
- 内存不足
- 加密失败