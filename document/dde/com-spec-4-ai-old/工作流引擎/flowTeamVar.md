## 流程角色与变量

### 接口参数描述

### 示例json 
```json 
{
	"id":"flowTeamVarH74WqZrW",
	"type":"flowTeamVar",
	"x":200,
	"y":6460,
	"properties":{
		"id":"flowTeamVarH74WqZrW",
		"type":"flowTeamVar",
		"typeName":"流程角色与变量",
		"isSource":true,
		"isBranch":false,
		"processName":"流程角色与变量",
		"exceptionAsError":true,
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
				"expression":"流程变量 业务类型"
			}
		],
		"setType":"byFlow",
		"nodeInstId":"节点实例 ID",
		"flowInstId":"流程实例 ID"
	},
	"text":{
		"x":200,
		"y":6460,
		"value":"流程角色与变量"
	}
}
```

---

# ManageFlowTeamAndVarOperation - 流程团队变量管理操作

## 操作名称
流程团队变量管理操作

## 操作键值
`flowTeamVar`

## 描述
管理工作流实例的团队成员和变量的操作组件。支持按流程实例或节点实例来设置流程变量和角色用户信息。

## 参数说明

### 基础参数
- **setType** (string): 设置类型
  - `byFlow`: 按流程实例设置
  - `byNode`: 按节点实例设置

### 流程实例参数 (setType=byFlow)
- **flowInstId** (string): 流程实例ID，支持表达式

### 节点实例参数 (setType=byNode)
- **nodeInstId** (string): 节点实例ID，支持表达式

### 流程变量配置
- **flowVariables** (array): 流程变量列表
  - **variableName** (string): 变量名称
  - **expression** (object): 变量值表达式

### 角色配置
- **role** (array): 角色信息列表
  - **roleCode** (string): 角色代码
  - **expression** (object): 用户代码列表表达式

## 使用示例

### 按流程实例设置
```json
{
  "setType": "byFlow",
  "flowInstId": "F001",
  "flowVariables": [
    {
      "variableName": "approvalAmount",
      "expression": "${model.amount}"
    },
    {
      "variableName": "priority",
      "expression": "high"
    }
  ],
  "role": [
    {
      "roleCode": "manager",
      "expression": ["user001", "user002"]
    },
    {
      "roleCode": "reviewer",
      "expression": "${model.reviewers}"
    }
  ]
}
```

### 按节点实例设置
```json
{
  "setType": "byNode",
  "nodeInstId": "${model.currentNodeId}",
  "flowVariables": [
    {
      "variableName": "currentUser",
      "expression": "${model.userId}"
    },
    {
      "variableName": "processTime",
      "expression": "${model.timestamp}"
    }
  ],
  "role": [
    {
      "roleCode": "approver",
      "expression": ["admin", "supervisor"]
    }
  ]
}
```

### 复杂表达式示例
```json
{
  "setType": "byFlow",
  "flowInstId": "${model.workflowId}",
  "flowVariables": [
    {
      "variableName": "departmentBudget",
      "expression": "${model.budget * 1.1}"
    },
    {
      "variableName": "applicantInfo",
      "expression": "${model.employee.name} - ${model.employee.department}"
    }
  ],
  "role": [
    {
      "roleCode": "departmentHead",
      "expression": "${model.deptManagers}"
    },
    {
      "roleCode": "hrApprover",
      "expression": "${model.hrTeam}"
    }
  ]
}
```

## 返回值
返回操作执行的结果。
- 成功时返回1
- 失败时返回错误信息

## 表达式支持
所有配置参数都支持使用表达式从业务模型中动态获取值：
- `${model.fieldName}`: 获取模型中的字段值
- `${model.dataSet.fieldName}`: 获取数据集中的字段值
- 支持复杂的表达式计算和字符串拼接

## 数据处理逻辑
1. **参数验证**: 根据setType验证必要的ID参数
2. **表达式解析**: 将配置中的表达式转换为实际值
3. **变量处理**: 将flowVariables转换为Map<String, String>
4. **角色处理**: 将role转换为Map<String, List<String>>
5. **引擎调用**: 调用flowEngine更新流程团队和变量

## 使用场景
- **动态角色分配**: 根据业务数据动态分配审批人
- **流程变量设置**: 在流程中传递业务数据
- **权限控制**: 动态调整流程节点的执行权限
- **业务规则**: 根据条件设置不同的处理逻辑

## 注意事项
1. flowInstId或nodeInstId必须提供其中一个（根据setType）
2. 表达式中引用的字段必须在业务模型中存在
3. 角色代码必须在工作流引擎中预先定义
4. 用户代码列表中的用户必须在系统中存在
5. 变量名称不能与系统保留变量冲突
6. 表达式支持复杂计算，但要注意性能影响
