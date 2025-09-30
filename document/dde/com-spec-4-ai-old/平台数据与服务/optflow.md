## 序列号生成

### 接口参数描述

### 示例json 
```json 
{
	"id":"optflow8bjT01iN",
	"type":"optflow",
	"x":200,
	"y":5140,
	"properties":{
		"id":"optflow8bjT01iN",
		"type":"optflow",
		"typeName":"序列号生成",
		"isSource":true,
		"isBranch":false,
		"processName":"序列号生成",
		"exceptionAsError":true,
		"lshType":"A",
		"lshField":"lsh",
		"codeCode":"flowId",
		"baseDateType":"M",
		"isBaseDate":"currentDate()",
		"owner":"topUnit",
		"template":"{year}年{month}{月}-{lsh}"
	},
	"text":{
		"x":200,
		"y":5140,
		"value":"序列号生成"
	}
}
```

---

# 流水号操作 (OptflowSerialNumberOperation)

## 操作名称
流水号操作

## 操作标识
`optflow`

## 功能描述
生成业务流水号，支持按年、月、周、日等不同时间维度的序号生成。可以预览或实际生成流水号，并支持自定义格式模板。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 是 | - | 目标数据集名称 |
| codeCode | String | 是 | - | 流水号代码标识 |
| lshType | String | 否 | "A" | 流水号类型：A-生成，B-预览 |
| baseDateType | String | 否 | "Y" | 基准日期类型：Y-年，M-月，W-周，D-日，其他-不限制 |
| lshField | String | 否 | "lsh" | 流水号字段名 |
| owner | String | 否 | "" | 所有者标识，支持表达式 |
| isBaseDate | Boolean | 否 | false | 是否使用指定基准日期 |
| codeBaseDate | Object | 否 | 当前日期 | 基准日期，支持表达式 |
| template | String | 否 | - | 流水号格式模板，支持表达式 |

### 流水号类型说明

| lshType | 说明 |
|---------|------|
| A | 生成实际流水号（会消耗序号） |
| B | 预览流水号（不消耗序号） |

### 基准日期类型说明

| baseDateType | 说明 |
|--------------|------|
| Y | 按年重置流水号 |
| M | 按月重置流水号 |
| W | 按周重置流水号 |
| D | 按日重置流水号 |
| 其他 | 不按时间重置，持续递增 |

## 使用示例

### 基本年度流水号
```json
{
  "id": "serialResult",
  "codeCode": "ORDER",
  "lshType": "A",
  "baseDateType": "Y",
  "lshField": "orderNo"
}
```

### 月度流水号生成
```json
{
  "id": "monthlySerial",
  "codeCode": "INVOICE",
  "lshType": "A",
  "baseDateType": "M",
  "owner": "${departmentCode}"
}
```

### 预览流水号
```json
{
  "id": "previewSerial",
  "codeCode": "CONTRACT",
  "lshType": "B",
  "baseDateType": "Y"
}
```

### 自定义格式模板
```json
{
  "id": "formattedSerial",
  "codeCode": "ORDER",
  "lshType": "A",
  "baseDateType": "Y",
  "template": "ORD${F:baseDate:yyyy}${F:no:000000}",
  "lshField": "orderCode"
}
```

### 指定基准日期
```json
{
  "id": "customDateSerial",
  "codeCode": "REPORT",
  "lshType": "A",
  "baseDateType": "M",
  "isBaseDate": true,
  "codeBaseDate": "${targetDate}"
}
```

### 按部门生成流水号
```json
{
  "id": "deptSerial",
  "codeCode": "TASK",
  "lshType": "A",
  "baseDateType": "D",
  "owner": "${currentUser.unitCode}",
  "template": "${owner}${F:baseDate:yyyyMMdd}${F:no:0000}"
}
```

## 返回值
返回包含流水号信息的数据对象，包含以下字段：

| 字段名 | 说明 |
|--------|------|
| no | 原始序号 |
| lsh（或自定义字段名） | 最终流水号 |
| owner | 所有者标识 |
| codeCode | 流水号代码 |
| baseDate | 基准日期 |

## 注意事项
1. **服务依赖**：需要OptFlowNoInfoManager服务支持，如果平台不支持会抛出异常
2. **codeCode必填**：流水号代码标识必须提供
3. **所有者标识**：owner参数会与系统osId组合形成完整的所有者代码
4. **表达式支持**：owner、codeBaseDate、template参数都支持表达式语法
5. **基准日期**：如果不指定基准日期，使用当前系统时间
6. **格式模板**：template支持${F:字段名:格式}语法进行格式化
7. **预览模式**：使用lshType="B"可以预览下一个流水号而不消耗序号
8. **线程安全**：流水号生成是线程安全的，支持并发调用