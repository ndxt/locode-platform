## 签名/签名验证

### 接口参数描述

### 示例json 
```json 
{
	"id":"signature4jz115V5",
	"type":"signature",
	"x":200,
	"y":3280,
	"properties":{
		"id":"signature4jz115V5",
		"type":"signature",
		"typeName":"签名/签名验证",
		"isSource":true,
		"isBranch":false,
		"processName":"签名/签名验证",
		"exceptionAsError":true,
		"source":"__request_body",
		"optType":"verify",
		"signatureType":"SM2_WITH_SM3",
		"signatureData":"fileContent",
		"encodeType":"BASE64",
		"signatureValue":"签名的编码",
		"password":"待验证的公钥"
	},
	"text":{
		"x":200,
		"y":3280,
		"value":"签名/签名验证"
	}
}
```

---

# 签名验证操作 (SignatureVerifyOperation)

## 操作名称
签名验证操作

## 操作标识
`signature`

## 功能描述
使用SM2国密算法对数据进行数字签名和验证签名。支持多种编码格式，可以对文件内容或字段数据进行签名操作。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| source | String | 否 | 模型名称 | 源数据集名称 |
| id | String | 否 | source值 | 目标数据集名称 |
| optType | String | 否 | "sign" | 操作类型：sign-签名，verify-验证 |
| signatureData | String | 否 | FILE_CONTENT | 待签名数据字段名 |
| password | String | 是 | - | 密钥密码，支持表达式 |
| encodeType | String | 否 | "HEX" | 编码类型 |
| signatureValue | String | 部分 | - | 签名值字段名（验证时必填） |

### 操作类型说明

| optType | 说明 |
|---------|------|
| sign | 对数据进行数字签名 |
| verify | 验证数字签名 |

### 编码类型说明

| encodeType | 说明 |
|------------|------|
| HEX | 十六进制编码（默认） |
| BASE64 | Base64编码 |
| RAW | 原始字节数组 |

## 使用示例

### 数字签名
```json
{
  "source": "fileData",
  "id": "signResult",
  "optType": "sign",
  "signatureData": "fileContent",
  "password": "${privateKey}",
  "encodeType": "HEX"
}
```

### 验证签名
```json
{
  "source": "verifyData",
  "id": "verifyResult",
  "optType": "verify",
  "signatureData": "fileContent",
  "signatureValue": "signature",
  "password": "${publicKey}",
  "encodeType": "HEX"
}
```

### Base64编码签名
```json
{
  "source": "documentData",
  "id": "base64Sign",
  "optType": "sign",
  "signatureData": "documentContent",
  "password": "${certificateKey}",
  "encodeType": "BASE64"
}
```

### 原始字节签名
```json
{
  "source": "binaryData",
  "id": "rawSign",
  "optType": "sign",
  "signatureData": "binaryContent",
  "password": "${rawKey}",
  "encodeType": "RAW"
}
```

### 文件完整性验证
```json
{
  "source": "downloadedFile",
  "id": "integrityCheck",
  "optType": "verify",
  "signatureData": "fileContent",
  "signatureValue": "downloadSignature",
  "password": "${verifyKey}",
  "encodeType": "BASE64"
}
```

## 数据格式示例

### 签名操作输入
```json
{
  "fileContent": "文档内容的字节数据",
  "fileName": "document.pdf"
}
```

### 签名操作输出
```json
{
  "signatureValue": "3045022100d5f4f8..."
}
```

### 验证操作输入
```json
{
  "fileContent": "文档内容的字节数据",
  "signature": "3045022100d5f4f8...",
  "fileName": "document.pdf"
}
```

### 验证操作输出
```json
{
  "verifyResult": true
}
```

## 编码格式示例

### HEX编码（默认）
```text
签名值: 3045022100d5f4f8a1b2c3d4e5f6789abcdef0123456789abcdef0123456789abcdef012
```

### Base64编码
```text
签名值: MEUCIQDVwuiWKyE9kxoGF7yzYV/qJCaR8fGH5w8QDjA7kJnN5QIhAJ8Y2H3vG...
```

### RAW编码
原始字节数组，适合在系统内部传递。

## SM2算法特点
1. **国密标准**：符合中国国家密码标准
2. **椭圆曲线**：基于椭圆曲线数字签名算法
3. **安全性高**：提供高强度的数字签名保护
4. **性能优异**：签名和验证速度快

## 密钥管理
- **私钥签名**：使用私钥进行数字签名
- **公钥验证**：使用公钥验证数字签名
- **密码保护**：密钥可以用密码保护
- **表达式支持**：password参数支持表达式语法

## 返回值
- **签名操作**：返回包含signatureValue的结果对象
- **验证操作**：返回包含verifyResult（布尔值）的结果对象

## 安全注意事项
1. **密钥安全**：确保私钥的安全存储和传输
2. **数据完整性**：签名前确保数据完整性
3. **密码管理**：妥善管理密钥密码
4. **编码一致性**：签名和验证时使用相同的编码格式

## 错误处理
常见错误情况：

1. **密码为空**：password参数必须提供
2. **数据不存在**：signatureData指定的字段不存在
3. **签名值缺失**：验证时缺少signatureValue参数
4. **格式错误**：编码格式不正确或数据损坏
5. **密钥错误**：密钥格式不正确或密码错误

## 使用场景

### 文档签名
```json
{
  "source": "contractFile",
  "id": "signedContract",
  "optType": "sign",
  "signatureData": "contractContent",
  "password": "${companyPrivateKey}"
}
```

### 数据完整性校验
```json
{
  "source": "importData",
  "id": "dataVerification",
  "optType": "verify",
  "signatureData": "dataContent",
  "signatureValue": "dataSignature",
  "password": "${sourcePublicKey}"
}
```

### 电子证书验证
```json
{
  "source": "certificate",
  "id": "certVerification",
  "optType": "verify",
  "signatureData": "certContent",
  "signatureValue": "certSignature",
  "password": "${caPublicKey}",
  "encodeType": "BASE64"
}
```

## 注意事项
1. **算法固定**：目前仅支持SM2_WITH_SM3算法
2. **数据类型**：支持字节数组和字符串数据
3. **编码转换**：根据encodeType自动进行编码转换
4. **表达式计算**：password参数会先进行表达式计算
5. **字段引用**：signatureData和signatureValue支持字段引用
6. **内存安全**：处理敏感数据时注意内存清理
7. **并发安全**：支持多线程并发操作
8. **标准兼容**：符合国密SM2标准规范