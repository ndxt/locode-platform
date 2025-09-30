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

---

# ReadExcelOperation - Excel读取操作

## 操作名称
Excel读取操作

## 操作键值
`excel`

## 描述
Excel文件读取操作组件，用于读取Excel文件（.xls和.xlsx格式）的数据到数据集中。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **source** (string): 源文件数据集名称或文件路径
- **sheetName** (string): 工作表名称，默认读取第一个工作表
- **sheetIndex** (int): 工作表索引，从0开始

### 读取范围参数
- **startRow** (int): 起始行号，从0开始，默认0
- **endRow** (int): 结束行号，-1表示读取到最后，默认-1
- **startCol** (int): 起始列号，从0开始，默认0
- **endCol** (int): 结束列号，-1表示读取到最后，默认-1
- **headerRow** (int): 表头行号，默认0

### 数据处理参数
- **hasHeader** (boolean): 是否包含表头，默认true
- **columnNames** (array): 自定义列名
- **emptyRowSkip** (boolean): 是否跳过空行，默认true
- **trimValues** (boolean): 是否去除字符串两端空格，默认true

### 类型转换参数
- **autoDetectType** (boolean): 自动检测数据类型，默认true
- **dateFormat** (string): 日期格式，默认"yyyy-MM-dd"
- **numberPrecision** (int): 数值精度，默认2

## 使用示例

### 基本Excel读取
```json
{
  "id": "excelData",
  "source": "excelFile",
  "hasHeader": true,
  "emptyRowSkip": true,
  "trimValues": true
}
```

### 读取指定工作表
```json
{
  "id": "sheetData",
  "source": "workbook",
  "sheetName": "用户数据",
  "startRow": 1,
  "headerRow": 0
}
```

### 读取指定范围
```json
{
  "id": "rangeData",
  "source": "reportFile",
  "sheetIndex": 0,
  "startRow": 2,
  "endRow": 100,
  "startCol": 1,
  "endCol": 10
}
```

### 自定义列名
```json
{
  "id": "customColumns",
  "source": "dataFile",
  "hasHeader": false,
  "columnNames": ["姓名", "年龄", "部门", "入职日期", "薪资"],
  "startRow": 0
}
```

### 多工作表读取
```json
{
  "id": "allSheets",
  "source": "workbook",
  "readAllSheets": true,
  "sheetPrefix": "sheet_",
  "hasHeader": true
}
```

### 带数据类型转换
```json
{
  "id": "typedData",
  "source": "excelData",
  "autoDetectType": true,
  "dateFormat": "yyyy/MM/dd",
  "numberPrecision": 4,
  "columnTypes": {
    "amount": "decimal",
    "createDate": "date",
    "isActive": "boolean"
  }
}
```

## 数据类型映射
- **文本**: String类型
- **数值**: Integer、Long、Double类型
- **日期**: Date类型
- **布尔**: Boolean类型
- **公式**: 计算结果值
- **空值**: null

## 工作表配置
```json
{
  "sheetConfig": {
    "sheetName": "数据表",
    "passwordProtected": false,
    "password": "sheet_password",
    "hidden": false,
    "readFormulas": false,
    "readComments": false
  }
}
```

## 列类型定义
```json
{
  "columnTypes": {
    "id": "integer",
    "name": "string",
    "amount": "decimal",
    "createDate": "date",
    "isValid": "boolean",
    "description": "text"
  }
}
```

## 返回值
返回Excel数据集，包含：
- **数据行**: 读取的数据记录
- **列信息**: 列名和类型信息
- **工作表信息**: 工作表名称和属性
- **统计信息**: 行数、列数等

## 支持的Excel格式
- **.xls**: Excel 97-2003格式
- **.xlsx**: Excel 2007+格式
- **.xlsm**: 带宏的Excel格式

## 特殊数据处理
- **合并单元格**: 自动处理合并单元格
- **空行处理**: 可配置跳过或保留
- **公式计算**: 读取计算结果
- **图片处理**: 可选择是否读取图片
- **批注处理**: 可选择是否读取批注

## 性能优化
- 分批读取大文件
- 内存使用优化
- 只读取需要的列
- 跳过空行和空列
- 使用流式读取

## 错误处理
- 文件不存在或损坏
- 工作表不存在
- 密码保护文件
- 内存不足
- 数据类型转换错误

## 大文件处理
```json
{
  "largeFileConfig": {
    "batchSize": 1000,
    "useStreaming": true,
    "memoryLimit": 100,
    "tempDirectory": "/tmp/excel"
  }
}
```

## 数据验证
- 数据类型验证
- 必填字段检查
- 数据范围验证
- 格式验证
- 重复数据检查