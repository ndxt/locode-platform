## 跨行计算

### 接口参数描述

### 示例json 
```json 
{
	"id":"analyseVKRRQwV5",
	"type":"analyse",
	"x":200,
	"y":2500,
	"properties":{
		"id":"analyseVKRRQwV5",
		"type":"analyse",
		"typeName":"跨行计算",
		"isSource":true,
		"isBranch":false,
		"processName":"跨行计算",
		"exceptionAsError":true,
		"source":"metadataQuerysfrpU65L",
		"exconfig":[
			{
				"groupName":"accessId"
			},
			{
				"groupName":"accessUsercode"
			}
		],
		"sortconfig":[
			{
				"order":"desc"
			}
		],
		"configfield":[
			{
				"columnName":"appendColumn",
				"cName":"同比递增",
				"expression":"fileld - filed_1"
			}
		]
	},
	"text":{
		"x":200,
		"y":2500,
		"value":"跨行计算"
	}
}
```
