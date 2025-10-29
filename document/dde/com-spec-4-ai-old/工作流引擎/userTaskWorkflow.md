## 流程待办获取

### 接口参数描述

### 示例json 
```json 
{
	"id":"userTaskWorkflowQZXsMzqE",
	"type":"userTaskWorkflow",
	"x":200,
	"y":6260,
	"properties":{
		"id":"userTaskWorkflowQZXsMzqE",
		"type":"userTaskWorkflow",
		"typeName":"流程待办获取",
		"isSource":true,
		"isBranch":false,
		"processName":"流程待办获取",
		"exceptionAsError":true,
		"paramList":[
			{
				"fieldName":"modelId",
				"fieldDesc":"模块ID",
				"fieldValue":"字段名（modelId）"
			},
			{
				"fieldName":"orderBy",
				"fieldDesc":"自定义排序",
				"fieldValue":"字段名（orderBy）"
			},
			{
				"fieldName":"userCode",
				"fieldDesc":"用户编码",
				"fieldValue":"字段名（userCode）"
			},
			{
				"fieldName":"unitCode",
				"fieldDesc":"部门编码",
				"fieldValue":""
			},
			{
				"fieldName":"flowInstId",
				"fieldDesc":"流程主键",
				"fieldValue":""
			},
			{
				"fieldName":"flowInstIds_in",
				"fieldDesc":"流程主键",
				"fieldValue":""
			},
			{
				"fieldName":"flowOptTag",
				"fieldDesc":"业务主键",
				"fieldValue":""
			},
			{
				"fieldName":"beginTime",
				"fieldDesc":"开始时间",
				"fieldValue":""
			},
			{
				"fieldName":"endTime",
				"fieldDesc":"结束时间",
				"fieldValue":""
			},
			{
				"fieldName":"nodeInstId",
				"fieldDesc":"流程实列主键",
				"fieldValue":""
			},
			{
				"fieldName":"flowCode",
				"fieldDesc":"流程编码",
				"fieldValue":""
			},
			{
				"fieldName":"flowOptName",
				"fieldDesc":"业务名称",
				"fieldValue":""
			},
			{
				"fieldName":"grantor",
				"fieldDesc":"委托人",
				"fieldValue":""
			},
			{
				"fieldName":"osId",
				"fieldDesc":"应用主键",
				"fieldValue":""
			},
			{
				"fieldName":"optId",
				"fieldDesc":"菜单主键",
				"fieldValue":""
			},
			{
				"fieldName":"pageNo",
				"fieldDesc":"页码",
				"fieldValue":""
			},
			{
				"fieldName":"pageSize",
				"fieldDesc":"每页查询条数",
				"fieldValue":""
			},
			{
				"fieldName":"stageArr_in",
				"fieldDesc":"阶段编码集合",
				"fieldValue":""
			},
			{
				"fieldName":"creatorCode",
				"fieldDesc":"创建人主键",
				"fieldValue":""
			},
			{
				"fieldName":"optCode",
				"fieldDesc":"菜单操作代码",
				"fieldValue":""
			},
			{
				"fieldName":"osIds_in",
				"fieldDesc":"应用主键集合",
				"fieldValue":""
			},
			{
				"fieldName":"stageCode",
				"fieldDesc":"阶段编码",
				"fieldValue":""
			},
			{
				"fieldName":"nodeName_in",
				"fieldDesc":"环节代码名称",
				"fieldValue":""
			},
			{
				"fieldName":"nodeCode_in",
				"fieldDesc":"环节代码集合",
				"fieldValue":""
			},
			{
				"fieldName":"notNodeCode_in",
				"fieldDesc":"要排除环节代码集合",
				"fieldValue":""
			}
		],
		"taskType":4,
		"sort":"createTime",
		"order":"desc"
	},
	"text":{
		"x":200,
		"y":6260,
		"value":"流程待办获取"
	}
}
```

---

# 工作流用户任务查询 (WorkFlowUserTaskOperation)

## 中文名称
工作流用户任务查询

## 基本信息
- **类名**: WorkFlowUserTaskOperation
- **操作名称**: USER_TASK_WORKFLOW
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
用于查询工作流中的用户任务信息，支持多种任务类型的查询，包括静态待办、委托待办、岗位待办等。该操作是工作流任务管理的核心组件，为用户提供全面的任务查询功能。

## 技术实现
- 集成Centit工作流引擎(FlowEngine)
- 支持多种任务查询类型
- 提供分页查询功能
- 支持动态参数和表达式计算
- 集成数据字典映射转换

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| id | String | 是 | 输出数据集的唯一标识符 | 无 |
| taskType | Integer | 是 | 任务查询类型（1-7） | 无 |
| paramList | JSONArray | 否 | 查询参数列表 | 无 |
| sortField | String | 否 | 排序字段 | 无 |
| sortOrder | String | 否 | 排序方式（asc/desc） | 无 |

### paramList参数结构
```json
[
    {
        "fieldName": "参数名",
        "fieldValue": "参数值（支持表达式）"
    }
]
```

### 任务类型说明
| taskType | 名称 | 描述 | 必需参数 |
|----------|------|------|----------|
| 1 | 静态待办 | 用户直接分配的待办任务 | 无 |
| 2 | 委托待办 | 通过委托获得的待办任务 | 无 |
| 3 | 岗位待办 | 基于岗位角色的待办任务 | userCode |
| 4 | 静态和委托待办 | 静态待办和委托待办的合并 | 无 |
| 5 | 所有待办 | 用户所有类型的待办任务 | userCode |
| 6 | 节点任务列表 | 获取特定流程或节点的任务列表 | flowInstId或nodeInstId |
| 7 | 机构待办 | 机构下的所有待办任务 | 无 |

### 常用查询参数
| 参数名 | 描述 | 示例值 |
|--------|------|--------|
| userCode | 用户代码 | "USER001" |
| unitCode | 机构代码 | "DEPT001" |
| flowInstId | 流程实例ID | "FI001" |
| nodeInstId | 节点实例ID | "NI001" |
| flowCode | 流程代码 | "APPROVAL" |
| taskState | 任务状态 | "A", "F", "C" |
| createTimeStart | 创建时间开始 | "2024-01-01" |
| createTimeEnd | 创建时间结束 | "2024-01-31" |
| pageNo | 页码 | 1 |
| pageSize | 每页数量 | 20 |

## 使用示例

### 查询用户静态待办
```json
{
    "id": "staticTasks",
    "taskType": 1,
    "paramList": [
        {
            "fieldName": "userCode",
            "fieldValue": "#{session.userCode}"
        },
        {
            "fieldName": "taskState",
            "fieldValue": "A"
        }
    ]
}
```

### 查询委托待办
```json
{
    "id": "delegatedTasks",
    "taskType": 2,
    "paramList": [
        {
            "fieldName": "grantorCode",
            "fieldValue": "#{session.userCode}"
        }
    ],
    "sortField": "createTime",
    "sortOrder": "desc"
}
```

### 查询岗位待办
```json
{
    "id": "positionTasks",
    "taskType": 3,
    "paramList": [
        {
            "fieldName": "userCode",
            "fieldValue": "#{targetUser}"
        },
        {
            "fieldName": "roleCode",
            "fieldValue": "#{userRole}"
        }
    ]
}
```

### 分页查询所有待办
```json
{
    "id": "allUserTasks",
    "taskType": 5,
    "paramList": [
        {
            "fieldName": "userCode",
            "fieldValue": "#{session.userCode}"
        },
        {
            "fieldName": "pageNo",
            "fieldValue": "1"
        },
        {
            "fieldName": "pageSize",
            "fieldValue": "20"
        }
    ]
}
```

### 查询流程的活动节点任务
```json
{
    "id": "flowActiveTasks",
    "taskType": 6,
    "paramList": [
        {
            "fieldName": "flowInstId",
            "fieldValue": "#{workflow.flowInstId}"
        }
    ]
}
```

### 查询特定节点的任务
```json
{
    "id": "nodeOperators",
    "taskType": 6,
    "paramList": [
        {
            "fieldName": "nodeInstId",
            "fieldValue": "#{workflow.currentNodeId}"
        }
    ]
}
```

### 查询机构待办任务
```json
{
    "id": "unitTasks",
    "taskType": 7,
    "paramList": [
        {
            "fieldName": "unitCode",
            "fieldValue": "#{session.unitCode}"
        },
        {
            "fieldName": "taskState",
            "fieldValue": "A"
        }
    ]
}
```

## 返回数据结构

### UserTask任务字段说明
```json
{
    "taskId": "任务ID",
    "nodeInstId": "节点实例ID",
    "flowInstId": "流程实例ID",
    "userCode": "用户代码",
    "userName": "用户姓名",
    "unitCode": "机构代码",
    "unitName": "机构名称",
    "roleCode": "角色代码",
    "roleName": "角色名称",
    "taskState": "任务状态",
    "assignTime": "分配时间",
    "expireTime": "过期时间",
    "lastUpdateTime": "最后更新时间",
    "flowCode": "流程代码",
    "flowName": "流程名称",
    "flowInstName": "流程实例名称",
    "nodeCode": "节点代码",
    "nodeName": "节点名称",
    "taskType": "任务类型",
    "grantorCode": "委托人代码"
}
```

### 任务状态说明
- **A**: 分配状态（待处理）
- **F**: 已完成
- **C**: 已提交
- **S**: 已挂起
- **W**: 等待状态

## 高级查询示例

### 条件过滤查询
```json
{
    "id": "filteredTasks",
    "taskType": 4,
    "paramList": [
        {
            "fieldName": "userCode",
            "fieldValue": "#{session.userCode}"
        },
        {
            "fieldName": "flowCode",
            "fieldValue": "#{filterCondition.flowCode}"
        },
        {
            "fieldName": "createTimeStart",
            "fieldValue": "#{dateRange.startDate}"
        },
        {
            "fieldName": "createTimeEnd",
            "fieldValue": "#{dateRange.endDate}"
        }
    ]
}
```

### 紧急任务查询
```json
{
    "id": "urgentTasks",
    "taskType": 5,
    "paramList": [
        {
            "fieldName": "userCode",
            "fieldValue": "#{session.userCode}"
        },
        {
            "fieldName": "priority",
            "fieldValue": "HIGH"
        },
        {
            "fieldName": "isOverdue",
            "fieldValue": "true"
        }
    ],
    "sortField": "expireTime",
    "sortOrder": "asc"
}
```

### 部门汇总查询
```json
{
    "id": "deptSummary",
    "taskType": 7,
    "paramList": [
        {
            "fieldName": "unitCode",
            "fieldValue": "#{department.code}"
        },
        {
            "fieldName": "taskStates",
            "fieldValue": "A,S"
        },
        {
            "fieldName": "groupBy",
            "fieldValue": "userCode"
        }
    ]
}
```

## 注意事项

1. **权限控制**: 查询结果会根据用户权限进行过滤
2. **性能优化**: 大数据量查询建议使用分页功能
3. **实时性**: 查询结果反映数据库中的实时任务状态
4. **表达式支持**: paramList中的fieldValue支持表达式计算
5. **必填参数**: 某些taskType需要特定的必填参数
6. **顶级机构**: 自动设置用户的顶级机构范围

## 分页处理
系统支持两种分页模式：
- **自动分页**: 传递pageNo和pageSize参数
- **不分页**: 不传递分页参数，返回所有结果

## 排序功能
- 支持单字段排序
- 常用排序字段：createTime、expireTime、taskId、flowInstId
- 排序方式：asc（升序）、desc（降序）

## 错误处理

- **701**: 必填字段为空（userCode等）
- **614**: taskType参数不正确
- **PARAMETER_NOT_CORRECT**: 参数格式错误
- **权限异常**: 用户无权限查询指定任务
- **查询异常**: 数据库查询失败
- **表达式异常**: paramList中的表达式计算失败

## 依赖项
- Centit工作流引擎(FlowEngine)
- 用户任务实体(UserTask)
- 通用JSON对象DAO(GeneralJsonObjectDao)
- 数据字典映射工具(DictionaryMapUtils)
- 分页描述对象(PageDesc)

## 相关操作
- SubmitWorkFlowOperation: 提交工作流
- WorkFlowTaskManagerOperation: 工作流任务管理
- WorkFlowInstNodesOperation: 工作流实例节点查询
- UserFilterOperation: 用户过滤操作

## 应用场景
- 待办任务列表
- 任务管理面板
- 流程监控界面
- 工作负荷统计
- 任务分派管理
- 审批流程跟踪
