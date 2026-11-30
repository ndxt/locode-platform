# 数据处理节点

所属领域：dde。更新日期：2026-10-21；当前Java/Gateway合同为真源。保留调用表和阅读示例，原运行实现叙述由源码替代；算子全集不由旧章节数量限定。


数据处理节点用于对流程中的数据集进行转换、过滤、计算、合并等操作。这些节点不直接访问数据库,而是在内存中对已有的数据集进行处理。

四个常用算子的选用：`map` 将一个主输入映射成新数据集；`append` 在已有目标中派生或覆盖字段；`define-data` 从请求、会话及其他已有数据集中组装新格式；`assignment` 只向其他节点已存在的数据集或其字段赋值，不能以自身节点 ID 为目标。新建数据集使用 `define-data`，下游读取被赋值目标，而不是 assignment 节点 ID。内建当前用户数据为 `__session_user`。

---

## 4.6.1 map -- 字段映射节点

### 功能说明

map 节点以一个主输入对象或数组逐行生成新结果，只保留映射字段并保存到当前节点 ID，不回写输入。表达式可用 `__.` 访问其他已有全局数据集，但不自动关联多个数组。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `data` | object | 是 | 输入数据集,使用 variable 格式引用 |
| `fieldMap` | object | 是 | key 为输出字段名，value 为逐行表达式字符串；也支持 list-as-map 的 key/value 行 |
| `normalize` | object/array | 否 | 对映射结果应用受限标准化函数：`trim`、`lower`、`upper`、`collapseWhitespace`、`nullIfBlank`、`string`、`number`、`coalesce:默认值` |

**fieldMap 映射规则:**

fieldMap 中的每个条目定义一个输出字段:

- key：输出的新字段名。
- value：直接写逐行表达式，不加 `=` 或 `template` 包装；`list-as-map` 也使用 `value` 保存表达式字符串，避免按根上下文提前求值。

表达式语法支持:
- 字段引用：`sourceField`
- 算术运算：`price * quantity`
- 条件表达式：`if(score >= 60, "及格", "不及格")`
- 全局数据：`__.rates.exchangeRate`
- 内置函数：`formatdate(createTime, "yyyy-MM-dd")`

### 示例

**示例 1: 字段重命名和计算**

```json
{
  "nodeId": "map_001",
  "nodeType": "map",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "orderList"
    },
    "fieldMap": {
      "订单编号": "orderNo",
      "客户名称": "customerName",
      "商品总价": "price * quantity",
      "折扣价": "price * quantity * discount",
      "下单日期": "formatdate(createTime, \"yyyy-MM-dd\")"
    }
  }
}
```

输入数据:

```json
[
  { "orderNo": "A001", "customerName": "张三", "price": 100, "quantity": 2, "discount": 0.9, "createTime": "2025-06-15 10:30:00" },
  { "orderNo": "A002", "customerName": "李四", "price": 200, "quantity": 1, "discount": 0.85, "createTime": "2025-06-16 14:20:00" }
]
```

输出数据:

```json
[
  { "订单编号": "A001", "客户名称": "张三", "商品总价": 200, "折扣价": 180, "下单日期": "2025-06-15" },
  { "订单编号": "A002", "客户名称": "李四", "商品总价": 200, "折扣价": 170, "下单日期": "2025-06-16" }
]
```

**示例 2: 条件表达式**

```json
{
  "nodeId": "map_002",
  "nodeType": "map",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "scoreList"
    },
    "fieldMap": {
      "studentName": "name",
      "totalScore": "score",
      "level": "if(score >= 90, \"优秀\", if(score >= 60, \"及格\", \"不及格\"))"
    }
  }
}
```

---

## 4.6.2 filter -- 过滤节点

### 功能说明

filter 节点根据表达式条件过滤数据集中的记录,保留满足条件的记录,移除不满足条件的记录。类似于 SQL 中的 `WHERE` 子句。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `data` | object | 是 | 输入数据集,使用 variable 格式引用 |
| `filters` | array | 是 | 过滤条件数组,每项包含 filter 和 description |

**filters 条件格式:**

```json
[
  {
    "filter": "表达式",
    "description": "条件描述(用于文档说明)"
  }
]
```

多个 filter 条件之间为 AND(与)关系,即记录必须同时满足所有条件才会被保留。

### 示例

**示例 1: 单条件过滤**

```json
{
  "nodeId": "filter_001",
  "nodeType": "filter",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "orderList"
    },
    "filters": [
      {
        "filter": "amount > 1000",
        "description": "筛选金额大于1000的订单"
      }
    ]
  }
}
```

**示例 2: 多条件组合过滤**

```json
{
  "nodeId": "filter_002",
  "nodeType": "filter",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "employeeList"
    },
    "filters": [
      {
        "filter": "age >= 25 && age <= 45",
        "description": "年龄在25到45岁之间"
      },
      {
        "filter": "status == \"active\"",
        "description": "在职状态"
      },
      {
        "filter": "department in [\"技术部\", \"产品部\"]",
        "description": "技术部或产品部"
      }
    ]
  }
}
```

**示例 3: 空值判断过滤**

```json
{
  "nodeId": "filter_003",
  "nodeType": "filter",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "dataList"
    },
    "filters": [
      {
        "filter": "email != null && email != \"\"",
        "description": "排除邮箱为空的记录"
      }
    ]
  }
}
```

---

## 4.6.3 append -- 追加字段节点

### 功能说明

append 节点在现有目标中派生或覆盖字段，保留其他字段并写回原目标；后续仍读取该目标数据集，不读取 append 节点 ID。它不是向数组追加记录。逐行表达式与 map 相同。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `targetData` | object | 是 | 其他已有目标数据集，使用 leftValue 格式 |
| `fieldMap` | object | 是 | 新增字段的映射,键为字段名,值为表达式字符串 |

### 示例

```json
{
  "nodeId": "append_001",
  "nodeType": "append",
  "callParams": {
    "targetData": { "__type__": "leftValue", "value": "orderList" },
    "fieldMap": {
      "totalAmount": "price * quantity",
      "formattedDate": "formatdate(createTime, \"yyyy年MM月dd日\")",
      "isUrgent": "priority == \"high\""
    }
  }
}
```

输入数据:

```json
[
  { "orderNo": "A001", "price": 100, "quantity": 2, "priority": "high", "createTime": "2025-06-15" }
]
```

输出数据(在原有字段基础上追加了新字段):

```json
[
  { "orderNo": "A001", "price": 100, "quantity": 2, "priority": "high", "createTime": "2025-06-15", "totalAmount": 200, "formattedDate": "2025年06月15日", "isUrgent": true }
]
```

---

## 4.6.4 assignment -- 赋值节点

### 功能说明

assignment 节点支持直接赋值、追加、合并、属性赋值和删除。目标须指向其他节点已创建的数据集或其字段。新建数据集使用 define-data。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `assignType` | string | 否 | 赋值类型，默认 assign，见下表 |
| `targetData` | object | 是 | 其他已有数据集或字段，使用 leftValue 格式 |
| `property` | string | 条件 | 属性赋值或删除指定属性时填写属性名 |
| `data` | any | 条件 | 除 delete 外必填。可直接写常量，也可用模板或变量，求值结果须为非 null |

**assignType 说明:**

| 值 | 说明 | 行为 |
|----|------|------|
| `assign` | 直接赋值 | 将 data 的值直接赋给 targetData 指定的变量 |
| `append` | 追加 | 将 data 追加到 targetData(数组类型)末尾 |
| `merge` | 合并 | 将 data 合并到 targetData(对象类型)中 |
| `property` | 属性赋值 | 将 data 的值写入 targetData 对象的指定属性，目标为集合时逐个设置其中的对象 |
| `delete` | 删除 | 指定 property 时删除对应属性；目标为整个数据集且省略 property 时删除数据集 |

### 示例

**示例 1: 直接赋值**

```json
{
  "nodeId": "assignment_001",
  "nodeType": "assignment",
  "callParams": {
    "assignType": "assign",
    "targetData": {
      "__type__": "leftValue",
      "value": "currentUser"
    },
    "data": {
      "userCode": "U001",
      "userName": "张三"
    }
  }
}
```

前提是 currentUser 已由其他节点创建；执行后覆盖该数据集。其余示例的 selectedItems、configData、orderInfo、tempData 同样必须先存在。

**示例 2: 追加数组元素**

```json
{
  "nodeId": "assignment_002",
  "nodeType": "assignment",
  "callParams": {
    "assignType": "append",
    "targetData": {
      "__type__": "leftValue",
      "value": "selectedItems"
    },
    "data": { "itemId": "ITM003", "name": "商品C", "price": 50 }
  }
}
```

**示例 3: 合并对象属性**

```json
{
  "nodeId": "assignment_003",
  "nodeType": "assignment",
  "callParams": {
    "assignType": "merge",
    "targetData": {
      "__type__": "leftValue",
      "value": "configData"
    },
    "data": { "theme": "dark", "language": "zh-CN" }
  }
}
```

将 data 中的属性合并到 configData 对象中,已有的同名属性会被覆盖,新增的属性会被添加。

**示例 4: 设置对象属性**

```json
{
  "nodeId": "assignment_004",
  "nodeType": "assignment",
  "callParams": {
    "assignType": "property",
    "targetData": {
      "__type__": "leftValue",
      "value": "orderInfo"
    },
    "property": "status",
    "data": "completed"
  }
}
```

等价于 `orderInfo.status = "completed"`。

**示例 5: 删除属性**

```json
{
  "nodeId": "assignment_005",
  "nodeType": "assignment",
  "callParams": {
    "assignType": "delete",
    "targetData": {
      "__type__": "leftValue",
      "value": "tempData"
    },
    "property": "password"
  }
}
```

删除 tempData 对象中的 password 属性。

---

## 4.6.5 check -- 校验节点

### 功能说明

check 节点用于对数据进行规则校验。它通过引用平台预定义的校验规则或内联定义校验规则,检查数据是否满足业务约束条件,并将校验结果写入流程上下文。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `targetData` | object | 是 | -- | 待校验的数据,使用 leftValue 格式引用 |
| `appendResult` | boolean | 否 | false | 是否将校验结果附加到数据中 |
| `resultFieldName` | string | 否 | "__check_rule_result" | 校验结果字段名 |
| `appendMsg` | boolean | 否 | false | 是否将校验消息附加到数据中 |
| `msgFieldName` | string | 否 | "__check_rule_result_msg" | 校验消息字段名 |
| `ruleRefTableMate` | string[] | 否 | [] | 引用元数据表的校验规则(表 ID 列表) |
| `checkRules` | array | 否 | [] | 内联定义的校验规则列表 |

**checkRules 规则格式:**

```json
{
  "checkField": "要校验的字段名",
  "ruleId": "校验规则 ID",
  "params": {
    "p1": "规则参数1",
    "p2": "规则参数2"
  }
}
```

保留 `ruleId` 的平台规则引用形式；也可以在同一 `checkRules` 数组中使用完整运行时规则，
但单个规则项不能混用两种形式：

```json
{
  "checkField": "amount",
  "ruleKey": "nonNegative",
  "ruleName": "非负数",
  "ruleFormula": "checkValue >= 0",
  "faultMessage": "金额必须为非负数",
  "params": {}
}
```

运行时公式只使用受限 `VariableFormula`，禁止 Java、反射、文件、网络和进程操作。平台规则
仅允许当前租户和 `system` 公共规则，`system` 租户不能读取其他租户规则；错误明细不携带完整
源记录。

### 示例

**示例 1: 引用元数据表规则校验**

```json
{
  "nodeId": "check_001",
  "nodeType": "check",
  "callParams": {
    "targetData": {
      "__type__": "leftValue",
      "value": "userInfo"
    },
    "appendResult": true,
    "resultFieldName": "__check_rule_result",
    "appendMsg": true,
    "msgFieldName": "__check_rule_result_msg",
    "ruleRefTableMate": ["T_USER_INFO"]
  }
}
```

此配置引用 T_USER_INFO 元数据表上定义的所有校验规则(如非空、长度、格式等),对 userInfo 数据进行校验。

**示例 2: 内联规则校验**

```json
{
  "nodeId": "check_002",
  "nodeType": "check",
  "callParams": {
    "targetData": {
      "__type__": "leftValue",
      "value": "orderData"
    },
    "appendResult": true,
    "resultFieldName": "checkPassed",
    "appendMsg": true,
    "msgFieldName": "checkMessage",
    "checkRules": [
      {
        "checkField": "amount",
        "ruleId": "RULE_MIN_VALUE",
        "params": { "p1": "0" }
      },
      {
        "checkField": "quantity",
        "ruleId": "RULE_MIN_VALUE",
        "params": { "p1": "1" }
      },
      {
        "checkField": "customerPhone",
        "ruleId": "RULE_REGEX",
        "params": { "p1": "^1[3-9]\\d{9}$" }
      },
      {
        "checkField": "email",
        "ruleId": "RULE_EMAIL"
      }
    ]
  }
}
```

校验结果会在 orderData 中附加两个字段:

```json
{
  "amount": 100,
  "quantity": 2,
  "customerPhone": "13800138000",
  "email": "test@example.com",
  "checkPassed": true,
  "checkMessage": "全部校验通过"
}
```

如果校验不通过:

```json
{
  "amount": -50,
  "quantity": 0,
  "customerPhone": "123",
  "email": "invalid",
  "checkPassed": false,
  "checkMessage": "金额不能小于0;数量不能小于1;手机号格式不正确;邮箱格式不正确"
}
```

**示例 3: 结合 branch 节点使用**

```
check_001 (校验数据)
  |
  v
branch_001 (判断 checkPassed)
  |
  +-- 校验通过 --> update_001 (保存数据)
  |
  +-- 校验不通过 --> results_error (返回 checkMessage)
```

---

## 4.6.6 stat -- 统计节点

### 功能说明

stat 节点对数据集进行分组统计计算,类似于 SQL 中的 `GROUP BY` 结合聚合函数。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `data` | object | 是 | 输入数据集,使用 variable 格式引用 |
| `groupBy` | string[] | 否 | 分组字段列表。为空时对整个数据集做聚合 |
| `calcFields` | array | 是 | 统计计算字段定义列表 |

**calcFields 统计字段格式:**

```json
{
  "targetField": "输出字段名",
  "statField": "统计源字段",
  "statType": "统计类型"
}
```

**statType 统计类型说明:**

| 值 | 说明 | SQL 等价 |
|----|------|----------|
| `count` | 计数 | COUNT(*) |
| `countDistinct` | 去重计数 | COUNT(DISTINCT field) |
| `min` | 最小值 | MIN(field) |
| `max` | 最大值 | MAX(field) |
| `mean` | 平均值 | AVG(field) |
| `sum` | 求和 | SUM(field) |
| `sumSq` | 平方和 | SUM(field * field) |
| `prod` | 乘积 | 所有值的连乘 |
| `sumLog` | 对数和 | SUM(LN(field)) |
| `geometricMean` | 几何平均 | EXP(SUM(LN(field)) / COUNT(*)) |
| `variance` | 方差 | VAR(field) |
| `gather` | 收集 | 将分组内所有值收集为数组 |
| `concat` | 拼接 | 将分组内所有值拼接为字符串 |

### 示例

**示例 1: 按部门统计员工信息**

```json
{
  "nodeId": "stat_001",
  "nodeType": "stat",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "employeeList"
    },
    "groupBy": ["department", "level"],
    "calcFields": [
      { "targetField": "headcount", "statField": "userId", "statType": "count" },
      { "targetField": "avgSalary", "statField": "salary", "statType": "mean" },
      { "targetField": "maxSalary", "statField": "salary", "statType": "max" },
      { "targetField": "minSalary", "statField": "salary", "statType": "min" },
      { "targetField": "totalSalary", "statField": "salary", "statType": "sum" }
    ]
  }
}
```

输入数据:

```json
[
  { "department": "技术部", "level": "P6", "userId": "U001", "salary": 25000 },
  { "department": "技术部", "level": "P6", "userId": "U002", "salary": 28000 },
  { "department": "技术部", "level": "P7", "userId": "U003", "salary": 35000 },
  { "department": "市场部", "level": "P6", "userId": "U004", "salary": 22000 }
]
```

输出数据:

```json
[
  { "department": "技术部", "level": "P6", "headcount": 2, "avgSalary": 26500, "maxSalary": 28000, "minSalary": 25000, "totalSalary": 53000 },
  { "department": "技术部", "level": "P7", "headcount": 1, "avgSalary": 35000, "maxSalary": 35000, "minSalary": 35000, "totalSalary": 35000 },
  { "department": "市场部", "level": "P6", "headcount": 1, "avgSalary": 22000, "maxSalary": 22000, "minSalary": 22000, "totalSalary": 22000 }
]
```

**示例 2: 全局统计(不分组)**

```json
{
  "nodeId": "stat_002",
  "nodeType": "stat",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "orderList"
    },
    "groupBy": [],
    "calcFields": [
      { "targetField": "totalOrders", "statField": "orderId", "statType": "count" },
      { "targetField": "totalAmount", "statField": "amount", "statType": "sum" },
      { "targetField": "uniqueCustomers", "statField": "customerId", "statType": "countDistinct" },
      { "targetField": "allTags", "statField": "tag", "statType": "gather" }
    ]
  }
}
```

不指定 groupBy 时,输出为单条记录,包含对整个数据集的聚合结果。

显式设置 `profile=true` 可切换为字段质量剖析模式，此时 `calcFields` 可以省略。输出仍是普通数据集，
每个字段一行，包含 count、null/blank、distinct、数值 min/max/mean/quantile、长度和受限 valueSample；
采样、distinct 和输入行数均有上限，不会把 profile 结果包装成新的 envelope。

**示例 3: 使用 concat 拼接和 gather 收集**

```json
{
  "nodeId": "stat_003",
  "nodeType": "stat",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "tagList"
    },
    "groupBy": ["categoryId"],
    "calcFields": [
      { "targetField": "tagNames", "statField": "tagName", "statType": "concat" },
      { "targetField": "tagArray", "statField": "tagName", "statType": "gather" }
    ]
  }
}
```

- `concat` 会将分组内的 tagName 值拼接为字符串,如 `"技术,产品,设计"`。
- `gather` 会将分组内的 tagName 值收集为数组,如 `["技术", "产品", "设计"]`。

---

## 4.6.7 join -- 关联节点

### 功能说明

join 节点将两个数据集按指定的关联键进行连接,支持五种连接方式,类似于 SQL 中的 JOIN 操作。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `data` | object | 是 | 左侧数据集,使用 variable 格式引用 |
| `data2` | object | 是 | 右侧数据集,使用 variable 格式引用 |
| `joinType` | string | 是 | 连接类型 |
| `primaryKeyMap` | object | 是 | 关联键映射,使用 list-as-map 格式 |

**joinType 连接类型说明:**

| 值 | 说明 | SQL 等价 | 行为 |
|----|------|----------|------|
| `inner` | 内连接 | INNER JOIN | 只保留两侧都匹配的记录 |
| `left` | 左连接 | LEFT JOIN | 保留左侧全部记录,右侧无匹配时填 null |
| `right` | 右连接 | RIGHT JOIN | 保留右侧全部记录,左侧无匹配时填 null |
| `outer` | 全外连接 | FULL OUTER JOIN | 保留两侧全部记录,无匹配的一侧填 null |
| `append` | 附加 | UNION ALL | 将右侧数据集追加到左侧(不需要关联键) |

**primaryKeyMap 关联键映射:**

定义左右两侧数据集的关联字段对应关系:

```json
{
  "__type__": "list-as-map",
  "value": [
    { "key": "左侧数据集字段名", "template": "右侧数据集字段名" }
  ]
}
```

### 示例

**示例 1: 内连接 -- 订单关联客户信息**

```json
{
  "nodeId": "join_001",
  "nodeType": "join",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "orderList"
    },
    "data2": {
      "__type__": "variable",
      "value": "customerList"
    },
    "joinType": "inner",
    "primaryKeyMap": {
      "__type__": "list-as-map",
      "value": [
        { "key": "customerId", "template": "custId" }
      ]
    }
  }
}
```

左侧 orderList:

```json
[
  { "orderId": "O001", "customerId": "C001", "amount": 500 },
  { "orderId": "O002", "customerId": "C002", "amount": 300 },
  { "orderId": "O003", "customerId": "C003", "amount": 200 }
]
```

右侧 customerList:

```json
[
  { "custId": "C001", "custName": "张三", "phone": "13800001111" },
  { "custId": "C002", "custName": "李四", "phone": "13800002222" }
]
```

内连接结果(仅保留匹配的记录):

```json
[
  { "orderId": "O001", "customerId": "C001", "amount": 500, "custName": "张三", "phone": "13800001111" },
  { "orderId": "O002", "customerId": "C002", "amount": 300, "custName": "李四", "phone": "13800002222" }
]
```

**示例 2: 左连接 -- 保留所有订单**

将上述 inner 改为 `left`,结果:

```json
[
  { "orderId": "O001", "customerId": "C001", "amount": 500, "custName": "张三", "phone": "13800001111" },
  { "orderId": "O002", "customerId": "C002", "amount": 300, "custName": "李四", "phone": "13800002222" },
  { "orderId": "O003", "customerId": "C003", "amount": 200, "custName": null, "phone": null }
]
```

**示例 3: 多键关联**

```json
{
  "nodeId": "join_002",
  "nodeType": "join",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "scoreList"
    },
    "data2": {
      "__type__": "variable",
      "value": "subjectList"
    },
    "joinType": "inner",
    "primaryKeyMap": {
      "__type__": "list-as-map",
      "value": [
        { "key": "classId", "template": "classId" },
        { "key": "subjectCode", "template": "code" }
      ]
    }
  }
}
```

**示例 4: 附加(UNION ALL)**

```json
{
  "nodeId": "join_003",
  "nodeType": "join",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "sales2024"
    },
    "data2": {
      "__type__": "variable",
      "value": "sales2025"
    },
    "joinType": "append"
  }
}
```

append 类型不需要 primaryKeyMap,它直接将右侧数据追加到左侧数据集的末尾。

---

## 4.6.8 union -- 并集节点

### 功能说明

union 节点对两个数据集取并集,合并所有记录并去除重复项。

### 行为

等同于 SQL 的 `UNION`(去重)。两个数据集的字段结构应一致。

### 示例

```json
{
  "nodeId": "union_001",
  "nodeType": "union",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "listA"
    },
    "data2": {
      "__type__": "variable",
      "value": "listB"
    }
  }
}
```

listA: `[{id:1, name:"A"}, {id:2, name:"B"}]`
listB: `[{id:2, name:"B"}, {id:3, name:"C"}]`
结果: `[{id:1, name:"A"}, {id:2, name:"B"}, {id:3, name:"C"}]`

---

## 4.6.9 intersect -- 交集节点

### 功能说明

intersect 节点对两个数据集取交集,保留同时存在于两个数据集中的记录。

### 行为

等同于 SQL 的 `INTERSECT`。

### 示例

```json
{
  "nodeId": "intersect_001",
  "nodeType": "intersect",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "listA"
    },
    "data2": {
      "__type__": "variable",
      "value": "listB"
    }
  }
}
```

listA: `[{id:1, name:"A"}, {id:2, name:"B"}, {id:3, name:"C"}]`
listB: `[{id:2, name:"B"}, {id:3, name:"C"}, {id:4, name:"D"}]`
结果: `[{id:2, name:"B"}, {id:3, name:"C"}]`

---

## 4.6.10 minus -- 差集节点

### 功能说明

minus 节点对两个数据集取差集,保留存在于第一个数据集但不存在于第二个数据集中的记录。

### 行为

等同于 SQL 的 `EXCEPT` 或 `MINUS`。

### 示例

```json
{
  "nodeId": "minus_001",
  "nodeType": "minus",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "listA"
    },
    "data2": {
      "__type__": "variable",
      "value": "listB"
    }
  }
}
```

listA: `[{id:1, name:"A"}, {id:2, name:"B"}, {id:3, name:"C"}]`
listB: `[{id:2, name:"B"}, {id:4, name:"D"}]`
结果: `[{id:1, name:"A"}, {id:3, name:"C"}]`

---

## 4.6.11 compare -- 比较节点

### 功能说明

compare 节点对两个数据集进行比较,识别出新增、删除和修改的记录。常用于数据同步场景,判断源数据与目标数据之间的差异。

### 行为

compare 节点会比较两个数据集中的记录,输出比较结果,通常包含三部分:
- **新增记录**: 存在于 data 但不存在于 data2 中的记录。
- **删除记录**: 存在于 data2 但不存在于 data 中的记录。
- **修改记录**: 主键相同但内容有变化的记录。

集合模式配置 `keyFields` 对齐记录，可选 `compareFields`、数值 `tolerance` 和 `maxDetails`。
输出包含 `summary`、`missing`、`extra`、`changed`，超过明细上限只标记截断，不输出完整敏感记录。

### 示例

```json
{
  "nodeId": "compare_001",
  "nodeType": "compare",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "newData"
    },
    "data2": {
      "__type__": "variable",
      "value": "oldData"
    }
  }
}
```

典型场景: 比较本次导入的数据与数据库中的已有数据,自动识别需要新增、更新和删除的记录。

---

## 4.6.12 sort -- 排序节点

### 功能说明

sort 节点对数据集按指定字段进行排序。

### 示例

```json
{
  "nodeId": "sort_001",
  "nodeType": "sort",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "employeeList"
    },
    "sortFields": [
      { "field": "department", "order": "asc" },
      { "field": "salary", "order": "desc" }
    ]
  }
}
```

先按部门升序排列,部门相同的再按薪资降序排列。

---

## 4.6.13 sortAsTree -- 树形排序节点

### 功能说明

sortAsTree 节点对具有父子关系的数据按树形结构进行排序。根据父节点 ID 字段确定层级关系,按层级从上到下排列。

实际关系由 `parentExpress`/`childExpress` 表达式确定。可选 `maxDepth`、`maxNodes` 限制深度和节点数；
检测到环或超过限制时节点失败，森林和孤儿节点语义保持不变。

### 示例

```json
{
  "nodeId": "sortAsTree_001",
  "nodeType": "sortAsTree",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "menuList"
    },
    "idField": "menuId",
    "parentField": "parentId",
    "sortField": "orderNo",
    "sortOrder": "asc"
  }
}
```

将菜单列表按树形层级排序,同一层级内按 orderNo 升序排列。

---

## 4.6.14 toTree -- 转树形结构节点

### 功能说明

toTree 节点将扁平的列表数据转换为树形嵌套结构。每条记录通过父节点 ID 找到其父记录,形成树形层级。

实际关系由 `parentExpress`/`childExpress` 表达式确定。可选 `maxDepth`、`maxNodes` 限制深度和节点数，
环会以安全诊断失败；`childrenFiled`（默认 `children`）和森林语义保持兼容。

### 示例

```json
{
  "nodeId": "toTree_001",
  "nodeType": "toTree",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "departmentList"
    },
    "idField": "deptId",
    "parentField": "parentId",
    "childrenField": "children",
    "rootValue": "0"
  }
}
```

输入数据:

```json
[
  { "deptId": "D001", "deptName": "总部", "parentId": "0" },
  { "deptId": "D002", "deptName": "技术部", "parentId": "D001" },
  { "deptId": "D003", "deptName": "市场部", "parentId": "D001" },
  { "deptId": "D004", "deptName": "前端组", "parentId": "D002" }
]
```

输出数据:

```json
[
  {
    "deptId": "D001",
    "deptName": "总部",
    "parentId": "0",
    "children": [
      {
        "deptId": "D002",
        "deptName": "技术部",
        "parentId": "D001",
        "children": [
          { "deptId": "D004", "deptName": "前端组", "parentId": "D002", "children": [] }
        ]
      },
      { "deptId": "D003", "deptName": "市场部", "parentId": "D001", "children": [] }
    ]
  }
]
```

---

## 4.6.15 crossTable -- 交叉表节点

### 功能说明

crossTable 节点将数据集转换为交叉表(透视表)格式,类似于 Excel 的数据透视表功能。

### 示例

```json
{
  "nodeId": "crossTable_001",
  "nodeType": "crossTable",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "salesData"
    },
    "rowField": "department",
    "columnField": "quarter",
    "valueField": "amount",
    "statType": "sum"
  }
}
```

输入数据(长表):

```json
[
  { "department": "技术部", "quarter": "Q1", "amount": 100 },
  { "department": "技术部", "quarter": "Q2", "amount": 150 },
  { "department": "市场部", "quarter": "Q1", "amount": 200 },
  { "department": "市场部", "quarter": "Q2", "amount": 180 }
]
```

输出数据(宽表/交叉表):

```json
[
  { "department": "技术部", "Q1": 100, "Q2": 150 },
  { "department": "市场部", "Q1": 200, "Q2": 180 }
]
```

---

## 4.6.16 interLine -- 跨行计算节点

### 功能说明

interLine 节点用于在数据集中进行跨行计算,支持类似 SQL 窗口函数中的 LAG(向前取值)和 LEAD(向后取值)操作。

### 示例

```json
{
  "nodeId": "interLine_001",
  "nodeType": "interLine",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "monthlySales"
    },
    "partitionFields": ["productId"],
    "orderField": "month",
    "calculations": [
      { "type": "lag", "offset": 1, "sourceField": "amount", "targetField": "lastMonthAmount" },
      { "type": "lead", "offset": 1, "sourceField": "amount", "targetField": "nextMonthAmount" }
    ]
  }
}
```

输入数据:

```json
[
  { "productId": "P001", "month": "2025-01", "amount": 100 },
  { "productId": "P001", "month": "2025-02", "amount": 120 },
  { "productId": "P001", "month": "2025-03", "amount": 150 }
]
```

输出数据:

```json
[
  { "productId": "P001", "month": "2025-01", "amount": 100, "lastMonthAmount": null, "nextMonthAmount": 120 },
  { "productId": "P001", "month": "2025-02", "amount": 120, "lastMonthAmount": 100, "nextMonthAmount": 150 },
  { "productId": "P001", "month": "2025-03", "amount": 150, "lastMonthAmount": 120, "nextMonthAmount": null }
]
```

---

## 4.6.17 defineData -- 数据生成节点

### 功能说明

defineData 节点通过 JSONTransformer 模板引擎将 bizModel 中的源数据转换为目标数据结构，生成新的数据集。模板语法支持字段映射、表达式计算、数组循环等，适用于数据结构变换、字段提取、格式转换等场景。

### 调用参数

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `jsonValue` | string / object | 是 | JSON 转换模板。若为字符串则以 `{` 或 `[` 开头时先解析为 JSON 对象，否则直接作为模板字符串。模板语法遵循 `JSONTransformer` 规范（见下方说明） |

### JSONTransformer 模板语法

**键（key）修饰符：**

| 修饰符 | 格式 | 说明 |
|--------|------|------|
| 普通 key | `key` | 在目标 JSON 中保留该 key |
| 占位合并 | `@key` | 若 value 是对象则合并到当前对象；否则输出去掉 `@` 的 key |
| 数组循环 | `#expr` | expr 必须返回集合，逐条迭代生成数组。建议 `#key` 作为对象唯一 key |

**值（value）修饰符：**

| 修饰符 | 格式 | 说明 |
|--------|------|------|
| 模板字符串 | `"文本{expr}"` | `{expr}` 被计算后替换，支持拼接 |
| 字面量字符串 | `"@xxx"` | 输出去掉 `@` 的原始字符串，不做表达式计算 |
| 表达式求值 | `"=expr"` | 直接计算表达式，返回计算结果（可为数值/对象/布尔等） |
| 模板+求值 | `"#expr"` | 先做模板字符串替换，再计算表达式 |

**循环规则（`#expr` key）：**

- expr 取到集合后逐条迭代生成数组。
- value 若为 `"."` 或空白，直接输出当前项；否则对 value 继续套用模板。
- 循环内可用作用域变量：
  - `.field` — 当前项属性
  - `..field` — 父级循环项属性
  - `__.field` — 根数据（bizModel）属性
  - `__row_index` / `__row_count` — 当前索引与总数

**空值处理：**

- value 结果为 null 时，对象字段会被移除；数组中 null 会被跳过。
- 想输出空字符串请使用 `"@"`。

### 示例

**示例 1：简单数据提取**

将 bizModel 中的 `userName` 和 `userAge` 映射为新数据集：

```json
{
  "nodeId": "user_info",
  "nodeType": "defineData",
  "callParams": {
    "jsonValue": {
      "name": "{userName}",
      "age": "=userAge"
    }
  }
}
```

**示例 2：数组循环转换**

遍历 bizModel 中的订单列表，提取每条记录的 id 和金额：

```json
{
  "nodeId": "order_summary",
  "nodeType": "defineData",
  "callParams": {
    "jsonValue": {
      "#orders": {
        "orderId": "{.id}",
        "amount": "=.amount"
      }
    }
  }
}
```

**示例 3：从根数据引用**

在循环中引用 bizModel 根级别的全局配置：

```json
{
  "nodeId": "order_with_config",
  "nodeType": "defineData",
  "callParams": {
    "jsonValue": {
      "#orders": {
        "orderId": "{.id}",
        "currency": "{__.currency}",
        "index": "={__row_index}"
      }
    }
  }
}
```

---

## 4.6.18 script -- 脚本节点

### 功能说明

script 节点执行 JavaScript 或 Python 脚本代码，用于实现复杂的数据处理逻辑。当内置的节点类型无法满足业务需求时，可以通过编写脚本扩展处理能力。脚本必须定义 `runOpt(bizModel)` 函数，引擎调用该函数并传入当前业务模型数据。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `scriptType` | string | 否 | `"js"` | 脚本语言类型，可选 `"js"` 或 `"python"` |
| `scriptText` | string | 是 | `""` | 脚本代码，必须包含 `runOpt(bizModel)` 函数 |

### 行为说明

- `scriptType` 为 `"js"` 时使用 GraalJS：编译引擎共享，每次执行使用独立上下文，并在成功或失败后关闭；为 `"python"` 时使用 `PythonRuntimeContext`（Jython）。
- 引擎编译脚本后调用 `runOpt(bizModel)` 函数，传入当前 BizModel 对象。
- 若 `runOpt` 返回非 null 结果，则将返回值存为该节点的数据集（以节点 ID 为 key）。
- JavaScript 返回值及写入业务模型的数据会在关闭上下文前转换为独立的 Java 数据，后续节点可继续读取；可传递对象、数组、基本值和已有 Java 数据对象，不支持将 JavaScript 函数作为节点数据保存。脚本编译和执行错误会正常上报为节点失败。
- 若 `scriptText` 为空则直接返回成功（数据集计数为 0）。

### 示例

**示例 1：JavaScript 脚本 -- 计算订单总额**

```json
{
  "nodeId": "calc_total",
  "nodeType": "script",
  "callParams": {
    "scriptType": "js",
    "scriptText": "function runOpt(bizModel) { var orders = bizModel.getDataSet('orders'); var total = 0; for (var i = 0; i < orders.length; i++) { total += orders[i].amount; } return { totalAmount: total, orderCount: orders.length }; }"
  }
}
```

**示例 2：Python 脚本 -- 数据过滤**

```json
{
  "nodeId": "filter_users",
  "nodeType": "script",
  "callParams": {
    "scriptType": "python",
    "scriptText": "def runOpt(bizModel):\n    users = bizModel.getDataSet('all_users')\n    return [u for u in users if u.get('age', 0) >= 18]"
  }
}
```

**注意事项:**

- Python 脚本运行需要 `jython-standalone` 依赖。
- 脚本中不建议执行数据库操作，应使用专用的数据库节点。
- `runOpt` 函数的参数为 `bizModel` 对象，通过其方法访问和操作数据。

---

## 4.6.19 encrypt -- 加密节点

### 功能说明

encrypt 节点对指定数据进行加密处理,支持 AES、SM2、SM4、AES_CBC、SM4_CBC 五种加密算法。加密对象可以是整个数据集、指定字段或文件内容。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `data` | variable | 是 | -- | 待加密的数据源 |
| `encryptObject` | string | 否 | `dataSet` | 加密对象: `field`(字段) / `file`(文件) / `dataSet`(整个数据集) |
| `plainField` | string | 条件 | -- | 待加密的字段名,encryptObject=field 时必填 |
| `cipherField` | string | 条件 | -- | 加密后密文字段名,encryptObject=field 时必填 |
| `algorithm` | string | 否 | `AES` | 加密算法: `AES` / `SM2` / `SM4` / `AES_CBC` / `SM4_CBC` |
| `password` | string | 条件 | -- | 密钥,AES_CBC/SM4_CBC 时密码长度为 32 字节 |
| `encodeType` | string | 否 | `raw` | 密文编码方式: `raw`(原始字节) / `base64` / `hex` |

### 行为说明

- `encryptObject=dataSet`: 将整个数据集序列化为 JSON 后加密,结果替换原数据集。
- `encryptObject=field`: 遍历数据列表,对每条记录的 `plainField` 字段值加密,写入 `cipherField` 字段。
- `encryptObject=file`: 对文件内容(`fileContent`字段)进行加密,密文写回 `fileContent` 并更新 `fileSize`。

### 示例

**示例 1: 加密整个数据集**

```json
{
  "nodeId": "encrypt_dataset",
  "nodeType": "encrypt",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "sensitiveData"
    },
    "encryptObject": "dataSet",
    "algorithm": "AES",
    "encodeType": "base64"
  }
}
```

**示例 2: 加密指定字段**

```json
{
  "nodeId": "encrypt_field",
  "nodeType": "encrypt",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "userList"
    },
    "encryptObject": "field",
    "plainField": "idCard",
    "cipherField": "idCardCipher",
    "algorithm": "SM4",
    "encodeType": "hex"
  }
}
```

---

## 4.6.20 decipher -- 解密节点

### 功能说明

decipher 节点对加密数据进行解密处理,支持与 encrypt 节点相同的五种算法。解密对象可以是整个数据集、指定字段或文件内容。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `data` | variable | 是 | -- | 待解密的数据源 |
| `decipherObject` | string | 否 | `dataSet` | 解密对象: `field`(字段) / `file`(文件) / `dataSet`(整个数据集) |
| `cipherField` | string | 条件 | -- | 待解密的密文字段名,decipherObject=field 时必填 |
| `plainField` | string | 条件 | -- | 解密后明文字段名,decipherObject=field 时必填 |
| `algorithm` | string | 否 | `AES` | 解密算法: `AES` / `SM2` / `SM4` / `AES_CBC` / `SM4_CBC` |
| `password` | string | 条件 | -- | 密钥,AES_CBC/SM4_CBC 时密码长度为 32 字节 |
| `encodeType` | string | 否 | `raw` | 密文编码方式: `raw` / `base64` / `hex` |

### 示例

**示例 1: 解密整个数据集**

```json
{
  "nodeId": "decipher_dataset",
  "nodeType": "decipher",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "encryptedData"
    },
    "decipherObject": "dataSet",
    "algorithm": "AES",
    "encodeType": "base64"
  }
}
```

**示例 2: 解密指定字段**

```json
{
  "nodeId": "decipher_field",
  "nodeType": "decipher",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "userList"
    },
    "decipherObject": "field",
    "cipherField": "idCardCipher",
    "plainField": "idCard",
    "algorithm": "SM4",
    "encodeType": "hex"
  }
}
```

---

## 4.6.21 desensitize -- 脱敏节点

### 功能说明

desensitize 节点对目标数据中的敏感字段进行脱敏处理,如手机号掩码、身份证号掩码等。脱敏操作直接在原数据集上修改。

### 调用参数

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `targetData` | leftValue | 是 | 目标数据,使用 leftValue 格式指向需要脱敏的数据集 |
| `desensitizeFields` | list-as-map / variable | 是 | 保留字段到规则映射；也可引用运行时 Map 或规则行数组 |

**desensitizeFields 格式:**

```json
{
  "__type__": "list-as-map",
  "value": [
    { "key": "字段名", "value": "脱敏规则" }
  ]
}
```

也可以继续使用同一个 `desensitizeFields` 参数引用运行时规则，不需要改成新的参数名：

```json
{
  "__type__": "variable",
  "value": "desensitizeRuleData"
}
```

`desensitizeRuleData` 可以是 `{ "phone": "phone" }` 形式的 Map，也可以是下列规则行数组：

```json
[
  { "field": "phone", "rule": "phone" },
  { "field": "idCard", "rule": "id_card" }
]
```

运行时规则行也兼容 `key/value` 字段名。字段重复、字段名为空或规则未知时，节点会在修改
目标数据前失败。

### 示例

```json
{
  "nodeId": "desensitize_001",
  "nodeType": "desensitize",
  "callParams": {
    "targetData": {
      "__type__": "leftValue",
      "value": "userList"
    },
    "desensitizeFields": {
      "__type__": "list-as-map",
      "value": [
        { "key": "phone", "value": "phone" },
        { "key": "idCard", "value": "idCard" },
        { "key": "email", "value": "email" }
      ]
    }
  }
}
```

脱敏效果示例:
- phone: `13800138000` -> `138****8000`
- idCard: `110101199001011234` -> `110101****1234`
- email: `user@example.com` -> `u***@example.com`

---

## 4.6.22 signature -- 数据签名与验证节点

### 功能说明

signature 节点用于数据的数字签名和签名验证,当前使用 SM2_WITH_SM3 算法。支持对数据对象或文件进行签名/验证操作。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `dataType` | string | 否 | `data` | 数据类型: `data`(数据对象) / `file`(文件) |
| `data` | variable | 条件 | -- | 待签名/验证的数据,dataType=data 时有效 |
| `file` | file | 条件 | -- | 待签名/验证的文件数据,dataType=file 时有效 |
| `optType` | string | 否 | `sign` | 操作类型: `sign`(签名) / `verify`(验证) |
| `password` | string | 是 | -- | 签名时为私钥,验证时为公钥 |
| `encodeType` | string | 否 | `HEX` | 签名值编码方式: `raw` / `base64` / `hex` |
| `signatureValue` | string | 条件 | -- | 待验证的签名值,仅 optType=verify 时必填 |

### 行为说明

- `optType=sign`: 使用私钥对数据签名,结果(签名值)存为该节点的数据集。
- `optType=verify`: 使用公钥验证签名,结果为布尔值(`true`/`false`)存为该节点的数据集。

### 示例

**示例 1: 数据签名**

```json
{
  "nodeId": "sign_data",
  "nodeType": "signature",
  "callParams": {
    "dataType": "data",
    "data": {
      "__type__": "variable",
      "value": "contractData"
    },
    "optType": "sign",
    "password": "privateKeyString",
    "encodeType": "HEX"
  }
}
```

返回数据: 签名值字符串(HEX 编码)。

**示例 2: 签名验证**

```json
{
  "nodeId": "verify_sign",
  "nodeType": "signature",
  "callParams": {
    "dataType": "data",
    "data": {
      "__type__": "variable",
      "value": "contractData"
    },
    "optType": "verify",
    "password": "publicKeyString",
    "encodeType": "HEX",
    "signatureValue": "=sign_data"
  }
}
```

返回数据: 布尔值,`true` 表示验证通过,`false` 表示验证失败。
