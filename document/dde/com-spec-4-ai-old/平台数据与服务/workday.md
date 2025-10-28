## 工作日

### 接口参数描述

### 示例json 
```json 
{
	"id":"workdayibnM0MOP",
	"type":"workday",
	"x":200,
	"y":5560,
	"properties":{
		"id":"workdayibnM0MOP",
		"type":"workday",
		"typeName":"工作日",
		"isSource":true,
		"isBranch":false,
		"processName":"工作日",
		"exceptionAsError":true,
		"calcType":"calcHolidays",
		"startDate":"currentDate() 当前时间",
		"endDate":"截止时间"
	},
	"text":{
		"x":200,
		"y":5560,
		"value":"工作日"
	}
}
```

---

# 工作日计算 (WorkDayOperation)

## 中文名称
工作日计算

## 基本信息
- **类名**: WorkDayOperation
- **操作名称**: WORKDAY
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
提供工作日相关的计算功能，包括判断是否为工作日、计算工作日数量、计算假期数量、计算工作截止日期等。该操作基于组织机构的工作日历配置，支持复杂的业务日期计算需求。

## 技术实现
- 集成Centit OA工作日管理服务(WorkCalendarManager)
- 支持基于机构的工作日历配置
- 使用DateTimeSpan进行时间跨度计算
- 支持多种日期计算模式

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| id | String | 是 | 输出数据集的唯一标识符 | 无 |
| calcType | String | 是 | 计算类型 | 无 |
| startDate | String/Date | 是 | 开始日期（支持表达式） | 无 |
| endDate | String/Date | 条件必填 | 结束日期（部分计算类型需要） | 无 |
| timeLimit | String | 条件必填 | 时间限制（calcWorkingDeadline时必填） | 无 |

### 计算类型说明
| calcType | 描述 | 需要参数 | 返回类型 |
|----------|------|----------|----------|
| isWorkDay | 判断是否为工作日 | startDate | Boolean |
| calcHolidays | 计算时间段内的假期天数 | startDate, endDate | Integer |
| calcWorkDays | 计算时间段内的工作日天数 | startDate, endDate | Integer |
| calcWorkingDeadline | 计算工作截止日期 | startDate, timeLimit | Date |
| rangeHolidays | 获取时间段内的假期列表 | startDate, endDate | Date[] |
| rangeWorkDays | 获取时间段内的工作日列表 | startDate, endDate | Date[] |

### timeLimit时间格式
支持以下格式的时间跨度：
- "3d": 3天
- "5h": 5小时
- "2w": 2周
- "1m": 1个月
- "1d2h30m": 1天2小时30分钟

### 输出结果
根据不同的计算类型返回相应的数据类型和值。

## 使用示例

### 判断是否为工作日
```json
{
    "id": "isWorkDayResult",
    "calcType": "isWorkDay",
    "startDate": "2024-01-15"
}
```

### 计算工作日数量
```json
{
    "id": "workDaysCount",
    "calcType": "calcWorkDays",
    "startDate": "2024-01-01",
    "endDate": "2024-01-31"
}
```

### 计算假期数量
```json
{
    "id": "holidaysCount",
    "calcType": "calcHolidays",
    "startDate": "#{project.startDate}",
    "endDate": "#{project.endDate}"
}
```

### 计算工作截止日期
```json
{
    "id": "deadline",
    "calcType": "calcWorkingDeadline",
    "startDate": "#{task.createDate}",
    "timeLimit": "5d"
}
```

### 获取时间段内的工作日列表
```json
{
    "id": "workDaysList",
    "calcType": "rangeWorkDays",
    "startDate": "2024-01-01",
    "endDate": "2024-01-07"
}
```

### 获取时间段内的假期列表
```json
{
    "id": "holidaysList",
    "calcType": "rangeHolidays",
    "startDate": "2024-01-01",
    "endDate": "2024-12-31"
}
```

## 高级用法示例

### 动态日期计算
```json
{
    "id": "projectDeadline",
    "calcType": "calcWorkingDeadline",
    "startDate": "#{new Date()}",
    "timeLimit": "#{project.duration}d"
}
```

### 项目工期计算
```json
{
    "id": "projectWorkDays",
    "calcType": "calcWorkDays",
    "startDate": "#{project.planStartDate}",
    "endDate": "#{project.planEndDate}"
}
```

### 审批时限计算
```json
{
    "id": "approvalDeadline",
    "calcType": "calcWorkingDeadline",
    "startDate": "#{workflow.submitTime}",
    "timeLimit": "3d"
}
```

## 返回数据示例

### isWorkDay返回
```json
true
```

### calcWorkDays/calcHolidays返回
```json
15
```

### calcWorkingDeadline返回
```json
"2024-01-20T00:00:00.000+08:00"
```

### rangeWorkDays/rangeHolidays返回
```json
[
    "2024-01-01T00:00:00.000+08:00",
    "2024-01-02T00:00:00.000+08:00",
    "2024-01-03T00:00:00.000+08:00"
]
```

## 注意事项

1. **服务依赖**: 需要平台支持工作日管理服务，否则会抛出功能不支持异常
2. **机构配置**: 工作日计算基于当前用户的顶级机构配置
3. **日期格式**: 支持多种日期格式的自动转换
4. **时间跨度**: timeLimit参数支持复杂的时间跨度表达式
5. **数据一致性**: 计算结果基于系统配置的工作日历
6. **性能考虑**: 大时间跨度的范围查询可能影响性能

## 业务应用场景

### 项目管理
- 项目工期计算
- 里程碑截止日期计算
- 资源工作日统计

### 流程管理
- 审批时限计算
- 流程超时预警
- 工作日排班

### 考勤管理
- 出勤天数统计
- 请假天数计算
- 加班工作日判断

### 合同管理
- 合同执行期工作日
- 交付日期计算
- 服务天数统计

## 错误处理

- **701**: 必填字段为空或格式错误
- **FUNCTION_NOT_SUPPORT**: 平台不支持工作日服务
- **ERROR_FIELD_INPUT_NOT_VALID**: calcType参数值无效
- **日期转换异常**: startDate或endDate无法转换为日期类型
- **时间跨度异常**: timeLimit格式不正确

## 依赖项
- Centit OA工作日管理服务(WorkCalendarManager)
- 工作日实体(WorkCalendar)
- 日期时间跨度工具(DateTimeSpan)
- 数据集操作工具(DataSetOptUtil)

## 相关操作
- SessionDataOperation: 获取当前用户和机构信息
- AssignmentOperation: 变量赋值操作
- InnerScriptOperation: 内置脚本计算

## 配置要求
- 系统需要配置工作日历
- 需要设置机构级别的工作日规则
- 支持节假日和调休配置
