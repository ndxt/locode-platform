## 消息服务注册器

# 消息服务操作注册器 (MsgRegisterOperation)

消息服务系统的核心注册组件文档。# 消息服务操作注册器 (MsgRegisterOperation)

## 中文名称
消息服务操作注册器

## 基本信息
- **类名**: MsgRegisterOperation
- **类型**: Spring组件(@Component)
- **包路径**: com.centit.dde
- **作用**: 负责将消息服务相关的业务操作注册到数据处理引擎中

## 功能描述
MsgRegisterOperation是消息服务插件的核心注册组件，负责在系统启动时自动将邮件发送等消息服务操作注册到DDE业务操作流程中，使系统能够支持邮件通知、短信发送等消息服务功能。

## 技术实现
- 使用Spring框架的@Component和@Resource注解
- 通过@PostConstruct注解在Bean初始化后自动执行注册
- 集成DDE业务操作流程(BizOptFlow)
- 依赖源信息元数据服务(SourceInfoMetadata)
- 使用常量定义操作名称(ConstantValue.MSG_SEND)

## 注册的操作

### 邮件发送操作 (MSG_SEND)
- **操作名称**: MSG_SEND（来自ConstantValue常量）
- **实现类**: MailBizOperation
- **功能**: 发送邮件消息
- **支持特性**:
  - HTML邮件内容
  - 附件发送
  - 多收件人
  - 抄送和密送
  - 邮件模板

## 类结构分析

### 依赖注入
```java
@Resource
private BizOptFlow bizOptFlow;  // 业务操作流程管理器

@Resource
private SourceInfoMetadata sourceInfoMetadata;  // 数据源元数据服务
```

### 初始化方法
```java
@PostConstruct
void registerOperation() {
    // 注册邮件发送操作
    bizOptFlow.registerOperation(ConstantValue.MSG_SEND, new MailBizOperation(sourceInfoMetadata));
}
```

## 使用方式

### 在DDE流程中发送邮件
```json
{
    "operation": "MSG_SEND",
    "id": "mailResult",
    "mailConfig": "default_mail_server",
    "subject": "业务通知",
    "content": "#{mailContent}",
    "recipients": ["user@example.com"],
    "isHtml": true
}
```

### 发送带附件的邮件
```json
{
    "operation": "MSG_SEND",
    "id": "mailWithAttachment",
    "mailConfig": "smtp_server_1",
    "subject": "报告邮件",
    "content": "请查收附件中的报告",
    "recipients": ["#{manager.email}"],
    "cc": ["#{supervisor.email}"],
    "attachments": ["#{reportFile}"]
}
```

### 使用邮件模板
```json
{
    "operation": "MSG_SEND",
    "id": "templateMail",
    "template": "approval_notification",
    "templateData": {
        "userName": "#{user.name}",
        "flowName": "#{workflow.name}",
        "approvalResult": "#{approval.result}"
    },
    "recipients": ["#{user.email}"]
}
```

## 配置要求

### Maven依赖
```xml
<dependency>
    <groupId>com.centit.dde</groupId>
    <artifactId>centit-dde-msg-plugin</artifactId>
    <version>${project.version}</version>
</dependency>
```

### Spring配置
需要在Spring配置中启用组件扫描：
```java
@ComponentScan(basePackages = {"com.centit.dde"})
```

### 邮件服务器配置
需要在SourceInfoMetadata中配置邮件服务器信息：
```yaml
mail:
  servers:
    default_mail_server:
      host: smtp.example.com
      port: 587
      username: noreply@example.com
      password: mail_password
      properties:
        mail.smtp.auth: true
        mail.smtp.starttls.enable: true
    smtp_server_1:
      host: mail.company.com
      port: 25
      username: system@company.com
      password: system_password
```

## 注册流程

### 1. Spring容器启动
Spring容器启动时扫描并创建MsgRegisterOperation Bean实例。

### 2. 依赖注入
自动注入BizOptFlow和SourceInfoMetadata依赖。

### 3. 后置处理
@PostConstruct注解的registerOperation方法被调用，执行操作注册。

### 4. 操作可用
注册完成后，MSG_SEND操作可在DDE流程中使用。

## 扩展方式

### 添加新的消息服务操作
```java
@PostConstruct
void registerOperation() {
    // 现有注册
    bizOptFlow.registerOperation(ConstantValue.MSG_SEND, new MailBizOperation(sourceInfoMetadata));

    // 添加新的消息服务操作
    bizOptFlow.registerOperation("SMS_SEND", new SmsBizOperation(sourceInfoMetadata));
    bizOptFlow.registerOperation("WECHAT_SEND", new WechatBizOperation(sourceInfoMetadata));
    bizOptFlow.registerOperation("DINGTALK_SEND", new DingTalkBizOperation(sourceInfoMetadata));
}
```

### 自定义邮件操作
```java
// 添加批量邮件发送操作
bizOptFlow.registerOperation("BATCH_MAIL", new BatchMailBizOperation(sourceInfoMetadata));

// 添加邮件模板操作
bizOptFlow.registerOperation("TEMPLATE_MAIL", new TemplateMailBizOperation(sourceInfoMetadata));
```

## 相关组件

### MailBizOperation
- 实现邮件发送功能
- 支持HTML和纯文本邮件
- 支持附件发送
- 支持多收件人、抄送、密送
- 支持邮件模板渲染

### BizOptFlow
- DDE核心业务操作流程管理器
- 负责操作的注册、查找和执行
- 提供操作生命周期管理

### SourceInfoMetadata
- 数据源元数据管理服务
- 提供邮件服务器配置信息
- 支持多邮件服务器配置

### ConstantValue
- 定义系统常量
- 包含MSG_SEND等操作名称常量
- 保证操作名称的一致性

## 邮件服务特性

### 支持的邮件类型
- **纯文本邮件**: 简单文本内容
- **HTML邮件**: 富文本格式邮件
- **混合邮件**: 同时包含文本和HTML内容

### 收件人配置
- **收件人(To)**: 主要收件人列表
- **抄送(CC)**: 抄送收件人列表
- **密送(BCC)**: 密送收件人列表

### 附件支持
- **文件附件**: 支持各种格式的文件附件
- **内联附件**: 支持邮件正文中的内联图片
- **批量附件**: 支持多个附件同时发送

## 使用场景

### 业务通知
```json
{
    "operation": "MSG_SEND",
    "subject": "订单状态更新",
    "content": "您的订单 #{order.id} 状态已更新为：#{order.status}",
    "recipients": ["#{customer.email}"]
}
```

### 系统告警
```json
{
    "operation": "MSG_SEND",
    "subject": "系统告警 - #{alert.level}",
    "content": "检测到系统异常：#{alert.message}",
    "recipients": ["#{admin.emails}"],
    "priority": "HIGH"
}
```

### 工作流通知
```json
{
    "operation": "MSG_SEND",
    "template": "workflow_notification",
    "templateData": {
        "taskName": "#{task.name}",
        "assignee": "#{task.assignee}",
        "dueDate": "#{task.dueDate}"
    },
    "recipients": ["#{task.assignee.email}"]
}
```

### 报表分发
```json
{
    "operation": "MSG_SEND",
    "subject": "#{report.title} - #{currentDate}",
    "content": "请查收附件中的报表文件",
    "recipients": ["#{report.recipients}"],
    "attachments": ["#{report.filePath}"]
}
```

## 注意事项

1. **启动顺序**: 确保在使用邮件操作前，MsgRegisterOperation已经完成初始化
2. **配置依赖**: 需要正确配置SourceInfoMetadata中的邮件服务器信息
3. **Spring上下文**: 该组件依赖Spring容器管理，需要在Spring应用中使用
4. **邮件限制**: 注意邮件服务器的发送限制和频率控制
5. **安全配置**: 邮件服务器密码等敏感信息需要安全存储

## 错误处理

- **依赖缺失**: 如果BizOptFlow或SourceInfoMetadata注入失败，启动时会报错
- **配置错误**: 如果邮件服务器配置信息错误，在发送邮件时会报错
- **网络异常**: 邮件服务器连接失败会导致发送失败
- **认证失败**: 邮件服务器认证信息错误

## 相关操作
- MailBizOperation: 邮件业务操作的具体实现
- FileUploadOperation: 文件上传（用于邮件附件）
- TemplateOperation: 模板处理（用于邮件模板）

## 应用场景
- 业务流程通知
- 系统告警发送
- 报表自动分发
- 用户注册确认
- 密码重置通知
- 工作流状态通知