## 读取Es

### 接口参数描述
/**
* 读取关系数据库，在指定的数据库中执行sql查询语句，并将查询结果作为数据集返回。
* @param {string} *indexType - 数据库ID
* @param {string} *querySQL - 查询语句 SQL，格式可以是 “参数驱动的SQL”
  function esQuery({databaseName, sql}) {}
  */
### 示例json 
```json 
{
	"id":"esQuerytN1OySxk",
	"type":"esQuery",
	"x":200,
	"y":660,
	"properties":{
		"id":"esQuerytN1OySxk",
		"type":"esQuery",
		"typeName":"读取Es",
		"isSource":true,
		"isBranch":false,
		"processName":"读取Es",
		"exceptionAsError":true,
		"indexType":"custom",
		"queryAll":true,
		"optTag":"",
		"unitCode":"",
		"userCode":"",
		"custom":true,
		"returnAllField":true,
		"minimumShouldMath":100,
		"queryParameter":"query word 需要做分词处理",
		"databaseName":"Div9Km7ySQ-mQGxHh8ZYJg",
		"indexName":"indeName",
		"pageSize":"20",
		"pageNo":"2",
		"analyzer":"分词器",
		"minimumShouldMatch":"0.75",
		"filterList":[
			{
				"filterColumnName":"unitName",
				"filterValue":"南大先腾"
			},
			{
				"filterColumnName":"userTag",
				"filterValue":"tagValue"
			}
		],
		"queryColumns":[
			{
				"isHighLight":true,
				"queryColumnName":"content_value"
			},
			{
				"queryColumnName":"doc_id",
				"isHighLight":false
			}
		],
		"sortColumns":[
			{
				"sortColumnName":"doc_id"
			}
		],
		"color":"red"
	},
	"text":{
		"x":200,
		"y":660,
		"value":"读取Es"
	}
}
```
