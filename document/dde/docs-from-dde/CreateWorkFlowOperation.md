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