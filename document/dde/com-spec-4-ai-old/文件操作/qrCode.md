## 生成二维码

### 接口参数描述

### 示例json 
```json 
{
	"id":"qrCodeIhD2xyqC",
	"type":"qrCode",
	"x":200,
	"y":4660,
	"properties":{
		"id":"qrCodeIhD2xyqC",
		"type":"qrCode",
		"typeName":"生成二维码",
		"isSource":true,
		"isBranch":false,
		"processName":"生成二维码",
		"exceptionAsError":true,
		"source":"redisReadYBMQzsMM",
		"createType":"pdf",
		"qrEachRow":4,
		"onColor":"#000000ff",
		"offColor":"#ffffffff",
		"frameColor":"#ffffffff",
		"height":200,
		"padding":4,
		"topTextFontSize":14,
		"downTextFontSize":14,
		"textColor":"#000000ff",
		"fileName":"qrCode.jpeg",
		"dataField":"qrData",
		"config":[
			
		],
		"topTextField":"二维码顶部的文字",
		"downTextField":"二维码底部的文字",
		"logoImageUpload":[
			{
				"uid":"vc-upload-1758950573610-9",
				"lastModified":1758008062000,
				"lastModifiedDate":"2025-09-16T07:34:22.000Z",
				"name":"高一下台灯实物图.png",
				"size":97406,
				"type":"image/png",
				"percent":100,
				"originFileObj":{
					"uid":"vc-upload-1758950573610-9"
				},
				"status":"done",
				"response":{
					"start":97406,
					"signal":"complete",
					"code":0,
					"message":"文件上传成功！",
					"data":{
						"fileName":"高一下台灯实物图.png",
						"fileMd5":"3b997a71b5bf757780a861a48b7d99ae",
						"fileSize":97406,
						"fileId":"03d6405a51bc40a5bff7c8ab5f02b68e"
					}
				},
				"xhr":{
					
				}
			}
		],
		"logoImage":"03d6405a51bc40a5bff7c8ab5f02b68e"
	},
	"text":{
		"x":200,
		"y":4660,
		"value":"生成二维码"
	}
}
```

---

# 二维码操作 (QrCodeOperation)

## 操作名称
二维码操作

## 操作标识
`qrCode`

## 功能描述
根据数据集内容生成二维码，支持单个二维码、合并为PDF或合并为大图片等多种输出格式。可以自定义二维码样式、添加Logo和文字说明。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 是 | - | 目标数据集名称 |
| source | String | 是 | - | 源数据集名称 |
| createType | String | 否 | - | 创建类型：single-单个，pdf-PDF，其他-合并图片 |
| dataField | String | 否 | - | 二维码数据字段名 |
| topTextField | String | 否 | - | 顶部文字字段名 |
| downTextField | String | 否 | - | 底部文字字段名 |
| fileName | String | 否 | - | 文件名字段名 |
| qrEachRow | Integer | 否 | 2 | 合并时每行二维码数量 |

### 二维码样式参数

| 参数名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| height | Integer | 200 | 二维码高度（宽度相同） |
| padding | Integer | 4 | 边距 |
| topTextFontSize | Integer | - | 顶部文字字体大小 |
| topTextFontType | String | - | 顶部文字字体类型 |
| downTextFontSize | Integer | - | 底部文字字体大小 |
| downTextFontType | String | - | 底部文字字体类型 |
| offColor | Object | 白色 | 背景色 |
| onColor | Object | 黑色 | 前景色 |
| textColor | Object | 黑色 | 文字颜色 |
| frameColor | Object | 白色 | 边框颜色 |
| logoImage | String | - | Logo图片文件ID |

### 创建类型说明

| createType | 说明 |
|------------|------|
| single | 为每条记录生成单独的二维码图片 |
| pdf | 将所有二维码合并为PDF文件 |
| 其他值 | 将所有二维码合并为一张大图片 |

## 使用示例

### 生成单个二维码
```json
{
  "id": "qrCodes",
  "source": "userData",
  "createType": "single",
  "dataField": "userInfo",
  "fileName": "qrFileName",
  "height": 300,
  "padding": 5
}
```

### 生成带文字的二维码
```json
{
  "id": "styledQrCodes",
  "source": "productData",
  "createType": "single",
  "dataField": "productCode",
  "topTextField": "productName",
  "downTextField": "productPrice",
  "height": 250,
  "topTextFontSize": 16,
  "downTextFontSize": 14,
  "textColor": "#000000"
}
```

### 生成PDF格式二维码
```json
{
  "id": "qrCodePdf",
  "source": "batchData",
  "createType": "pdf",
  "dataField": "qrData",
  "fileName": "批量二维码",
  "height": 200,
  "padding": 4
}
```

### 生成合并大图片
```json
{
  "id": "mergedQrCode",
  "source": "itemList",
  "createType": "merge",
  "dataField": "itemCode",
  "topTextField": "itemName",
  "fileName": "商品二维码汇总",
  "qrEachRow": 3,
  "height": 150
}
```

### 带Logo的二维码
```json
{
  "id": "logoQrCodes",
  "source": "companyData",
  "createType": "single",
  "dataField": "companyInfo",
  "logoImage": "logo_file_id",
  "height": 300,
  "onColor": "#1890ff",
  "frameColor": "#f0f0f0"
}
```

### 自定义颜色二维码
```json
{
  "id": "colorfulQrCodes",
  "source": "eventData",
  "createType": "pdf",
  "dataField": "eventUrl",
  "topTextField": "eventName",
  "downTextField": "eventDate",
  "height": 200,
  "onColor": "#FF6B6B",
  "offColor": "#F8F8F8",
  "textColor": "#2C3E50",
  "topTextFontSize": 18,
  "downTextFontSize": 12
}
```

## 返回值
- **single模式**：返回包含二维码图片信息的数据集（单条记录返回对象，多条记录返回数组）
- **pdf模式**：返回PDF文件的FileDataSet对象
- **merge模式**：返回合并后大图片的FileDataSet对象

### 返回数据结构（single模式）
```json
{
  "fileName": "二维码文件名.jpg",
  "fileSize": 文件大小字节数,
  "fileContent": "文件输入流"
}
```

## 注意事项
1. **数据来源**：source参数指定的数据集必须存在
2. **数据字段**：如果未指定dataField，会使用整行数据作为二维码内容
3. **文件名处理**：fileName支持字段引用，会自动添加.jpg或.pdf扩展名
4. **Logo图片**：logoImage需要提供有效的文件ID，支持通过文件服务加载
5. **颜色格式**：颜色参数支持多种格式（十六进制、颜色名称等）
6. **字体设置**：字体大小和类型会影响文字显示效果
7. **合并布局**：qrEachRow参数控制合并时的行列布局
8. **错误处理**：生成失败的二维码会被跳过，记录到日志中
9. **内存使用**：大批量生成时注意内存消耗
10. **文件格式**：单个和合并图片格式为JPG，批量合并格式为PDF