## 读取关系数据库

### 接口参数描述

/**
* 读取关系数据库，在指定的数据库中执行sql查询语句，并将查询结果作为数据集返回。
* @param {string} *databaseName - 数据库ID
* @param {string} *querySQL - 查询语句 SQL，格式可以是 “参数驱动的SQL”
* @param {string} *sourceType - 参数来源，两种参数来源：1.参数来源为自定义参数 paramSource，参数名称为parameterList；2.参数来源为数据集 customSource
* @param {string[]} parameterList - 待执行的SQL参数 sourceType == paramSource 时有效; 格式为：[{"key":"参数名称","value":"参数值"},{"key":"参数名称","value":"参数值"}]
* @param {string} source - 待执行的SQL参数数据集 sourceType == customSource 时有效
* @param {boolean} appendRequest - 是否将客户端的请求参数追加到SQL语句的参数中
* @param {boolean} *condition - 添加额外的过滤条件， 
* @param {string} *conditionSet - condition == true是生效，数据集ID， 内容过滤条件集合
* @param {boolean} paging - 是否分页
* @param {string} *pageNo - paging == true时生效，当前页码
* @param {string} *pageSize - paging == true时生效，每页记录数
* @param {boolean} hasCount - paging == true时生效，分页查询时是否添加总数
* @returns 返回sql语句的执行结果，不同的sql语句执行结果类型不同，返回结果格式不同
  function database({databaseName, sql}) {}
  */


### 示例json 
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
