## 左右连接

### 接口参数描述

### 示例json 
```json 
{
	"id":"joina4LkhZP6",
	"type":"join",
	"x":200,
	"y":1900,
	"properties":{
		"id":"joina4LkhZP6",
		"type":"join",
		"typeName":"左右连接",
		"isSource":true,
		"isBranch":false,
		"processName":"左右连接",
		"exceptionAsError":true,
		"source1":"databasetbFqHazY",
		"source2":"redisReadYBMQzsMM",
		"operation":"leftAppend",
		"configfield":[
			{
				"primaryKey1":"fileCategory",
				"primaryKey2":"fileCat"
			},
			{
				"primaryKey1":"fileCount",
				"primaryKey2":"count"
			}
		]
	},
	"text":{
		"x":200,
		"y":1900,
		"value":"左右连接"
	}
}
```
