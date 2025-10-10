## 跨行计算
类型代码：crossCalc

### 功能说明
用于统计分析中的同比和环比操作。操作方式和参数类似于Oracle中的窗口函数。
跨行计算的参数为：分组、排序、计算字段。

### 示例json 
```json
{
  "id":"VKRRQwV5",
  "type":"crossCalc",
  "name":"跨行计算",
  "commonParams":  {
     "exceptionAsError":true
  },
  "calcParams": {
     "data" : {
       "source": "sfrpU65L"
     },
     "group": ["field1","field2"],
     "sort": [{"field":"field1", "order":"desc"},
              {"field":"field2", "order":"desc"}],
     "calc": [
       {
         "columnName":"appendColumn",
         "cName":"同比递增",
         "expression":"fileld - filed_1"
       }
     ]
  },
  "layout":{
    "position": {
      "x": 200,
      "y": 4500,
      "width": 200,
      "height": 200
    },
    "label" : {
      "x":200,
      "y":2500,
      "text":"跨行计算"
    }
  }
}
```

### 旧版json 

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
