## 消息发送

### 接口参数描述

### 示例json 
```json 
{
	"id":"msgSendXJpzj5hB",
	"type":"msgSend",
	"x":200,
	"y":5480,
	"properties":{
		"id":"msgSendXJpzj5hB",
		"type":"msgSend",
		"typeName":"消息发送",
		"isSource":true,
		"isBranch":false,
		"processName":"消息发送",
		"exceptionAsError":true,
		"sendType":"M",
		"mailServer":"sysMail",
		"optUsers":"optUser",
		"subject":"@邮件主题",
		"content":"email content 邮件的内容"
	},
	"text":{
		"x":200,
		"y":5480,
		"value":"消息发送"
	}
}
```

---

# 邮件操作 (MailBizOperation)

## 操作名称
邮件操作

## 操作标识
`mail`

## 功能描述
发送邮件通知。支持通过配置的邮件服务器向指定用户发送邮件消息，可以自定义邮件主题和内容。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| id | String | 是 | 目标数据集名称 |
| sendType | String | 是 | 发送类型："M"-邮件 |
| mailServer | String | 是 | 邮件服务器资源标识 |
| optUsers | String | 是 | 接收用户列表，支持表达式 |
| subject | String | 是 | 邮件主题，支持表达式 |
| content | String | 是 | 邮件内容，支持表达式 |

### 发送类型说明

| sendType | 说明 |
|----------|------|
| M | 邮件发送（目前唯一支持的类型） |

## 使用示例

### 基本邮件发送
```json
{
  "id": "mailResult",
  "sendType": "M",
  "mailServer": "smtp_server_01",
  "optUsers": "user001,user002",
  "subject": "系统通知",
  "content": "您好，这是一条系统通知消息。"
}
```

### 动态邮件发送
```json
{
  "id": "dynamicMail",
  "sendType": "M",
  "mailServer": "company_smtp",
  "optUsers": "${recipientList}",
  "subject": "订单状态更新 - ${orderNumber}",
  "content": "亲爱的${customerName}，您的订单${orderNumber}状态已更新为：${orderStatus}"
}
```

### 批量通知邮件
```json
{
  "id": "batchNotification",
  "sendType": "M",
  "mailServer": "notification_smtp",
  "optUsers": "${departmentUsers}",
  "subject": "月度报告 - ${reportMonth}",
  "content": "各位同事，${reportMonth}月度报告已生成，请查看附件。报告摘要：${reportSummary}"
}
```

### 系统告警邮件
```json
{
  "id": "alertMail",
  "sendType": "M",
  "mailServer": "alert_smtp",
  "optUsers": "${adminUsers}",
  "subject": "系统告警 - ${alertLevel}",
  "content": "检测到系统异常：\n时间：${alertTime}\n级别：${alertLevel}\n描述：${alertDescription}\n请及时处理。"
}
```

## 邮件服务器配置
需要在元数据中预先配置邮件服务器信息：

```json
{
  "sourceId": "smtp_server_01",
  "sourceName": "企业邮件服务器",
  "sourceType": "smtp",
  "databaseUrl": "smtp.company.com:587",
  "username": "noreply@company.com",
  "password": "encrypted_password",
  "extProps": {
    "smtp.auth": "true",
    "smtp.starttls.enable": "true",
    "smtp.ssl.enable": "false"
  }
}
```

## 用户支持
- **用户解析**：通过SystemUserEmailSupport自动解析用户邮箱
- **多用户支持**：支持向多个用户同时发送邮件
- **用户格式**：用户列表可以是逗号分隔的字符串

## 消息格式
系统会自动创建NoticeMessage对象，包含以下信息：

| 字段 | 说明 |
|------|------|
| topUnit | 顶级单位 |
| operation | 操作系统ID |
| method | 操作方法ID |
| subject | 邮件主题 |
| content | 邮件内容 |

## 表达式支持
以下参数支持表达式语法：

- **optUsers**：可以动态计算接收用户列表
- **subject**：可以使用变量构建动态主题
- **content**：可以使用变量构建动态内容

### 表达式示例
```json
{
  "optUsers": "${approverList}",
  "subject": "工作流${workflowName}需要您的审批",
  "content": "流程：${workflowName}\n申请人：${applicant}\n申请时间：${applyTime}\n请登录系统进行审批。"
}
```

## 返回值
返回邮件发送结果，包含发送状态和详细信息。

### 成功发送
```json
{
  "code": 0,
  "message": "邮件发送成功",
  "data": {
    "sentCount": 2,
    "successUsers": ["user001", "user002"]
  }
}
```

### 发送失败
```json
{
  "code": 500,
  "message": "邮件发送失败",
  "data": {
    "errorInfo": "SMTP连接失败"
  }
}
```

## 安全特性
1. **密码加密**：邮件服务器密码经过加密存储
2. **权限控制**：基于用户权限发送邮件
3. **内容过滤**：自动处理邮件内容安全
4. **日志记录**：记录邮件发送日志

## 错误处理
常见错误情况：

1. **服务器配置错误**：邮件服务器信息不正确
2. **认证失败**：用户名或密码错误
3. **网络问题**：无法连接到邮件服务器
4. **用户不存在**：指定的用户不存在或没有邮箱
5. **内容格式错误**：邮件内容格式不符合要求

## 使用场景

### 工作流通知
```json
{
  "id": "workflowNotice",
  "sendType": "M",
  "mailServer": "workflow_smtp",
  "optUsers": "${nextApprovers}",
  "subject": "待办任务：${taskTitle}",
  "content": "您有新的待办任务需要处理：\n任务：${taskTitle}\n发起人：${initiator}\n紧急程度：${priority}"
}
```

### 数据报告分发
```json
{
  "id": "reportDistribution",
  "sendType": "M",
  "mailServer": "report_smtp",
  "optUsers": "${reportSubscribers}",
  "subject": "数据报告 - ${reportDate}",
  "content": "报告日期：${reportDate}\n报告类型：${reportType}\n关键指标：${keyMetrics}"
}
```

### 系统维护通知
```json
{
  "id": "maintenanceNotice",
  "sendType": "M",
  "mailServer": "system_smtp",
  "optUsers": "${allUsers}",
  "subject": "系统维护通知",
  "content": "系统将于${maintenanceTime}进行维护，预计持续${duration}小时，请提前保存工作。"
}
```

## 注意事项
1. **服务器配置**：必须预先配置有效的邮件服务器信息
2. **用户邮箱**：确保目标用户配置了有效的邮箱地址
3. **网络连接**：确保能够访问邮件服务器
4. **发送频率**：避免频繁发送导致被标记为垃圾邮件
5. **内容编码**：支持UTF-8编码的中文内容
6. **表达式计算**：参数表达式会在发送前计算
7. **错误重试**：发送失败时可以考虑重试机制
8. **日志审计**：所有邮件发送都会记录审计日志
9. **用户隐私**：注意保护用户邮箱地址隐私
10. **邮件格式**：支持纯文本和HTML格式邮件