## 记录日志

### 接口参数描述

### 示例json 
```json 
{
	"id":"logWrite1EKrr3qI",
	"type":"logWrite",
	"x":200,
	"y":5640,
	"properties":{
		"id":"logWrite1EKrr3qI",
		"type":"logWrite",
		"typeName":"记录日志",
		"isSource":false,
		"isBranch":false,
		"processName":"记录日志",
		"exceptionAsError":true,
		"logLevel":0,
		"logType":"normal",
		"optTag":"业务标识",
		"optMethod":"操作方法",
		"optContent":"日志内容",
		"newValue":"新值",
		"oldValue":"旧值"
	},
	"text":{
		"x":200,
		"y":5640,
		"value":"记录日志"
	}
}
```

---

# 操作日志写入操作 (OptLogOperation)

## 操作名称
操作日志写入操作

## 操作标识
`logWrite`

## 功能描述
记录系统操作日志，支持记录用户操作行为、数据变更、错误信息等。可以记录新旧值对比或单独记录操作内容。

## 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| logType | String | 否 | - | 日志类型：compare-对比模式，其他-普通模式 |
| logLevel | String | 否 | "0" | 日志级别 |
| newValue | String | 否 | - | 新值，支持表达式 |
| oldValue | String | 否 | - | 旧值，支持表达式 |
| optTag | String | 否 | 操作ID | 操作标签，支持表达式 |
| optContent | String | 否 | - | 操作内容描述，支持表达式 |
| optMethod | String | 否 | 数据包ID | 操作方法 |

### 日志级别说明

| logLevel | 说明 |
|----------|------|
| 0 | 错误提示 |
| 1 | 警告信息 |
| 2 | 调试信息 |
| 3 | 只能同一机构查看的日志 |
| 4 | 只能自己查看的日志 |
| 5 | 其他级别 |

### 日志类型说明

| logType | 说明 |
|---------|------|
| compare | 对比模式，记录新旧值的差异 |
| 其他值 | 普通模式，直接记录新旧值 |

## 使用示例

### 基本操作日志
```json
{
  "logLevel": "0",
  "optContent": "用户登录系统",
  "newValue": "${userInfo}"
}
```

### 数据变更日志（对比模式）
```json
{
  "logType": "compare",
  "logLevel": "1",
  "optContent": "修改用户信息",
  "optTag": "USER_UPDATE",
  "oldValue": "${originalData}",
  "newValue": "${updatedData}"
}
```

### 错误日志记录
```json
{
  "logLevel": "0",
  "optContent": "数据处理失败：${errorMessage}",
  "optTag": "DATA_ERROR",
  "optMethod": "dataProcess"
}
```

### 警告日志记录
```json
{
  "logLevel": "1",
  "optContent": "数据量过大，可能影响性能",
  "optTag": "PERFORMANCE_WARNING",
  "newValue": "${dataSize}"
}
```

### 私有操作日志
```json
{
  "logLevel": "4",
  "optContent": "查看敏感数据：${dataType}",
  "optTag": "SENSITIVE_ACCESS",
  "newValue": "${accessedData}"
}
```

### 部门级别日志
```json
{
  "logLevel": "3",
  "optContent": "部门数据统计操作",
  "optTag": "DEPT_STATISTICS",
  "newValue": "${statisticsResult}"
}
```

## 返回值
操作成功返回状态码1。

## 日志记录内容
系统会自动记录以下信息：

| 字段 | 说明 |
|------|------|
| application | 应用系统ID |
| level | 日志级别 |
| operation | 操作ID |
| topUnit | 顶级单位 |
| unit | 当前用户单位 |
| user | 用户代码 |
| loginIp | 登录IP地址 |
| correlation | 关联日志ID |
| tag | 操作标签 |
| method | 操作方法 |
| content | 操作内容 |
| oldObject | 旧值对象 |
| newObject | 新值对象 |

## 注意事项
1. **表达式支持**：newValue、oldValue、optTag、optContent参数都支持表达式语法
2. **自动填充**：optTag默认使用当前操作ID，optMethod默认使用数据包ID
3. **用户信息**：自动记录当前用户的详细信息（单位、IP等）
4. **对比模式**：当logType为"compare"时，会自动分析新旧值的差异
5. **关联性**：通过correlation字段关联同一次操作的多个日志
6. **权限级别**：通过logLevel控制日志的查看权限
7. **异步记录**：日志记录是异步处理，不影响主流程性能
8. **表达式计算**：在记录前会先计算表达式的实际值