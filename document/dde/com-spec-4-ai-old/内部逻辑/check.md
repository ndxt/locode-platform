## 校验

### 接口参数描述

### 示例json 
```json 
{
	"id":"checkhtn3JLa3",
	"type":"check",
	"x":200,
	"y":1500,
	"properties":{
		"id":"checkhtn3JLa3",
		"type":"check",
		"typeName":"校验",
		"isSource":false,
		"isBranch":false,
		"processName":"校验",
		"exceptionAsError":true,
		"checkRuleResultField":"__check_rule_result",
		"checkRuleResultMsgField":"__check_rule_result_msg",
		"checkRuleMsg":[
			"",
			"checkRuleResultField",
			"checkRuleResultMsgField"
		],
		"source":"__request_body",
		"checkType":"length",
		"config":[
			{
				"checkField":"columnName",
				"checkType":{
					"label":"值不能为空",
					"value":"C59wRaGzSTKG6mO56Qp_HA",
					"key":"C59wRaGzSTKG6mO56Qp_HA",
					"option":{
						"ruleId":"C59wRaGzSTKG6mO56Qp_HA",
						"topUnit":"DxxkJ664",
						"ruleType":"sc",
						"ruleName":"值不能为空",
						"ruleFormula":"isEmpty(checkValue)",
						"ruleParamSum":1,
						"ruleParamDesc":{
							
						},
						"faultMessage":"{checkValue}不能为空！",
						"ruleDesc":"",
						"topUnitName":"南大先腾",
						"ruleTypeText":"字符串校验",
						"value":"C59wRaGzSTKG6mO56Qp_HA",
						"label":"值不能为空"
					},
					"originLabel":"值不能为空"
				},
				"checkParams":[
					
				]
			},
			{
				"checkField":"cloumn2",
				"checkType":{
					"label":"字符串长度范围",
					"value":"length",
					"key":"length",
					"option":{
						"ruleId":"length",
						"topUnit":"system",
						"ruleType":"sc",
						"ruleName":"字符串长度范围",
						"ruleFormula":"strlen(checkValue) >  param1 and strlen( checkValue) <  param2",
						"ruleParamSum":2,
						"ruleParamDesc":{
							"param1":{
								"name":"最小长度",
								"type":"integer"
							},
							"param2":{
								"name":"最大长度",
								"type":"integer"
							}
						},
						"faultMessage":"字符串{checkValue}的长度要介于{param1}和{param2}之间",
						"ruleDesc":"",
						"topUnitName":"system",
						"ruleTypeText":"字符串校验",
						"value":"length",
						"label":"字符串长度范围"
					},
					"originLabel":"字符串长度范围"
				},
				"checkParams":[
					{
						"label":"param1",
						"name":"最小长度",
						"value":"5"
					},
					{
						"label":"param2",
						"name":"最大长度",
						"value":"6"
					}
				]
			}
		]
	},
	"text":{
		"x":200,
		"y":1500,
		"value":"校验"
	}
}
```

---

# CheckRuleOperation - 数据校验操作

## 操作名称
数据校验操作

## 操作键值
`check`

## 描述
数据校验操作组件，用于对数据集进行规则校验，支持自定义校验规则和预定义校验规则，确保数据质量和完整性。

## 参数说明

### 基础参数
- **source** (string): 要校验的源数据集名称
- **checkRuleMsg** (array): 校验规则配置数组，必填

### 校验规则配置
每个校验规则包含以下字段：
- **ruleId** (string): 规则ID，用于引用预定义校验规则
- **ruleName** (string): 规则名称
- **checkRule** (string): 校验表达式或规则
- **ruleDesc** (string): 规则描述
- **errorMessage** (string): 校验失败时的错误信息

## 使用示例

### 基本数据校验
```json
{
  "source": "userData",
  "checkRuleMsg": [
    {
      "ruleId": "required_check",
      "ruleName": "必填字段检查",
      "checkRule": "name != null && name != ''",
      "ruleDesc": "检查姓名字段是否为空",
      "errorMessage": "姓名不能为空"
    },
    {
      "ruleId": "email_format",
      "ruleName": "邮箱格式检查",
      "checkRule": "email.matches('[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}')",
      "ruleDesc": "检查邮箱格式是否正确",
      "errorMessage": "邮箱格式不正确"
    }
  ]
}
```

### 数值范围校验
```json
{
  "source": "salesData",
  "checkRuleMsg": [
    {
      "ruleId": "amount_range",
      "ruleName": "金额范围检查",
      "checkRule": "amount >= 0 && amount <= 1000000",
      "ruleDesc": "检查销售金额是否在合理范围内",
      "errorMessage": "销售金额必须在0到100万之间"
    },
    {
      "ruleId": "date_check",
      "ruleName": "日期有效性检查",
      "checkRule": "saleDate != null && saleDate <= today()",
      "ruleDesc": "检查销售日期是否有效",
      "errorMessage": "销售日期不能为空且不能是未来日期"
    }
  ]
}
```

### 关联数据校验
```json
{
  "source": "orderData",
  "checkRuleMsg": [
    {
      "ruleId": "customer_exists",
      "ruleName": "客户存在性检查",
      "checkRule": "customerId != null && customerExists(customerId)",
      "ruleDesc": "检查客户ID是否存在",
      "errorMessage": "客户ID不存在"
    },
    {
      "ruleId": "product_available",
      "ruleName": "产品可用性检查",
      "checkRule": "productId != null && productAvailable(productId)",
      "ruleDesc": "检查产品是否可用",
      "errorMessage": "产品不可用或已下架"
    }
  ]
}
```

## 校验表达式支持的函数

### 字符串函数
- **isEmpty(field)**: 检查字段是否为空
- **isNotEmpty(field)**: 检查字段是否不为空
- **matches(field, regex)**: 正则表达式匹配
- **length(field)**: 获取字符串长度

### 数值函数
- **isNumber(field)**: 检查是否为数字
- **min(field, value)**: 最小值检查
- **max(field, value)**: 最大值检查
- **between(field, min, max)**: 范围检查

### 日期函数
- **isDate(field)**: 检查是否为有效日期
- **today()**: 获取当前日期
- **dateAfter(field, date)**: 日期晚于指定日期
- **dateBefore(field, date)**: 日期早于指定日期

### 逻辑函数
- **and(expr1, expr2)**: 逻辑与
- **or(expr1, expr2)**: 逻辑或
- **not(expr)**: 逻辑非

## 返回值
返回校验结果数据集，包含以下信息：
- **校验通过**: 返回成功状态和通过的记录数
- **校验失败**: 返回详细的错误信息，包括：
  - 失败的记录
  - 违反的规则
  - 错误消息
  - 错误位置

## 校验结果字段
- **__check_rule_result**: 校验结果标识（true/false）
- **__check_rule_result_msg**: 校验错误信息汇总

## 特殊功能
- 支持预定义校验规则库
- 支持自定义校验表达式
- 支持批量数据校验
- 提供详细的错误定位信息
- 支持多规则组合校验