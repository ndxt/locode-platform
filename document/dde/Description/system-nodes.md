# 系统功能节点

所属领域：dde。更新日期：2026-10-14；当前Java/Gateway合同为真源。保留调用表和阅读示例，原运行实现叙述由源码替代；算子全集不由旧章节数量限定。


系统功能节点提供平台内置的业务能力,包括数据字典、通知、日志、序列号、会话管理、工作日历、组织架构和用户管理等。所有节点实现均位于 `bizopt/system/` 目录下,对应的节点类型(nodeType)分别为: dictionary、dictManager、notice、logWrite、logQuery、serialNumber、sessionData、workCalendar、unitFilter、userFilter、userManager、unitManager、userRoleM、userUnitM、userRoleQ、userUnitQ。

---

## 4.9.1 dictionary -- 数据字典节点

### 功能说明

dictionary 节点用于查询平台数据字典,获取预定义的枚举值列表。支持普通列表和树形结构两种返回格式。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `catalog` | string | 是 | -- | 字典类别代码 |
| `asTree` | boolean | 否 | false | 是否返回树形结构 |

### 示例

```json
{
  "nodeId": "dict_status",
  "nodeType": "dictionary",
  "callParams": {
    "catalog": "ORDER_STATUS",
    "asTree": false
  }
}
```

---

## 4.9.2 notice -- 消息通知节点

### 功能说明

notice 节点用于发送系统通知消息,支持内部消息和邮件两种发送方式。系统内用户支持批量发送,系统外用户仅支持单个发送。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `sendType` | string | 否 | `I` | 发送类型: `email`(邮件) / `inner`(内部消息) |
| `userType` | string | 否 | -- | 接收用户类别: `system`(系统内用户) / `extra`(系统外用户) |
| `receivers` | string / array | 是 | -- | 接收用户代码列表,多个用逗号分隔或数组形式,userType=system 时有效 |
| `subject` | string | 是 | -- | 消息主题 |
| `content` | string | 是 | -- | 消息内容 |
| `msgType` | string | 否 | `msg` | 消息类别: `message`(消息) / `notify`(通知) / `warning`(警告) |
| `optTag` | string | 否 | -- | 关联业务主键 |
| `extraParams` | any | 否 | -- | 其他参数,转换为字符串长度不超过 500 |

### 示例

```json
{
  "nodeId": "notify_approval",
  "nodeType": "notice",
  "callParams": {
    "sendType": "inner",
    "userType": "system",
    "receivers": "U001,U002,U003",
    "subject": "订单审批通知",
    "content": "订单 {orderNo} 已提交审批,请及时处理。",
    "msgType": "notify",
    "optTag": "=orderData.orderId"
  }
}
```

---

## 4.9.3 logWrite -- 日志写入节点

### 功能说明

logWrite 节点用于向平台操作日志中写入自定义日志记录。支持普通日志和数据差异对比日志两种模式,常用于关键业务操作的审计追踪。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `logType` | string | 否 | `normal` | 日志类型: `compare`(差异比较) / `normal`(普通日志) |
| `logLevel` | number | 否 | 0 | 日志级别: 0(信息) / 1(错误) / 2(警告) / 3(调试) / 4(同机构可见) / 5(仅自己可见) |
| `optTag` | string | 是 | -- | 业务标签,业务对象的关键字,不能为空 |
| `optMethod` | string | 否 | 当前 apiId | 操作方法 |
| `optContent` | string | 是 | -- | 日志内容描述,不能为空 |
| `unitCode` | string | 否 | -- | 日志归属部门 |
| `newValue` | any | 否 | -- | 新值(更新后的值),logType=compare 时使用 |
| `oldValue` | any | 否 | -- | 旧值(更新前的值),logType=compare 时使用 |

### 示例

```json
{
  "nodeId": "log_export",
  "nodeType": "logWrite",
  "callParams": {
    "logType": "normal",
    "logLevel": 0,
    "optTag": "=orderData.orderId",
    "optContent": "导出订单数据"
  }
}
```

---

## 4.9.4 logQuery -- 日志查询节点

### 功能说明

logQuery 节点用于查询平台操作日志记录。通过 queryParams 传入过滤条件,支持语义后缀查询。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `queryParams` | list-as-map | 否 | -- | 日志查询过滤条件,key 支持语义后缀 |

### 示例

```json
{
  "nodeId": "log_query",
  "nodeType": "logQuery",
  "callParams": {
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        { "key": "optTag", "value": "=orderData.orderId" },
        { "key": "logLevel", "value": "1" }
      ]
    }
  }
}
```

---

## 4.9.5 serialNumber -- 序列号节点

### 功能说明

serialNumber 节点用于生成或预览业务序列号(流水号)。支持按年、月、周、日等周期自动重置序号,并支持自定义模板。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `codeCode` | string | 是 | -- | 序列号代码 |
| `optTye` | string | 否 | `new` | 操作类型: `new`(生成) / `view`(预览,不消耗序号) |
| `baseDateType` | string | 否 | `Y` | 基准日期类型: `Y`(年) / `M`(月) / `W`(周) / `D`(日) / `N`(无周期) |
| `lshField` | string | 否 | `lsh` | 返回结果中序列号字段名 |
| `owner` | string | 否 | -- | 序列号拥有者代码 |
| `isBaseDate` | boolean | 否 | false | 是否使用自定义基准日期 |
| `codeBaseDate` | string | 否 | 当前时间 | 自定义基准日期 |
| `template` | string | 否 | -- | 序列号模板,支持变量替换 |

### 示例

```json
{
  "nodeId": "gen_order_no",
  "nodeType": "serialNumber",
  "callParams": {
    "codeCode": "ORDER_NO",
    "optTye": "new",
    "baseDateType": "D",
    "lshField": "orderNo"
  }
}
```

返回数据示例: `{"orderNo": "ORD202506150001"}`

---

## 4.9.6 sessionData -- 会话数据节点

### 功能说明

sessionData 节点用于管理当前用户会话,支持登录、登出、踢出其他会话和修改会话数据等操作。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `optType` | string | 否 | -- | 操作类型: `login` / `logout` / `kickOthers` / `sessionData` |
| `userId` | string | 条件 | -- | 用户标识(登录名/userCode/电话/emailId),optType=login 时有效 |
| `sessionData` | object | 条件 | -- | 会话数据 JSON,optType=sessionData 时有效 |

### 示例

```json
{
  "nodeId": "session_login",
  "nodeType": "sessionData",
  "callParams": {
    "optType": "login",
    "userId": "zhangsan"
  }
}
```

---

## 4.9.7 workCalendar -- 工作日历节点

### 功能说明

workCalendar 节点用于工作日历相关计算,包括判断是否工作日、计算工作日天数、计算工作日截止日期等。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `calcType` | string | 是 | -- | 计算类型,见下表 |
| `startDate` | string | 是 | -- | 开始日期 |
| `endDate` | string | 条件 | -- | 结束日期,部分 calcType 时必填 |
| `timeLimit` | string | 条件 | -- | 时间期限,格式如 `5D` 表示 5 天,calcType=calcWorkingDeadline 时必填 |

**calcType 取值说明:**

| 值 | 说明 | 必填参数 |
|----|------|----------|
| `isWorkDay` | 判断是否为工作日 | startDate |
| `calcHolidays` | 计算假期天数 | startDate, endDate |
| `calcWorkDays` | 计算工作日天数 | startDate, endDate |
| `calcWorkingDeadline` | 计算工作日截止日期 | startDate, timeLimit |
| `rangeHolidays` | 查询日期范围内的假期 | startDate, endDate |
| `rangeWorkDays` | 查询日期范围内的工作日 | startDate, endDate |

### 示例

```json
{
  "nodeId": "check_workday",
  "nodeType": "workCalendar",
  "callParams": {
    "calcType": "isWorkDay",
    "startDate": "2025-06-15"
  }
}
```

---

## 4.9.8 unitFilter -- 机构过滤节点

### 功能说明

unitFilter 节点用于根据条件查询和过滤机构列表,支持表达式过滤、属性过滤和角色公式三种查询方式,可返回树形结构或包含子机构及用户列表。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `filterType` | string | 是 | -- | 查询方式: `express`(表达式) / `properties`(属性) / `roleFormula`(角色公式) |
| `unitFilter` | string | 条件 | -- | 机构过滤表达式,filterType=express 时有效 |
| `propertyFilter` | list-as-map | 条件 | -- | 机构属性过滤,key 支持语义后缀,filterType=properties 时有效 |
| `formulaCode` | string | 条件 | -- | 角色公式 ID,filterType=roleFormula 时有效 |
| `calcParams` | list-as-map | 否 | -- | 参数列表,filterType=roleFormula 或 express 时有效 |
| `includeSubUnits` | boolean | 否 | false | 是否包含子机构 |
| `includeUsers` | boolean | 否 | false | 是否包含用户列表 |
| `asTree` | boolean | 否 | false | 是否返回树形结构 |

### 示例

```json
{
  "nodeId": "filter_units",
  "nodeType": "unitFilter",
  "callParams": {
    "filterType": "properties",
    "propertyFilter": {
      "__type__": "list-as-map",
      "value": [
        { "key": "unitType", "value": "DEPARTMENT" },
        { "key": "unitName_lk", "value": "技术" }
      ]
    },
    "includeSubUnits": true,
    "asTree": false
  }
}
```

---

## 4.9.9 userFilter -- 用户过滤节点

### 功能说明

userFilter 节点用于根据条件查询和过滤用户列表,支持属性过滤、表达式过滤和角色公式三种查询方式。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `filterType` | string | 是 | -- | 过滤类型: `properties`(按属性) / `express`(表达式) / `roleFormula`(角色公式) |
| `userFilter` | string | 条件 | -- | 用户过滤表达式,filterType=express 时有效 |
| `propertyFilter` | list-as-map | 条件 | -- | 用户属性过滤,key 支持语义后缀,filterType=properties 时有效 |
| `formulaCode` | string | 条件 | -- | 角色公式 ID,filterType=roleFormula 时有效 |
| `calcParams` | list-as-map | 否 | -- | 参数列表,filterType=roleFormula 或 express 时有效 |

### 示例

```json
{
  "nodeId": "filter_users",
  "nodeType": "userFilter",
  "callParams": {
    "filterType": "properties",
    "propertyFilter": {
      "__type__": "list-as-map",
      "value": [
        { "key": "unitCode", "value": "D001" },
        { "key": "isActive", "value": "true" }
      ]
    }
  }
}
```

---

## 4.9.10 userManager -- 用户管理节点

### 功能说明

userManager 节点用于用户的创建、更新和删除操作。创建用户时需提供用户基本信息和机构关系,更新时需指定 userCode,删除时支持物理删除和逻辑删除。

`update` 只保存 `userInfo` 中明确提供的非 null 字段及原有更新人等字段，避免实体 getter 的默认值参与未提交字段的写入。例如只修改姓名不会把原有排序号改为默认的 1000；明确提供 `userOrder` 才会修改排序。null 仍沿用原有跳过语义，不表示清空。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `optType` | string | 是 | -- | 操作类型: `create` / `update` / `delete` / `changeStatus` / `resetPassword` / `changePassword` |
| `force` | boolean | 否 | false | 删除类型:true 物理删除 / false 逻辑删除,仅 optType=delete 时有效 |
| `userInfo` | variable | 是 | -- | 用户基本信息数据 |
| `userUnit` | variable | 条件 | -- | 用户机构关系数据,创建用户时必填 |

### 示例

**创建用户:**

```json
{
  "nodeId": "create_user",
  "nodeType": "userManager",
  "callParams": {
    "optType": "create",
    "userInfo": {
      "__type__": "variable",
      "value": "newUserInfo"
    },
    "userUnit": {
      "__type__": "variable",
      "value": "newUserUnit"
    }
  }
}
```

**删除用户:**

```json
{
  "nodeId": "delete_user",
  "nodeType": "userManager",
  "callParams": {
    "optType": "delete",
    "force": false,
    "userInfo": {
      "__type__": "variable",
      "value": "targetUser"
    }
  }
}
```

---

## 4.9.11 unitManager -- 机构管理节点

### 功能说明

unitManager 节点用于机构的创建、更新和删除操作。

`update` 明确修改 `unitInfo.parentUnit` 时，同事务更新当前机构的父编码、路径和所有后代路径，不新增 move 动作。未提供 `parentUnit` 时保持原层级；明确传 null 表示调整为顶层。新父机构必须存在且属于同一租户，不能是自身或后代。普通名称、说明等更新仍沿用现有行为。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `optType` | string | 是 | -- | 操作类型: `create` / `update` / `delete` |
| `unitInfo` | variable | 是 | -- | 机构信息数据 |

### 示例

```json
{
  "nodeId": "create_unit",
  "nodeType": "unitManager",
  "callParams": {
    "optType": "create",
    "unitInfo": {
      "__type__": "variable",
      "value": "newUnitInfo"
    }
  }
}
```

---

## 4.9.12 userRoleM -- 用户角色管理节点

### 功能说明

userRoleM 为执行 API 所属应用的租户有效成员添加或移除该应用的专属业务角色。服务端根据执行上下文确定应用和租户，并在写入事务内核对角色归属及人员任职。公共、匿名等系统保留角色和租户角色均不在维护范围。

`create` 继续使用保存关系的语义：已有同一 `userCode + roleCode` 时可更新备注，但保留原创建者、创建时间。`delete` 对不存在的关系直接返回，不因重复撤销而抛出空指针异常。节点仍只有 create/delete，不增加角色定义维护或新的返回包装。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `optType` | string | 是 | -- | 操作类型: `create`(创建) / `delete`(删除) |
| `userRole` | variable | 是 | -- | 用户角色关系数据,包含 userCode 和 roleCode |

### 示例

```json
{
  "nodeId": "assign_role",
  "nodeType": "userRoleM",
  "callParams": {
    "optType": "create",
    "userRole": {
      "__type__": "variable",
      "value": "roleData"
    }
  }
}
```

---

## 4.9.13 userUnitM -- 用户机构管理节点

### 功能说明

userUnitM 节点用于管理用户与机构的关联关系,支持创建、更新和删除用户机构关系。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `optType` | string | 是 | -- | 操作类型: `create` / `update` / `delete` |
| `userUnit` | variable | 是 | -- | 用户机构关系数据 |

### 示例

```json
{
  "nodeId": "assign_user_unit",
  "nodeType": "userUnitM",
  "callParams": {
    "optType": "create",
    "userUnit": {
      "__type__": "variable",
      "value": "userUnitData"
    }
  }
}
```

---

## 4.9.14 userRoleQ -- 用户角色查询节点

### 功能说明

userRoleQ 支持按租户或按应用查询指定用户的角色。`application` 仅返回有效租户成员在执行 API 所属应用中已获授的专属业务角色，公共、匿名等保留角色及租户角色均排除。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `queryType` | string | 否 | -- | 查询范围: `topUnit`(当前租户下) / `application`(当前应用下) |
| `userCode` | string | 是 | -- | 用户代码 |

### 示例

```json
{
  "nodeId": "query_user_roles",
  "nodeType": "userRoleQ",
  "callParams": {
    "queryType": "application",
    "userCode": "U001"
  }
}
```

---

## 4.9.15 userUnitQ -- 用户机构查询节点

### 功能说明

userUnitQ 节点用于查询用户的机构关系或机构下的用户列表。查询用户机构时传入 userCode,查询机构用户时传入 unitCode。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `queryType` | string | 是 | -- | 查询类型: `userUnit`(查询用户的机构) / `unitUser`(查询机构的用户) |
| `userCode` | string | 条件 | -- | 用户代码,queryType=userUnit 时必填 |
| `unitCode` | string | 条件 | -- | 机构代码,queryType=unitUser 时必填 |

### 示例

```json
{
  "nodeId": "query_user_units",
  "nodeType": "userUnitQ",
  "callParams": {
    "queryType": "userUnit",
    "userCode": "U001"
  }
}
```

---

## 4.9.16 dictManager -- 数据字典维护节点

### 功能说明

`dictManager` 维护字典条目或目录。Gateway kind 为 `dict-manager`，操作对象 `optObject` 默认 `item`；选择 `catalog` 时维护目录。原 `dictionary` 节点仍只负责查询。

接口是否允许用户操作目录由开发人员在 API 中配置，不增加开发者专属开关、审批或另一套权限角色。

### 调用参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `optObject` | string | 否 | item | `item` 字典条目，`catalog` 字典目录 |
| `optType` | string | 是 | -- | `create` / `update` / `delete` |
| `catalogCode` | string | 条件 | -- | item 操作及 catalog 的 update/delete 必填；catalog/create 可指定或由平台生成 |
| `dataCode` | string | 条件 | -- | item 操作必填；catalog 不使用 |
| `data` | object | 条件 | -- | create/update 的属性对象；delete 不需要 |

`catalogCode`、`dataCode` 在顶层确定目标，`data` 中只提供需要写入的属性。新组件 update 未提供字段时保持原值，显式 null 可清空可空字段，例如 `parentCode=null` 调整为树根。create 不覆盖已有条目，update 不隐式创建。

item/update 可提供 `parentCode`、`extraCode`、`dataStatus`、`dataValue`、`dataStyle`、`dataDesc`、`dataOrder`；catalog/update 可提供 `catalogName`、`catalogType`、`catalogDesc`、`fieldDesc`、`needCache`、`optType`。租户和更新信息由执行上下文及 Manager 填写，主键不能通过 data 修改。

### 六种操作

| optObject | optType | 行为及返回 |
| --- | --- | --- |
| item | create | 在指定目录新增单条，返回实际条目对象 |
| item | update | 修改指定条目的已提供属性，返回实际条目对象；兄弟条目保持 |
| item | delete | 只删除指定条目，返回删除数量 0 或 1 |
| catalog | create | 新增目录属性，返回含实际 catalogCode 的目录对象 |
| catalog | update | 只修改目录属性，返回实际目录对象，不替换条目集合 |
| catalog | delete | 沿用已有规则同事务删除目录和全部条目，成功返回 1，数量按目录计，不包含条目数量 |

目录维护不处理嵌套 `dataDictionaries`，不自动关联应用资源。条目的新增、更新和删除使用执行接口的应用 ID 和租户。在同一事务内，服务端锁定该应用对同租户字典的可写关联（资源类型 `2`、关联类型 `W`），然后写入单条记录。只读关联或已解绑时，三种操作均拒绝。

### 示例

默认操作 item，新增一个条目。以下为后端节点格式：

```json
{
  "id": "create_dictionary_item",
  "type": "dictManager",
  "callParams": {
    "optType": "create",
    "catalogCode": "app-status",
    "dataCode": "OPEN",
    "data": { "dataValue": "启用", "dataStatus": "T" }
  }
}
```

显式维护目录：

```json
{
  "id": "update_dictionary_catalog",
  "type": "dictManager",
  "callParams": {
    "optObject": "catalog",
    "optType": "update",
    "catalogCode": "app-status",
    "data": { "catalogName": "状态" }
  }
}
```
