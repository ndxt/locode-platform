## 查询日志

### 接口参数描述

### 示例json 
```json 
{
	"id":"logReadXbaY2Pka",
	"type":"logRead",
	"x":200,
	"y":5740,
	"properties":{
		"id":"logReadXbaY2Pka",
		"type":"logRead",
		"typeName":"查询日志",
		"isSource":true,
		"isBranch":false,
		"processName":"查询日志",
		"exceptionAsError":true,
		"optId":"业务ID",
		"optTag":"业务标识",
		"userCode":"操作用户",
		"optMethod":"操作方法",
		"loginIp":"操作IP",
		"newValue":"新值",
		"oldValue":"旧值",
		"optTime_ge":"开始时间",
		"optTime_le":"结束时间\r\n1\r\n",
		"optContent":"日志内容",
		"pageNo":"页码",
		"pageSize":"30"
	},
	"text":{
		"x":200,
		"y":5740,
		"value":"查询日志"
	}
}
```

---

# 操作日志查询操作 (OptLogQueryOperation)

## 操作名称
操作日志查询操作

## 操作标识
`logRead`

## 功能描述
查询系统操作日志，支持多种条件过滤和分页查询。只能查询当前租户（osId）和顶级单位范围内的日志。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| id | String | 是 | - | 目标数据集名称 |
| optId | String | 否 | - | 操作ID，支持表达式 |
| optTag | String | 否 | - | 操作标签，支持表达式 |
| userCode | String | 否 | - | 用户代码，支持表达式 |
| optTime_ge | String | 否 | - | 操作时间起始，支持表达式 |
| optTime_le | String | 否 | - | 操作时间结束，支持表达式 |
| optContent | String | 否 | - | 操作内容，支持表达式 |
| optMethod | String | 否 | - | 操作方法，支持表达式 |
| loginIp | String | 否 | - | 登录IP（模糊匹配），支持表达式 |
| newValue | String | 否 | - | 新值，支持表达式 |
| oldValue | String | 否 | - | 旧值，支持表达式 |
| pageNo | String | 否 | "1" | 页码，支持表达式 |
| pageSize | String | 否 | "20" | 页大小，支持表达式 |

## 使用示例

### 基本日志查询
```json
{
  "id": "logList",
  "pageNo": "1",
  "pageSize": "10"
}
```

### 按用户查询日志
```json
{
  "id": "userLogs",
  "userCode": "admin",
  "pageNo": "1",
  "pageSize": "20"
}
```

### 按时间范围查询
```json
{
  "id": "timeLogs",
  "optTime_ge": "2024-01-01 00:00:00",
  "optTime_le": "2024-01-31 23:59:59",
  "pageNo": "1",
  "pageSize": "50"
}
```

### 按操作标签查询
```json
{
  "id": "tagLogs",
  "optTag": "USER_LOGIN",
  "pageNo": "1",
  "pageSize": "10"
}
```

### 组合条件查询
```json
{
  "id": "complexLogs",
  "userCode": "${targetUser}",
  "optTag": "DATA_UPDATE",
  "optTime_ge": "${startDate}",
  "optTime_le": "${endDate}",
  "optContent": "用户信息",
  "pageNo": "1",
  "pageSize": "20"
}
```

### 按IP地址查询
```json
{
  "id": "ipLogs",
  "loginIp": "192.168.1",
  "pageNo": "1",
  "pageSize": "30"
}
```

### 查询数据变更日志
```json
{
  "id": "changeLogs",
  "newValue": "${newData}",
  "oldValue": "${oldData}",
  "optTag": "DATA_CHANGE"
}
```

## 返回值
返回分页查询结果，包含：
- 查询到的日志记录总数
- 分页后的日志列表
- 分页信息（页码、页大小、总记录数）

### 日志记录字段
每条日志记录包含以下字段：

| 字段名 | 说明 |
|--------|------|
| logId | 日志ID |
| osId | 系统ID |
| optId | 操作ID |
| optTag | 操作标签 |
| optMethod | 操作方法 |
| optContent | 操作内容 |
| userCode | 用户代码 |
| topUnit | 顶级单位 |
| unitCode | 操作单位 |
| loginIp | 登录IP |
| optTime | 操作时间 |
| newValue | 新值 |
| oldValue | 旧值 |
| logLevel | 日志级别 |

## 注意事项
1. **权限范围**：只能查询当前租户（osId）和顶级单位范围内的日志
2. **表达式支持**：所有查询参数都支持表达式语法
3. **模糊匹配**：loginIp参数使用模糊匹配（_lk后缀）
4. **分页查询**：支持分页，默认每页20条记录
5. **自动过滤**：系统会自动添加osId和topUnit过滤条件
6. **时间格式**：时间参数支持标准日期时间格式
7. **内容搜索**：optContent支持内容模糊搜索
8. **性能考虑**：大数据量查询时建议合理设置分页大小
9. **数据安全**：严格按照权限范围返回日志，不会泄露其他租户数据
