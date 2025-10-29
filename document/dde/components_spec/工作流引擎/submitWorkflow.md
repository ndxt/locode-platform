## 提交工作流

### 功能说明

### 示例json 

### 旧版json 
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
				"moduleId":"HlS6EfcoTqqskBlqBmTN3Q",
				"optTeamRoleId":"2b1d90bef0824164b612a8283dc3c3a0",
				"roleCode":"kz",
				"roleName":"地点",
				"expression":"角色代码（kz）"
			},
			{
				"modifyTime":"2025-03-31 08:37:35",
				"moduleId":"HlS6EfcoTqqskBlqBmTN3Q",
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
				"moduleId":"HlS6EfcoTqqskBlqBmTN3Q",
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
