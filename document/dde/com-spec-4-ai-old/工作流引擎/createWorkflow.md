## 创建工作流

### 接口参数描述

### 示例json 
```json 
{
	"id":"createWorkflowLq42N9ro",
	"type":"createWorkflow",
	"x":200,
	"y":5920,
	"properties":{
		"id":"createWorkflowLq42N9ro",
		"type":"createWorkflow",
		"typeName":"创建工作流",
		"isSource":true,
		"isBranch":false,
		"processName":"创建工作流",
		"exceptionAsError":true,
		"selectFlowCode":"1",
		"config":[
			{
				"unique":0,
				"columnName":"modelId",
				"cName":"业务的OptId 或者 自定义表单得模板id",
				"expression":"字段名（modelId）"
			},
			{
				"unique":1,
				"columnName":"flowOptName",
				"cName":"业务名称",
				"expression":"业务名称"
			},
			{
				"unique":2,
				"columnName":"flowVersion",
				"cName":"流程版本,可为空",
				"expression":""
			},
			{
				"unique":3,
				"columnName":"parentNodeInstId",
				"cName":"父节点ID，作为子流程时有效",
				"expression":""
			},
			{
				"unique":4,
				"columnName":"flowOrganizes",
				"cName":"流程办件机构，类似于办件角色",
				"expression":""
			},
			{
				"unique":5,
				"columnName":"nodeUnits",
				"cName":"指定后续节点机构",
				"expression":""
			},
			{
				"unique":6,
				"columnName":"nodeOptUsers",
				"cName":"指定后续节点操作人员",
				"expression":""
			},
			{
				"unique":7,
				"columnName":"flowGroupId",
				"cName":"流程组ID",
				"expression":""
			},
			{
				"unique":8,
				"columnName":"timeLimitStr",
				"cName":"设置流程时限，格式为3D4H30M",
				"expression":""
			},
			{
				"unique":9,
				"columnName":"skipFirstNode",
				"cName":"是否跳过第一步，默认为false，如果第一步为路由节点无效",
				"expression":""
			},
			{
				"unique":10,
				"columnName":"lockOptUser",
				"cName":"提交后的节点强行指定用户",
				"expression":""
			},
			{
				"unique":11,
				"columnName":"workUserCode",
				"cName":"传递的用户code，用于下一步人员指定, 和 lockFirstOpt 配合使用",
				"expression":""
			}
		],
		"role":[
			{
				"modifyTime":"2025-04-21 11:24:58",
				"optId":"HlS6EfcoTqqskBlqBmTN3Q",
				"optTeamRoleId":"2b1d90bef0824164b612a8283dc3c3a0",
				"roleCode":"kz",
				"roleName":"地点"
			},
			{
				"modifyTime":"2025-03-31 08:37:35",
				"optId":"HlS6EfcoTqqskBlqBmTN3Q",
				"optTeamRoleId":"bebf5ca98cbd49e587ff61363a4f5781",
				"roleCode":"jbr",
				"roleName":"经办人"
			}
		],
		"flowVariables":[
			{
				"defaultValue":"O",
				"modifyTime":"2025-03-31 08:38:07",
				"optId":"HlS6EfcoTqqskBlqBmTN3Q",
				"optVariableId":"768ba3961ba74959af034f8edc746ca1",
				"variableDesc":"业务类型",
				"variableName":"opttype",
				"expression":"流程变量",
				"isGlobal":true
			}
		],
		"flowCode":"@Of_k4GOMQUa_4mXWBLGX4g",
		"flowOptName":"业务名称",
		"flowOptTag":"业务主键",
		"userCode":"提交用户",
		"unitCode":"用户机构"
	},
	"text":{
		"x":200,
		"y":5920,
		"value":"创建工作流"
	}
}
```

---

# CreateWorkFlowOperation - 创建工作流操作

## 操作名称
创建工作流操作

## 操作键值
`createWorkflow`

## 描述
创建工作流实例的操作组件，用于启动业务流程，支持自定义流程参数和配置。

## 参数说明

### 基础参数
- **workflowCode** (string): 工作流代码，必填
- **flowInstDesc** (string): 流程实例描述
- **unitCode** (string): 单位代码
- **userCode** (string): 用户代码
- **flowParams** (object): 流程参数对象

### 流程参数 (flowParams)
- **title** (string): 流程标题
- **priority** (string): 优先级 (urgent/high/normal/low)
- **deadline** (string): 截止时间
- **businessKey** (string): 业务主键
- **variables** (object): 流程变量

## 使用示例

### 创建简单工作流
```json
{
  "workflowCode": "approval_process",
  "flowInstDesc": "采购申请审批流程",
  "unitCode": "DEPT001",
  "userCode": "USER001",
  "flowParams": {
    "title": "办公用品采购申请",
    "priority": "normal",
    "businessKey": "PO-2024-001"
  }
}
```

### 创建带变量的工作流
```json
{
  "workflowCode": "leave_approval",
  "flowInstDesc": "请假审批流程",
  "unitCode": "HR_DEPT",
  "userCode": "EMP001",
  "flowParams": {
    "title": "年假申请",
    "priority": "normal",
    "deadline": "2024-12-31",
    "variables": {
      "leaveType": "annual",
      "startDate": "2024-06-01",
      "endDate": "2024-06-05",
      "duration": 5,
      "reason": "家庭旅行"
    }
  }
}
```

### 创建紧急工作流
```json
{
  "workflowCode": "emergency_response",
  "flowInstDesc": "应急响应流程",
  "unitCode": "SECURITY",
  "userCode": "ADMIN",
  "flowParams": {
    "title": "系统故障应急处理",
    "priority": "urgent",
    "variables": {
      "incidentType": "system_failure",
      "severity": "high",
      "affectedSystems": ["ERP", "CRM"],
      "reportTime": "2024-05-15T10:30:00"
    }
  }
}
```

## 返回值
返回创建的工作流实例信息：
- **flowInstId**: 流程实例ID
- **flowInstCode**: 流程实例代码
- **flowState**: 流程状态
- **createTime**: 创建时间

## 流程状态说明
- **N**: 正常运行
- **S**: 已挂起
- **C**: 已完成
- **F**: 已终止

## 注意事项
- 工作流代码必须在系统中已定义
- 用户必须有启动该工作流的权限
- 流程参数会影响流程的执行路径
- 创建后流程将自动开始执行
