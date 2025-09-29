## 解密

### 接口参数描述

### 示例json
```json
{
	"id":"decipheruLKpXPna",
	"type":"decipher",
	"x":200,
	"y":3200,
	"properties":{
		"id":"decipheruLKpXPna",
		"type":"decipher",
		"typeName":"解密",
		"isSource":true,
		"isBranch":false,
		"processName":"解密",
		"exceptionAsError":true,
		"cipherData":"field",
		"algorithm":"AES_CBC",
		"encodeType":"raw",
		"source":"csvVx7CgWPy",
		"fieldName":"secField",
		"cipherFieldName":"textField",
		"password":"密码必须为32bytes"
	},
	"text":{
		"x":200,
		"y":3200,
		"value":"解密"
	}
}
```

---

# DecipherOperation - 解密操作

## 操作名称
解密操作

## 操作键值
`decipher`

## 描述
数据解密操作组件，支持多种解密算法和模式，用于解密加密的数据内容。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **source** (string): 源数据集名称
- **algorithm** (string): 解密算法，支持：
  - AES
  - DES
  - 3DES
  - RSA
  - SM4
  - BASE64

### 解密参数
- **key** (string): 解密密钥
- **mode** (string): 加密模式 (ECB/CBC/CFB/OFB)
- **padding** (string): 填充方式 (PKCS5Padding/PKCS7Padding/NoPadding)
- **iv** (string): 初始化向量 (CBC模式需要)
- **charset** (string): 字符编码，默认UTF-8

### 字段参数
- **fieldName** (string): 要解密的字段名称
- **targetField** (string): 解密后的目标字段名称
- **isBase64** (boolean): 源数据是否为Base64编码，默认true

## 使用示例

### AES解密
```json
{
  "id": "decryptedData",
  "source": "encryptedData",
  "algorithm": "AES",
  "key": "1234567890123456",
  "mode": "CBC",
  "padding": "PKCS5Padding",
  "iv": "abcdefghijklmnop",
  "fieldName": "sensitiveData",
  "targetField": "plainData"
}
```

### RSA解密
```json
{
  "id": "decryptedData",
  "source": "encryptedData",
  "algorithm": "RSA",
  "key": "MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC...",
  "fieldName": "encryptedMessage",
  "targetField": "originalMessage",
  "isBase64": true
}
```

### Base64解码
```json
{
  "id": "decodedData",
  "source": "encodedData",
  "algorithm": "BASE64",
  "fieldName": "base64String",
  "targetField": "originalString",
  "charset": "UTF-8"
}
```

### SM4解密
```json
{
  "id": "decryptedData",
  "source": "encryptedData",
  "algorithm": "SM4",
  "key": "0123456789abcdeffedcba9876543210",
  "mode": "ECB",
  "padding": "PKCS5Padding",
  "fieldName": "encryptedField",
  "targetField": "plainField"
}
```

### 批量字段解密
```json
{
  "id": "decryptedData",
  "source": "encryptedData",
  "algorithm": "AES",
  "key": "1234567890123456",
  "mode": "ECB",
  "padding": "PKCS5Padding",
  "fields": [
    {
      "fieldName": "cardNo",
      "targetField": "decryptedCardNo"
    },
    {
      "fieldName": "phone",
      "targetField": "decryptedPhone"
    }
  ]
}
```

## 支持的加密算法

### 对称加密
- **AES**: 高级加密标准，推荐使用
- **DES**: 数据加密标准，安全性较低
- **3DES**: 三重DES，安全性中等
- **SM4**: 国密算法，国产化首选

### 非对称加密
- **RSA**: 广泛使用的公钥加密算法

### 编码解码
- **BASE64**: Base64编码解码

## 加密模式说明
- **ECB**: 电码本模式，简单但安全性较低
- **CBC**: 密码块链模式，需要初始化向量
- **CFB**: 密码反馈模式
- **OFB**: 输出反馈模式

## 返回值
返回解密后的数据集，包含原始数据和解密后的数据。

## 安全注意事项
- 密钥应安全存储，避免硬编码
- 选择适当的加密模式和填充方式
- 对于敏感数据，建议使用AES或SM4算法
- 定期更换密钥以提高安全性

## 错误处理
- 密钥格式错误
- 算法不支持
- 解密失败
- 数据格式错误
