## 读取excel文件

### 接口参数描述

/**
* 生成Excel文件
* @param {string} *source - 数据来源 ${统一数据源描述}
* @param {string} *fileName - 文件名
* @param {string} *fileType - 文件类型 1: 空白文件 2: 追加数据 3: Excel模板 4: jxls模板
* @param {array} *config - 列名配置，每项包含columnName和expression 例如：[{columnName: '列名', expression: '表达式'}]，表达式为数据来源里的字段名或表达式。此参数必须要有值才可以正常导出数据。
* @returns File文件对象
  function generateExcel({source, fileName, fileType, config}) {}
*/ 
### 示例json 
```json 
{
	"id":"exceloEh9sO4A",
	"type":"excel",
	"x":200,
	"y":4180,
	"properties":{
		"id":"exceloEh9sO4A",
		"type":"excel",
		"typeName":"读取excel文件",
		"isSource":true,
		"isBranch":false,
		"processName":"读取excel文件",
		"exceptionAsError":true,
		"source":"metadataQuerysfrpU65L",
		"sourceType":"field",
		"headerInRow":true,
		"sheetName":"sheet2",
		"excelexpression":"",
		"fileContent":"fileContent",
		"beginRow":"2",
		"endRow":"200",
		"useMergeCell":true,
		"headerRow":"1",
		"startColumnNumber":"3",
		"endColumnNumber":"18"
	},
	"text":{
		"x":200,
		"y":4180,
		"value":"读取excel文件"
	}
}
```
