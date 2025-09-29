## 添加水印

### 接口参数描述

### 示例json 
```json 
{
	"id":"waterMarkcMX0ITGs",
	"type":"waterMark",
	"x":200,
	"y":4860,
	"properties":{
		"id":"waterMarkcMX0ITGs",
		"type":"waterMark",
		"typeName":"添加水印",
		"isSource":true,
		"isBranch":false,
		"processName":"添加水印",
		"exceptionAsError":true,
		"source":"__request_file",
		"fontSize":14,
		"font":"雅黑",
		"color":"#dddddd",
		"opacity":0.5,
		"rotation":-45,
		"isRepeat":false,
		"imageSourceType":"fileId",
		"width":100,
		"height":30,
		"page":-1,
		"optType":"pdfImage",
		"uploadInfo":[
			{
				"uid":"vc-upload-1758950573610-13",
				"lastModified":1758008062000,
				"lastModifiedDate":"2025-09-16T07:34:22.000Z",
				"name":"高一下台灯实物图.png",
				"size":97406,
				"type":"image/png",
				"percent":100,
				"originFileObj":{
					"uid":"vc-upload-1758950573610-13"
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
		"imageFileId":"03d6405a51bc40a5bff7c8ab5f02b68e",
		"imageDataset":"esQuerytN1OySxk"
	},
	"text":{
		"x":200,
		"y":4860,
		"value":"添加水印"
	}
}
```

---

# AddWaterMarkOperation - 添加水印操作

## 操作名称
添加水印操作

## 操作键值
`waterMark`

## 描述
为PDF文件和图片文件添加水印的操作组件。支持为PDF添加文字水印和图片水印，为图片添加文字水印。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **source** (string): 源数据集名称，包含要添加水印的文件
- **optType** (string): 操作类型
  - `imageText`: 为图片添加文字水印
  - `pdfText`: 为PDF添加文字水印
  - `pdfImage`: 为PDF添加图片水印

### 图片文字水印参数 (optType=imageText)
- **font** (string): 字体名称，默认为"宋体"
- **color** (string): 文字颜色，默认为黑色
- **fontSize** (int): 字体大小，默认为14
- **textList** (array): 文字信息列表
  - **text** (string): 水印文字内容
  - **x** (float): X坐标位置
  - **y** (float): Y坐标位置

### PDF文字水印参数 (optType=pdfText)
- **waterMark** (string): 水印文字内容，为空时使用"用户代码-当前时间"
- **opacity** (float): 透明度，默认为0.5
- **rotation** (float): 旋转角度，默认为-45度
- **fontSize** (float): 字体大小，默认为14
- **isRepeat** (boolean): 是否重复显示，默认为false

### PDF图片水印参数 (optType=pdfImage)
- **page** (int): 页码，-1表示所有页
- **x** (float): X坐标位置，默认为0.5
- **y** (float): Y坐标位置，默认为0.5
- **width** (float): 图片宽度，-1表示原始尺寸
- **height** (float): 图片高度，-1表示原始尺寸
- **opacity** (float): 透明度，默认为0.5
- **imageFileId** (string): 图片文件ID（从文件服务器获取）
- **imageDataset** (string): 图片数据集名称

## 使用示例

### 为图片添加文字水印
```json
{
  "id": "watermarkedImage",
  "source": "originalImage",
  "optType": "imageText",
  "font": "宋体",
  "color": "red",
  "fontSize": 16,
  "textList": [
    {
      "text": "机密文件",
      "x": 0.8,
      "y": 0.1
    }
  ]
}
```

### 为PDF添加文字水印
```json
{
  "id": "watermarkedPdf",
  "source": "originalPdf",
  "optType": "pdfText",
  "waterMark": "内部文件",
  "opacity": 0.3,
  "rotation": -45,
  "fontSize": 18,
  "isRepeat": true
}
```

### 为PDF添加图片水印
```json
{
  "id": "watermarkedPdf",
  "source": "originalPdf",
  "optType": "pdfImage",
  "page": -1,
  "x": 0.5,
  "y": 0.5,
  "opacity": 0.4,
  "imageFileId": "logo123"
}
```

## 返回值
返回操作成功的文件数量。
- 成功时返回处理的文件数量
- 失败时返回错误信息

## 支持的文件格式
- **图片格式**: PNG, JPG, JPEG等常见图片格式
- **PDF格式**: PDF文档