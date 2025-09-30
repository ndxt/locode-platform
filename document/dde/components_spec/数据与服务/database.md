## 读取关系数据库

### 功能说明

### 示例json 

### 旧版json 
```json 
{
	"id":"databasetbFqHazY",
	"type":"database",
	"x":200,
	"y":180,
	"properties":{
		"id":"databasetbFqHazY",
		"type":"database",
		"typeName":"读取关系数据库",
		"isSource":true,
		"isBranch":false,
		"processName":"读取关系数据库",
		"exceptionAsError":true,
		"appendRequest":true,
		"databaseName":"M5jRUEX2SamSy9YYsdWW_g",
		"sourceType":"customSource",
		"querySQL":"SELECT \n    fi.file_type AS file_category,\n    COUNT(fi.file_id) AS file_count\nFROM \n    file_info fi\nJOIN \n    file_library_info fli ON fi.library_id = fli.library_id\nWHERE \n    fli.library_id = ? -- 通过文件库代码过滤\nGROUP BY \n    fi.file_type;",
		"parameterList":[
			{
				"key":"filterName",
				"value":"filterValue"
			},
			{
				"key":"filterParam",
				"value":"filterValue2"
			}
		],
		"source":"workdayibnM0MOP",
		"condition":true,
		"conditionSet":"__request_params",
		"paging":true,
		"hasCount":true,
		"pageNo":"pageNo",
		"pageSize":"pageSize"
	},
	"text":{
		"x":200,
		"y":180,
		"value":"读取关系数据库"
	}
}
```
