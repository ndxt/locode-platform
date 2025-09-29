## 生成格式文书

### 接口参数描述

### 示例json 
```json 
{
	"id":"SSD4oB8VMkr",
	"type":"SSD",
	"x":200,
	"y":4560,
	"properties":{
		"id":"SSD4oB8VMkr",
		"type":"SSD",
		"typeName":"生成格式文书",
		"isSource":true,
		"isBranch":false,
		"processName":"生成格式文书",
		"exceptionAsError":true,
		"transToPdf":true,
		"Upload":[
			{
				"uid":"vc-upload-1758950573610-6",
				"lastModified":1758295651396,
				"lastModifiedDate":"2025-09-19T15:27:31.396Z",
				"name":"台灯使用说明书.docx",
				"size":12463,
				"type":"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
				"percent":100,
				"originFileObj":{
					"uid":"vc-upload-1758950573610-6"
				},
				"status":"done",
				"response":{
					"start":12463,
					"signal":"complete",
					"code":0,
					"message":"文件上传成功！",
					"data":{
						"fileName":"台灯使用说明书.docx",
						"fileMd5":"a123be1c96f9d05ac1f1fdcfb4b2bb0c",
						"fileSize":12463,
						"fileId":"4f58cdd3b54b45b0829972ef1e2bc0fe"
					}
				},
				"xhr":{
					
				}
			}
		],
		"fileId":"4f58cdd3b54b45b0829972ef1e2bc0fe",
		"documentName":"关于某某政策的文书.docx",
		"config":[
			{
				"columnName":"picID",
				"expression":"picPath"
			},
			{
				"columnName":"picId2",
				"expression":"picPath2"
			}
		]
	},
	"text":{
		"x":200,
		"y":4560,
		"value":"生成格式文书"
	}
}
```

---

# DocReportOperation - 文档报告操作

## 操作名称
文档报告操作

## 操作键值
`SSD`

## 描述
文档报告生成操作组件，用于根据模板和数据生成各种格式的报告文档。

## 参数说明

### 基础参数
- **id** (string): 目标数据集名称，默认为当前模型名称
- **source** (string): 数据源名称
- **templateId** (string): 模板ID
- **templatePath** (string): 模板文件路径
- **outputFormat** (string): 输出格式 (DOC/DOCX/PDF/HTML)

### 模板参数
- **templateData** (object): 模板数据
- **templateType** (string): 模板类型 (freemarker/velocity/word)
- **encoding** (string): 文件编码，默认UTF-8

### 输出参数
- **fileName** (string): 输出文件名
- **watermark** (object): 水印设置
- **pageSettings** (object): 页面设置

## 使用示例

### Word报告生成
```json
{
  "id": "reportDoc",
  "source": "reportData",
  "templateId": "annual_report_template",
  "outputFormat": "DOCX",
  "fileName": "年度报告_2024.docx",
  "templateData": {
    "title": "2024年度工作报告",
    "author": "张三",
    "date": "2024-12-31"
  }
}
```

### PDF报告生成
```json
{
  "id": "pdfReport",
  "source": "salesData",
  "templatePath": "/templates/sales_report.ftl",
  "templateType": "freemarker",
  "outputFormat": "PDF",
  "fileName": "销售报告.pdf",
  "watermark": {
    "text": "机密文件",
    "opacity": 0.3,
    "rotation": -45
  }
}
```

### HTML报告生成
```json
{
  "id": "htmlReport",
  "source": "analysisData",
  "templateId": "analysis_template",
  "outputFormat": "HTML",
  "fileName": "分析报告.html",
  "pageSettings": {
    "title": "数据分析报告",
    "charset": "UTF-8",
    "responsive": true
  }
}
```

### 带图表的报告
```json
{
  "id": "chartReport",
  "source": "chartData",
  "templateId": "chart_report_template",
  "outputFormat": "DOCX",
  "fileName": "图表报告.docx",
  "templateData": {
    "charts": [
      {
        "type": "bar",
        "title": "销售趋势",
        "data": "salesTrend"
      },
      {
        "type": "pie",
        "title": "产品分布",
        "data": "productDistribution"
      }
    ]
  }
}
```

## 模板语法

### 变量替换
- **${variableName}**: 变量值替换
- **${object.property}**: 对象属性
- **${list[index]}**: 列表元素

### 条件判断
```
<#if condition>
内容
<#else>
其他内容
</#if>
```

### 循环遍历
```
<#list items as item>
${item.name}
</#list>
```

### 表格生成
```
<table>
<#list dataList as row>
<tr>
  <td>${row.column1}</td>
  <td>${row.column2}</td>
</tr>
</#list>
</table>
```

## 支持的输出格式
- **DOC**: Microsoft Word 97-2003格式
- **DOCX**: Microsoft Word 2007+格式
- **PDF**: Adobe PDF格式
- **HTML**: 网页格式
- **RTF**: 富文本格式

## 模板类型
- **freemarker**: FreeMarker模板引擎
- **velocity**: Velocity模板引擎
- **word**: Word书签替换模式

## 返回值
返回生成的报告文件数据集，包含文件内容和元信息。

## 高级功能
- 支持图片插入
- 支持图表生成
- 支持表格动态生成
- 支持页眉页脚设置
- 支持样式模板

## 性能优化
- 模板预编译
- 大文档分页处理
- 内存优化策略
- 并发生成支持