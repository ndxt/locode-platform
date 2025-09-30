## 删除工作流

### 接口参数描述

### 示例json 
```json 
{
	"id":"deleteWorkflowj8Lq8csL",
	"type":"deleteWorkflow",
	"x":200,
	"y":6100,
	"properties":{
		"id":"deleteWorkflowj8Lq8csL",
		"type":"deleteWorkflow",
		"typeName":"删除工作流",
		"isSource":true,
		"isBranch":false,
		"processName":"删除工作流",
		"exceptionAsError":true,
		"flowInstId":"流程实例 ID",
		"userCode":"提交用户"
	},
	"text":{
		"x":200,
		"y":6100,
		"value":"删除工作流"
	}
}
```

---

# DeleteWorkFlowOperation - 删除工作流操作

## 操作名称
删除工作流操作

## 操作键值
`deleteWorkflow`

## 描述
删除工作流实例的操作组件，用于终止或删除指定的工作流实例。

## 参数说明

### 基础参数
- **flowInstId** (string): 工作流实例ID，必填
- **deleteType** (string): 删除类型
  - `terminate`: 终止流程
  - `delete`: 物理删除
  - `suspend`: 挂起流程
- **reason** (string): 删除原因
- **userCode** (string): 操作用户代码

### 权限参数
- **forceDelete** (boolean): 强制删除，默认false
- **checkPermission** (boolean): 检查权限，默认true

## 使用示例

### 终止工作流
```json
{
  "flowInstId": "WF_20240515_001",
  "deleteType": "terminate",
  "reason": "业务需求变更，流程不再需要",
  "userCode": "ADMIN"
}
```

### 挂起工作流
```json
{
  "flowInstId": "WF_20240515_002",
  "deleteType": "suspend",
  "reason": "等待外部条件满足",
  "userCode": "MANAGER001"
}
```

### 物理删除工作流
```json
{
  "flowInstId": "WF_20240515_003",
  "deleteType": "delete",
  "reason": "测试流程，可以删除",
  "userCode": "ADMIN",
  "forceDelete": true,
  "checkPermission": false
}
```

### 批量删除工作流
```json
{
  "flowInstIds": [
    "WF_20240515_004",
    "WF_20240515_005",
    "WF_20240515_006"
  ],
  "deleteType": "terminate",
  "reason": "批量清理过期流程",
  "userCode": "ADMIN"
}
```

## 删除类型说明

### terminate (终止)
- 流程状态变为已终止
- 保留流程历史记录
- 通知相关参与者
- 释放流程资源

### delete (删除)
- 物理删除流程实例
- 删除相关历史记录
- 清理流程数据
- 不可恢复

### suspend (挂起)
- 流程状态变为挂起
- 保留流程状态
- 可以后续恢复
- 暂停流程执行

## 返回值
返回删除操作的结果：
- **success**: 成功删除的流程数量
- **failed**: 删除失败的流程数量
- **details**: 详细的删除结果信息

## 权限检查
- 流程创建者可以删除自己的流程
- 流程管理员可以删除任意流程
- 系统管理员拥有最高权限
- 可配置强制删除权限

## 注意事项
- 删除操作不可逆，请谨慎操作
- 终止流程会通知所有参与者
- 物理删除会清理所有相关数据
- 建议先挂起再确认是否删除

## 错误处理
- 流程实例不存在
- 权限不足
- 流程状态不允许删除
- 系统错误