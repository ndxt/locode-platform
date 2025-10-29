## 提交工作流

### 接口参数描述

### 示例json 
```json 
{
	"id":"submitWorkflowvSnQmXki",
	"type":"submitWorkflow",
	"x":200,
	"y":6020,
	"properties":{
		"id":"submitWorkflowvSnQmXki",
		"type":"submitWorkflow",
		"typeName":"提交工作流",
		"isSource":true,
		"isBranch":false,
		"processName":"提交工作流",
		"exceptionAsError":true,
		"config":[
			{
				"unique":0,
				"columnName":"flowOptName",
				"cName":"业务名称",
				"expression":""
			},
			{
				"unique":1,
				"columnName":"grantorCode",
				"cName":"授权用户，在作为被授权人时需要",
				"expression":""
			},
			{
				"unique":2,
				"columnName":"lockOptUser",
				"cName":"提交后的节点强行指定用户",
				"expression":""
			},
			{
				"unique":3,
				"columnName":"workUserCode",
				"cName":"传递的用户code",
				"expression":""
			},
			{
				"unique":4,
				"columnName":"flowOrganizes",
				"cName":"流程办件机构",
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
			}
		],
		"role":[
			{
				"modifyTime":"2025-04-21 11:24:58",
				"optId":"HlS6EfcoTqqskBlqBmTN3Q",
				"optTeamRoleId":"2b1d90bef0824164b612a8283dc3c3a0",
				"roleCode":"kz",
				"roleName":"地点",
				"expression":"角色代码（kz）"
			},
			{
				"modifyTime":"2025-03-31 08:37:35",
				"optId":"HlS6EfcoTqqskBlqBmTN3Q",
				"optTeamRoleId":"bebf5ca98cbd49e587ff61363a4f5781",
				"roleCode":"jbr",
				"roleName":"经办人",
				"expression":"角色代码（jbr）"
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
				"expression":"业务类型",
				"isGlobal":true
			}
		],
		"nodeInstId":"节点实例 ID",
		"userCode":"提交用户",
		"unitCode":"用户机构",
		"flowOptName":"业务名称"
	},
	"text":{
		"x":200,
		"y":6020,
		"value":"提交工作流"
	}
}
```

---

# 提交工作流 (SubmitWorkFlowOperation)

## 中文名称
提交工作流

## 基本信息
- **类名**: SubmitWorkFlowOperation
- **操作名称**: SUBMIT_WORKFLOW
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
用于提交工作流节点任务，支持设置流程变量、指定执行用户、配置节点参数等高级功能。该操作是工作流引擎的核心操作之一，负责将工作流从当前节点推进到下一个节点。

## 技术实现
- 集成Centit工作流引擎(FlowEngine)
- 支持流程变量设置和传递
- 支持办件角色用户配置
- 支持多种节点提交配置选项
- 使用JSON表达式进行动态参数计算

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| id | String | 是 | 输出数据集的唯一标识符 | 无 |
| nodeInstId | String | 是 | 节点实例ID（支持表达式） | 无 |
| unitCode | String | 是 | 机构代码（支持表达式） | 无 |
| userCode | String | 是 | 用户代码（支持表达式） | 无 |
| flowOptName | String | 否 | 流程操作名称（支持表达式） | 无 |
| flowVariables | JSONArray | 否 | 流程变量配置数组 | 无 |
| role | JSONArray | 否 | 办件角色用户配置数组 | 无 |
| config | JSONArray | 否 | 高级配置选项数组 | 无 |

### flowVariables参数结构
```json
[
    {
        "variableName": "变量名",
        "expression": "变量值表达式",
        "isGlobal": false
    }
]
```

### role参数结构
```json
[
    {
        "roleCode": "角色代码",
        "expression": "用户列表表达式"
    }
]
```

### config参数结构
支持的配置项：
- **grantorCode**: 委托人代码
- **lockOptUser**: 是否锁定操作用户
- **workUserCode**: 工作用户代码
- **flowOptName**: 流程操作名称
- **flowOrganizes**: 流程机构配置
- **nodeUnits**: 节点机构配置
- **nodeOptUsers**: 节点操作用户配置

### 输出结果
- 成功时返回提交结果，包含流程引擎返回的相关信息
- 数据存储在指定的数据集中

## 使用示例

### 基本工作流提交
```json
{
    "id": "submitResult",
    "nodeInstId": "#{nodeId}",
    "unitCode": "#{currentUnit}",
    "userCode": "#{currentUser}",
    "flowOptName": "提交"
}
```

### 带流程变量的提交
```json
{
    "id": "submitResult",
    "nodeInstId": "NODE001",
    "unitCode": "UNIT001",
    "userCode": "USER001",
    "flowVariables": [
        {
            "variableName": "approvalAmount",
            "expression": "#{businessData.amount}",
            "isGlobal": false
        },
        {
            "variableName": "department",
            "expression": "财务部",
            "isGlobal": true
        }
    ]
}
```

### 带角色配置的提交
```json
{
    "id": "submitResult",
    "nodeInstId": "NODE001",
    "unitCode": "UNIT001",
    "userCode": "USER001",
    "role": [
        {
            "roleCode": "APPROVER",
            "expression": "#{approverList}"
        },
        {
            "roleCode": "REVIEWER",
            "expression": ["user1", "user2"]
        }
    ]
}
```

### 完整配置示例
```json
{
    "id": "submitResult",
    "nodeInstId": "#{workflow.currentNodeId}",
    "unitCode": "#{session.unitCode}",
    "userCode": "#{session.userCode}",
    "flowOptName": "审批通过",
    "flowVariables": [
        {
            "variableName": "submitTime",
            "expression": "#{new Date()}",
            "isGlobal": false
        }
    ],
    "config": [
        {
            "columnName": "lockOptUser",
            "expression": "true"
        },
        {
            "columnName": "grantorCode",
            "expression": "#{session.userCode}"
        }
    ]
}
```

## 注意事项

1. **权限验证**: 确保提交用户对该节点有操作权限
2. **表达式计算**: 所有支持表达式的参数都会通过JSONTransformer进行动态计算
3. **国际化支持**: 自动设置客户端本地化信息
4. **IP记录**: 自动记录操作用户的登录IP
5. **数据验证**: 必填参数nodeInstId、unitCode、userCode不能为空
6. **变量作用域**: 支持节点变量和全局变量两种作用域
7. **配置灵活性**: config参数支持多种工作流提交选项

## 错误处理

- **701**: 必填字段为空（nodeInstId、unitCode、userCode）
- **工作流异常**: 流程引擎返回的各种业务异常
- **表达式异常**: JSON表达式计算失败
- **权限异常**: 用户无权限操作该工作流节点

## 依赖项
- Centit工作流引擎(FlowEngine)
- JSON表达式转换器
- BizModel数据模型

## 相关操作
- CreateWorkFlowOperation: 创建工作流
- WorkFlowUserTaskOperation: 工作流用户任务
- WorkFlowTaskManagerOperation: 工作流任务管理
- ManageFlowTeamAndVarOperation: 流程组和变量管理
