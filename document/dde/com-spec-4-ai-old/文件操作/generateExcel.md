## 生成excel文件

### 接口参数描述

### 示例json 
```json 
{
	"id":"generateExceleI2CY5aW",
	"type":"generateExcel",
	"x":200,
	"y":4280,
	"properties":{
		"id":"generateExceleI2CY5aW",
		"type":"generateExcel",
		"typeName":"生成excel文件",
		"isSource":true,
		"isBranch":false,
		"processName":"生成excel文件",
		"exceptionAsError":true,
		"source":"metadataQuerysfrpU65L",
		"fileType":"excel",
		"transToPdf":true,
		"asTemplate":false,
		"columnDescInValue":false,
		"fileName":"reportData.xlsx",
		"config":[
			{
				"columnName":"1",
				"expression":"column1"
			},
			{
				"columnName":"2",
				"expression":"column2"
			}
		],
		"uploadInfo":[
			{
				"uid":"vc-upload-1758950573610-3",
				"lastModified":1755320320270,
				"lastModifiedDate":"2025-08-16T04:58:40.270Z",
				"name":"一周交通统计.xlsx",
				"size":17004,
				"type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
				"percent":100,
				"originFileObj":{
					"uid":"vc-upload-1758950573610-3"
				},
				"status":"done",
				"response":{
					"start":17004,
					"signal":"complete",
					"code":0,
					"message":"文件上传成功！",
					"data":{
						"fileName":"一周交通统计.xlsx",
						"fileMd5":"624f1ce6d653cd69e02c62bedf44ee96",
						"fileSize":17004,
						"fileId":"cabdf837de84407f833cf6ebbd3bcb24"
					}
				},
				"xhr":{
					
				}
			}
		],
		"templateFileId":"cabdf837de84407f833cf6ebbd3bcb24",
		"beginRow":"2",
		"sheetName":"sheet3",
		"mergeColCell":"A-BB",
		"charsetType":"utf-8"
	},
	"text":{
		"x":200,
		"y":4280,
		"value":"生成excel文件"
	}
}
```

---

# 生成Excel操作 (WriteExcelOperation)

## 操作名称
生成Excel操作

## 操作标识
`generateExcel`

## 功能描述
将数据集转换为Excel文件，支持多种生成模式包括基本导出、模板填充、追加数据等。可以选择输出为Excel或PDF格式。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 是 | - | 目标数据集名称 |
| source | String | 是 | - | 源数据集名称 |
| fileType | String | 否 | "none" | 生成方式 |
| fileName | String | 否 | 自动生成 | 文件名，支持表达式 |
| sheetName | String | 否 | "Sheet1" | 工作表名称 |
| config | JSONArray | 部分 | - | 列配置信息 |
| columnDescInValue | Boolean | 否 | false | 列描述是否在数据中 |
| columnDescValue | String | 部分 | - | 列描述字段名 |
| transToPdf | Boolean | 否 | false | 是否转换为PDF |
| templateFileId | String | 部分 | - | 模板文件ID |
| fileDataSet | String | 部分 | - | 文件数据集名称（追加模式） |
| asTemplate | Boolean | 否 | false | 是否作为模板处理 |
| beginRow | Integer | 否 | 0 | 开始插入行号 |
| mergeColCell | String | 否 | - | 合并列单元格配置 |

### 生成方式说明

| fileType | 说明 |
|----------|------|
| none | 基本Excel生成 |
| append | 追加到现有Excel文件 |
| excel | 使用Excel模板 |
| jxls | 使用JXLS模板引擎 |

### 列配置格式
config参数用于定义列映射关系：

```json
[
  {"columnName": "用户名", "expression": "userName"},
  {"columnName": "邮箱", "expression": "email"},
  {"columnName": "部门", "expression": "department"}
]
```

## 使用示例

### 基本Excel生成
```json
{
  "id": "excelFile",
  "source": "userData",
  "config": [
    {"columnName": "姓名", "expression": "userName"},
    {"columnName": "年龄", "expression": "age"},
    {"columnName": "邮箱", "expression": "email"}
  ],
  "fileName": "用户列表"
}
```

### 使用模板生成
```json
{
  "id": "reportExcel",
  "source": "reportData",
  "fileType": "excel",
  "templateFileId": "template_001",
  "sheetName": "数据表",
  "beginRow": 3,
  "config": [
    {"columnName": "产品名称", "expression": "productName"},
    {"columnName": "销售额", "expression": "salesAmount"}
  ]
}
```

### JXLS模板生成
```json
{
  "id": "jxlsReport",
  "source": "complexData",
  "fileType": "jxls",
  "templateFileId": "jxls_template_001",
  "fileName": "复杂报表"
}
```

### 追加数据到现有文件
```json
{
  "id": "appendedExcel",
  "source": "newData",
  "fileType": "append",
  "fileDataSet": "existingExcel",
  "sheetName": "Sheet1",
  "asTemplate": true,
  "beginRow": 10,
  "config": [
    {"columnName": "订单号", "expression": "orderCode"},
    {"columnName": "金额", "expression": "amount"}
  ]
}
```

### 生成PDF格式
```json
{
  "id": "pdfReport",
  "source": "chartData",
  "transToPdf": true,
  "fileName": "统计报告",
  "config": [
    {"columnName": "月份", "expression": "month"},
    {"columnName": "收入", "expression": "revenue"}
  ]
}
```

### 使用数据中的列描述
```json
{
  "id": "dynamicExcel",
  "source": "dynamicData",
  "columnDescInValue": true,
  "columnDescValue": "columnConfig",
  "fileName": "${reportName}_${F:currentDate:yyyyMMdd}"
}
```

### 带合并单元格的报表
```json
{
  "id": "mergedExcel",
  "source": "groupedData",
  "fileType": "excel",
  "templateFileId": "merge_template",
  "mergeColCell": "A,B",
  "config": [
    {"columnName": "分组", "expression": "groupName"},
    {"columnName": "子项", "expression": "itemName"},
    {"columnName": "数值", "expression": "value"}
  ]
}
```

## 数据转换示例

### 源数据格式
```json
[
  {
    "userName": "张三",
    "age": 30,
    "email": "zhang@example.com",
    "department": "技术部"
  },
  {
    "userName": "李四",
    "age": 25,
    "email": "li@example.com",
    "department": "销售部"
  }
]
```

### Excel输出结果
| 姓名 | 年龄 | 邮箱 | 部门 |
|------|------|------|------|
| 张三 | 30 | zhang@example.com | 技术部 |
| 李四 | 25 | li@example.com | 销售部 |

## 模板使用说明

### Excel模板
- 在指定位置插入数据
- 支持从指定行开始写入
- 保留原有格式和样式
- 支持合并单元格处理

### JXLS模板
- 使用JXLS语法编写模板
- 支持复杂的数据结构
- 可以处理循环和条件
- 适合复杂报表生成

## 返回值
返回源数据集的记录数量，生成的Excel或PDF文件会保存为FileDataSet到指定的目标数据集中。

## 注意事项
1. **数据源要求**：源数据集必须存在且包含有效数据
2. **列配置**：config参数或columnDescValue必须提供列映射信息
3. **模板文件**：使用模板时需要确保模板文件存在且格式正确
4. **内存使用**：大数据量生成时注意内存消耗
5. **文件格式**：支持.xlsx格式，自动添加扩展名
6. **PDF转换**：转换为PDF时需要确保系统支持Office转PDF功能
7. **工作表名称**：确保工作表名称在Excel文件中存在
8. **表达式支持**：fileName参数支持表达式语法
9. **追加模式**：需要提供有效的FileDataSet作为基础文件
10. **编码处理**：自动处理中文字符和特殊格式