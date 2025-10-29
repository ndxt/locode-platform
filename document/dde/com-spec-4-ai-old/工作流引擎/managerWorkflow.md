## 流程运行管理

### 接口参数描述

### 示例json 
```json 
{
	"id":"managerWorkflowJqDOOr8Z",
	"type":"managerWorkflow",
	"x":200,
	"y":6180,
	"properties":{
		"id":"managerWorkflowJqDOOr8Z",
		"type":"managerWorkflow",
		"typeName":"流程运行管理",
		"isSource":false,
		"isBranch":false,
		"processName":"流程运行管理",
		"exceptionAsError":true,
		"taskType":"4",
		"flowInstId":"流程实例 ID",
		"nodeInstId":"节点实例 ID"
	},
	"text":{
		"x":200,
		"y":6180,
		"value":"流程运行管理"
	}
}
```

---

# 工作流管理操作 (ManagerWorkFlowOperation)

## 操作名称
工作流管理操作

## 操作标识
`managerWorkflow`

## 功能描述
用于管理工作流实例和节点的各种操作，包括停止、暂停、激活工作流实例，以及回退、收回、重置节点等操作。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| taskType | Integer | 是 | 任务类型，决定执行的操作 |
| flowInstId | String | 部分 | 工作流实例ID，当操作类型为1、2、3时必填 |
| nodeInstId | String | 部分 | 节点实例ID，当操作类型为4、5、6时必填 |

### 任务类型说明

| taskType | 操作 | 说明 |
|----------|------|------|
| 1 | 停止工作流实例 | 停止指定的工作流实例 |
| 2 | 暂停工作流实例 | 暂停指定的工作流实例 |
| 3 | 激活工作流实例 | 激活指定的工作流实例 |
| 4 | 回退节点 | 将指定节点回退到上一步 |
| 5 | 收回节点 | 收回指定节点 |
| 6 | 重置节点 | 重新运行指定节点 |

## 使用示例

### 停止工作流实例
```json
{
  "taskType": 1,
  "flowInstId": "flow_inst_001"
}
```

### 暂停工作流实例
```json
{
  "taskType": 2,
  "flowInstId": "flow_inst_001"
}
```

### 激活工作流实例
```json
{
  "taskType": 3,
  "flowInstId": "flow_inst_001"
}
```

### 回退节点
```json
{
  "taskType": 4,
  "nodeInstId": "node_inst_001"
}
```

### 收回节点
```json
{
  "taskType": 5,
  "nodeInstId": "node_inst_001"
}
```

### 重置节点
```json
{
  "taskType": 6,
  "nodeInstId": "node_inst_001"
}
```

## 返回值
操作成功时返回标准的成功响应，包含执行结果的状态信息。

## 注意事项
1. 执行工作流实例操作（停止、暂停、激活）时，必须提供有效的flowInstId
2. 执行节点操作（回退、收回、重置）时，必须提供有效的nodeInstId
3. 所有操作都需要当前用户具有相应的权限
4. 参数支持表达式变换，可以使用变量引用
5. 操作执行时会记录操作日志和用户信息
---

# 工作流任务管理 (WorkFlowTaskManagerOperation)

## 中文名称
工作流任务管理

## 基本信息
- **类名**: WorkFlowTaskManagerOperation
- **操作名称**: TASK_MANAGER
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
提供工作流任务管理功能，包括任务转移和任务委托管理。支持将任务从一个用户转移到另一个用户，以及创建、查询和删除任务委托关系，用于处理用户请假、出差等场景下的任务代理处理。

## 技术实现
- 集成Centit工作流管理服务(FlowManager)
- 支持任务转移和委托管理
- 使用角色委托实体(RoleRelegate)管理委托关系
- 支持表达式动态参数计算

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| id | String | 条件必填 | 输出数据集的唯一标识符（查询操作时必填） | 无 |
| taskType | String | 是 | 任务操作类型 | 无 |

### 任务操作类型说明
| taskType | 描述 | 说明 |
|----------|------|------|
| moveTask | 任务转移 | 将任务从一个用户转移给另一个用户 |
| createRelegate | 创建任务委托 | 创建用户间的任务委托关系 |
| listGrantee | 查询委托人列表 | 获取指定用户作为委托人的委托关系 |
| listGrantor | 查询受委托人列表 | 获取指定用户作为受委托人的委托关系 |
| deleteRelegate | 删除任务委托 | 删除指定的任务委托关系 |

### 各操作类型专用参数

#### moveTask（任务转移）
| 参数名 | 类型 | 必填 | 描述 |
|--------|------|------|------|
| fromUserCode | String | 是 | 原任务处理人代码 |
| toUserCode | String | 是 | 新任务处理人代码 |
| isAllOsId | Boolean | 否 | 是否包含所有系统ID |
| unitCode | String | 否 | 机构代码过滤 |
| optId | String | 否 | 操作ID过滤 |
| flowCode | String | 否 | 流程代码过滤 |

#### createRelegate（创建任务委托）
| 参数名 | 类型 | 必填 | 描述 |
|--------|------|------|------|
| grantee | String | 是 | 委托人代码（原处理人） |
| grantor | String | 是 | 受委托人代码（现处理人） |
| expireTime | Date | 是 | 委托过期时间 |
| unitCode | String | 是 | 机构代码 |
| roleCode | String | 是 | 角色代码 |

#### listGrantee/listGrantor（查询委托列表）
| 参数名 | 类型 | 必填 | 描述 |
|--------|------|------|------|
| grantee | String | 条件必填 | 委托人代码（listGrantee时必填） |
| grantor | String | 条件必填 | 受委托人代码（listGrantor时必填） |

#### deleteRelegate（删除任务委托）
| 参数名 | 类型 | 必填 | 描述 |
|--------|------|------|------|
| grantee | String | 是 | 委托人代码 |
| grantor | String | 是 | 受委托人代码 |

## 使用示例

### 任务转移
```json
{
    "taskType": "moveTask",
    "fromUserCode": "#{originalUser}",
    "toUserCode": "#{targetUser}",
    "unitCode": "#{session.unitCode}",
    "flowCode": "APPROVAL_FLOW"
}
```

### 创建任务委托
```json
{
    "taskType": "createRelegate",
    "grantee": "#{session.userCode}",
    "grantor": "#{deputyUser}",
    "expireTime": "#{vacation.endDate}",
    "unitCode": "#{session.unitCode}",
    "roleCode": "APPROVER"
}
```

### 查询委托人的委托列表
```json
{
    "id": "granteeList",
    "taskType": "listGrantee",
    "grantee": "#{session.userCode}"
}
```

### 查询受委托人的委托列表
```json
{
    "id": "grantorList",
    "taskType": "listGrantor",
    "grantor": "#{session.userCode}"
}
```

### 删除任务委托
```json
{
    "taskType": "deleteRelegate",
    "grantee": "#{originalUser}",
    "grantor": "#{deputyUser}"
}
```

## 返回数据结构

### RoleRelegate委托关系字段说明
```json
{
    "relegateId": "委托关系ID",
    "grantee": "委托人代码",
    "grantor": "受委托人代码",
    "roleCode": "角色代码",
    "unitCode": "机构代码",
    "optId": "操作ID",
    "expireTime": "过期时间",
    "recordDate": "记录时间",
    "topUnit": "顶级机构代码"
}
```

### 查询委托列表返回示例
```json
[
    {
        "relegateId": "REL001",
        "grantee": "USER001",
        "grantor": "USER002",
        "roleCode": "APPROVER",
        "unitCode": "DEPT001",
        "expireTime": "2024-02-01T18:00:00.000+08:00",
        "recordDate": "2024-01-15T09:00:00.000+08:00"
    }
]
```

## 业务场景

### 请假委托
```json
{
    "taskType": "createRelegate",
    "grantee": "#{leaveUser}",
    "grantor": "#{backupUser}",
    "expireTime": "#{leaveApplication.endDate}",
    "unitCode": "#{session.unitCode}",
    "roleCode": "#{leaveUser.primaryRole}"
}
```

### 出差任务转移
```json
{
    "taskType": "moveTask",
    "fromUserCode": "#{businessTripUser}",
    "toUserCode": "#{standbyUser}",
    "flowCode": "#{urgentFlow}"
}
```

### 临时权限委托
```json
{
    "taskType": "createRelegate",
    "grantee": "#{manager}",
    "grantor": "#{assistant}",
    "expireTime": "#{temporaryPeriod.endTime}",
    "roleCode": "TEMP_APPROVER"
}
```

### 批量任务转移
```json
{
    "taskType": "moveTask",
    "fromUserCode": "#{departingEmployee}",
    "toUserCode": "#{replacementEmployee}",
    "unitCode": "#{targetDepartment}",
    "isAllOsId": true
}
```

## 注意事项

1. **权限验证**: 确保操作用户有权限进行任务转移或委托操作
2. **委托有效期**: 创建委托时必须设置合理的过期时间
3. **数据一致性**: 任务转移会影响工作流的执行状态
4. **表达式计算**: 所有参数都支持表达式动态计算
5. **级联影响**: 删除委托关系可能影响正在进行的任务处理
6. **审计跟踪**: 所有操作都会记录操作人和操作时间

## 委托管理最佳实践

### 定期委托清理
定期检查和清理过期的委托关系：
```json
{
    "id": "expiredDelegations",
    "taskType": "listGrantee",
    "grantee": "#{cleanupUser}"
}
```

### 委托权限控制
确保委托关系符合组织权限规则：
```json
{
    "taskType": "createRelegate",
    "grantee": "#{supervisor}",
    "grantor": "#{subordinate}",
    "roleCode": "#{limitedRole}"
}
```

### 紧急任务处理
为紧急情况预设任务转移规则：
```json
{
    "taskType": "moveTask",
    "fromUserCode": "#{unavailableUser}",
    "toUserCode": "#{emergencyBackup}",
    "optId": "#{emergencyOpt}"
}
```

## 错误处理

- **701**: 必填字段为空（fromUserCode、toUserCode、grantee、grantor等）
- **权限异常**: 用户无权限进行任务管理操作
- **业务异常**: 委托关系冲突或任务状态不允许转移
- **数据异常**: 用户代码、角色代码等不存在
- **表达式异常**: 动态参数计算失败

## 依赖项
- Centit工作流管理服务(FlowManager)
- 角色委托实体(RoleRelegate)
- JSON转换器(JSONTransformer)
- BizModel数据模型

## 相关操作
- WorkFlowUserTaskOperation: 工作流用户任务
- SubmitWorkFlowOperation: 提交工作流
- WorkFlowInstNodesOperation: 工作流实例节点查询
- UserFilterOperation: 用户过滤操作

## 应用场景
- 人员调动任务转移
- 请假期间任务委托
- 临时权限授权
- 紧急任务处理
- 组织架构调整
- 权限管理维护
