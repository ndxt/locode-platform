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