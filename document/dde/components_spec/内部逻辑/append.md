## 添加派生字段

### 功能说明

### 示例json 

### 旧版json 
```json 
{
	"id":"appendsmMRWjVL",
	"type":"append",
	"x":200,
	"y":1600,
	"properties":{
		"id":"appendsmMRWjVL",
		"type":"append",
		"typeName":"添加派生字段",
		"isSource":false,
		"isBranch":false,
		"processName":"添加派生字段",
		"exceptionAsError":true,
		"source":"__request_body",
		"config":[
			{
				"columnName":"appendColumn",
				"cName":"新增的列名",
				"expression":"value1 + value2"
			},
			{
				"columnName":"appCol2",
				"cName":"新增字段2",
				"expression":"value2 * 4"
			}
		]
	},
	"text":{
		"x":200,
		"y":1600,
		"value":"添加派生字段"
	}
}
```
