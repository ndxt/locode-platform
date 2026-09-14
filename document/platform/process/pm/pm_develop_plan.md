# 项目研发任务管理模块 - 设计方案与研发计划

## 一、模块概述

### 1.1 目标

构建一个项目研发任务管理和工作日志管理系统，实现：
- 项目任务的全生命周期管理（创建、分配、跟踪、完成）
- 基于平台操作日志的自动工作日志收集
- AI 辅助生成每日工作总结

### 1.2 核心业务流程

```
项目组(WorkGroup) → 分配任务(DevelopTaskInfo) → 开发人员执行
                                                      ↓
平台自动记录操作日志(OperationLog in ES) ← 开发人员日常操作
                                                      ↓
每日下班前点击"总结工作" → 系统收集当天操作日志 → AI生成工作总结 → 保存(DevelopTaskLog)
```

## 二、数据模型设计

### 2.1 现有表结构（已定义）

#### f_develop_task_info（研发任务信息表）

| 字段 | 类型 | 说明 |
|------|------|------|
| TASK_ID | VARCHAR(32) | 主键，任务编号 |
| TASK_TITLE | VARCHAR(200) | 任务标题 |
| TASK_CONTENT | TEXT | 任务内容描述 |
| TASK_OFFICER | VARCHAR(32) | 任务执行人（被分配人） |
| TASK_REPORTER | VARCHAR(32) | 任务报告人（创建人） |
| ASSIGN_TIME | DATETIME | 分配时间 |
| WORKLOAD | BIGINT | 实际工作量（分钟） |
| DEADLINE_TIME | DATETIME | 截止时间 |
| TASK_STATE | CHAR(1) | 状态：A未开始 B处理中 C已完成 D已关闭 |
| TASK_CLASS | CHAR(1) | 类别：A任务 B问题 |
| TASK_PRIORITY | CHAR(1) | 优先级：A细微 B次要 C一般 D严重 E致命 |
| ESTIMATE_WORKLOAD | BIGINT | 预估工作量（分钟） |
| APPLICATION_ID | VARCHAR(32) | 关联应用ID |
| MODULE_ID | VARCHAR(32) | 关联模块ID |
| OPT_METHOD | VARCHAR(64) | 操作方法 |
| TOP_UNIT | VARCHAR(32) | 所属租户 |
| USER_CODE | VARCHAR(32) | 操作用户 |

#### f_develop_task_log（开发工作日志表）

| 字段 | 类型 | 说明 |
|------|------|------|
| LOG_ID | VARCHAR(32) | 主键，日志编号 |
| TASK_ID | VARCHAR(32) | 关联任务编号（可为空） |
| APPLICATION_ID | VARCHAR(32) | 业务系统ID |
| LOG_CONTENT | TEXT | 日志内容（AI生成的工作总结） |
| LOG_TYPE | CHAR(1) | 类型：M备注 R日志 S总结 |
| LOG_TIME | DATETIME | 记录时间 |
| WORKLOAD | BIGINT | 自评工作量（小时） |
| CALC_WORKLOAD | INT | 系统计算工作量（小时） |
| CONFIRM_WORKLOAD | INT | 确认工作量（项目经理确认） |
| TOP_UNIT | VARCHAR(32) | 所属租户 |
| USER_CODE | VARCHAR(32) | 操作用户 |

### 2.2 DevelopTaskLog 字段扩展建议

为支持"每日工作总结"功能，建议在 `DevelopTaskLog` 中新增以下字段：

```java
@Column(name = "SUMMARY_DATE")
@Schema(title = "总结日期", description = "工作总结对应的日期，格式 yyyy-MM-dd")
private String summaryDate;

@Column(name = "OPT_LOG_COUNT")
@Schema(title = "操作日志条数", description = "当天收集到的操作日志条数")
private Integer optLogCount;

@Column(name = "SUMMARY_STATUS")
@Schema(title = "总结状态", description = "D:草稿 P:已发布 C:已确认")
private String summaryStatus;
```

### 2.3 关联关系

```
WorkGroup (groupId = applicationId)
    ↓ 1:N
DevelopTaskInfo (applicationId / moduleId)
    ↓ 1:N
DevelopTaskLog (taskId)

OperationLog (ES, userCode + optTime + applicationId)
    → 收集 → DevelopTaskLog (logContent = AI总结)
```

## 三、接口设计

### 3.1 任务管理接口（/pm/task）

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | / | 创建任务 | 项目成员 |
| PUT | / | 修改任务 | 任务创建人/项目管理员 |
| DELETE | /{taskId} | 删除任务 | 项目管理员 |
| GET | /{taskId} | 获取任务详情 | 项目成员 |
| GET | /list | 获取任务列表（分页） | 项目成员 |
| PUT | /state/{taskId} | 更改任务状态 | 任务执行人/管理员 |
| GET | /my | 获取我的任务列表 | 当前用户 |
| GET | /statistics | 任务统计（按状态/人员） | 项目管理员 |

### 3.2 工作日志接口（/pm/task/log）

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| GET | /list/{taskId} | 获取任务日志列表 | 项目成员 |
| POST | / | 添加任务日志/备注 | 项目成员 |
| PUT | /confirm/{logId} | 审核确认工作量 | 项目管理员 |
| POST | /summary | 生成每日工作总结 | 当前用户 |
| GET | /summary/list | 获取我的工作总结列表 | 当前用户 |
| GET | /summary/{summaryDate} | 获取指定日期工作总结 | 当前用户 |

### 3.3 接口详细设计

#### 3.3.1 生成每日工作总结（核心接口）

```
POST /pm/task/log/summary
参数：
  - topUnit: 租户代码
  - summaryDate: 总结日期（默认当天，格式 yyyy-MM-dd）
  
处理流程：
  1. 检查该用户当天是否已有总结（避免重复生成）
  2. 从 Elasticsearch 查询该用户当天的操作日志
     - 过滤条件：userCode + optTime(当天范围) + topUnit
  3. 将操作日志整理为结构化数据
  4. 调用 AI 服务（通义千问）生成工作总结
  5. 计算自动工作量（基于操作日志的时间跨度）
  6. 保存 DevelopTaskLog 记录（logType='S'）
  7. 返回生成的工作总结

返回：
  {
    "logId": "xxx",
    "summaryDate": "2026-05-08",
    "logContent": "AI生成的工作总结内容",
    "calcWorkload": 6,
    "optLogCount": 45
  }
```

#### 3.3.2 创建任务

```
POST /pm/task
RequestBody: DevelopTaskInfo
  - taskTitle: 必填
  - applicationId: 必填（关联项目/应用）
  - taskOfficer: 必填（执行人）
  - taskPriority: 默认 C（一般）
  - taskClass: 默认 A（任务）
  
处理：
  1. 验证用户是否为该项目组成员（WorkGroup）
  2. 生成 taskId（UUID）
  3. 设置 taskState='A'（未开始）
  4. 设置 taskReporter 为当前用户
  5. 设置 assignTime 为当前时间
  6. 保存并返回
```

#### 3.3.3 更改任务状态

```
PUT /pm/task/state/{taskId}
参数：
  - taskState: 目标状态
  
状态流转规则：
  A(未开始) → B(处理中)：任务执行人操作
  B(处理中) → C(已完成)：任务执行人操作
  C(已完成) → D(已关闭)：项目管理员确认关闭
  B(处理中) → A(未开始)：允许回退
  C(已完成) → B(处理中)：允许打回重做
```

## 四、Service 层设计

### 4.1 DevelopTaskManager 接口

```java
public interface DevelopTaskManager {
    
    // === 任务管理 ===
    void createTask(DevelopTaskInfo task);
    void updateTask(DevelopTaskInfo task);
    void deleteTask(String taskId);
    DevelopTaskInfo getTask(String taskId);
    JSONArray listTasks(Map<String, Object> filterMap, PageDesc pageDesc);
    void changeTaskState(String taskId, String newState, String userCode);
    JSONArray listMyTasks(String userCode, String topUnit, String taskState, PageDesc pageDesc);
    JSONObject taskStatistics(String applicationId, String topUnit);
    
    // === 工作日志 ===
    void addTaskLog(DevelopTaskLog log);
    JSONArray listTaskLogs(String taskId, PageDesc pageDesc);
    void confirmWorkload(String logId, Integer confirmWorkload);
    
    // === 每日工作总结 ===
    DevelopTaskLog generateDailySummary(String userCode, String topUnit, String summaryDate);
    JSONArray listMySummaries(String userCode, String topUnit, PageDesc pageDesc);
    DevelopTaskLog getDailySummary(String userCode, String topUnit, String summaryDate);
}
```

### 4.2 核心实现逻辑 - 每日工作总结

```java
@Override
public DevelopTaskLog generateDailySummary(String userCode, String topUnit, String summaryDate) {
    // 1. 检查是否已存在当天总结
    DevelopTaskLog existing = getDailySummary(userCode, topUnit, summaryDate);
    if (existing != null && "P".equals(existing.getSummaryStatus())) {
        throw new ObjectException("当天工作总结已发布，不可重复生成");
    }
    
    // 2. 从 ES 查询当天操作日志
    Map<String, Object> filter = new HashMap<>();
    filter.put("userCode", userCode);
    filter.put("topUnit", topUnit);
    filter.put("optTime_ge", dayStart);  // 当天 00:00:00
    filter.put("optTime_lt", dayEnd);    // 当天 23:59:59
    List<OperationLog> optLogs = optLogManager.listOptLog(topUnit, filter, 0, 500);
    
    // 3. 整理操作日志为结构化文本
    String logSummaryText = formatOperationLogs(optLogs);
    
    // 4. 调用 AI 生成工作总结
    String aiSummary = aiChatManager.generateWorkSummary(logSummaryText, userCode);
    
    // 5. 计算工作量（基于日志时间跨度）
    int calcWorkload = calculateWorkload(optLogs);
    
    // 6. 保存或更新
    DevelopTaskLog log = new DevelopTaskLog();
    log.setLogId(UuidOpt.getUuidAsString32());
    log.setLogContent(aiSummary);
    log.setLogType("S");
    log.setLogTime(new Date());
    log.setSummaryDate(summaryDate);
    log.setCalcWorkload(calcWorkload);
    log.setOptLogCount(optLogs.size());
    log.setSummaryStatus("D");  // 草稿状态
    log.setUserCode(userCode);
    log.setTopUnit(topUnit);
    
    developTaskLogDao.saveNewObject(log);
    return log;
}
```

### 4.3 AI 工作总结 Prompt 设计

```
你是一个项目管理助手，请根据以下开发人员今天在平台上的操作日志，生成一份简洁的工作总结。

要求：
1. 按工作内容分类归纳（如：页面开发、接口调试、数据配置等）
2. 突出主要完成的工作成果
3. 如有未完成的工作，简要说明进展
4. 总结控制在 200 字以内

操作日志：
{logSummaryText}
```

## 五、权限设计

### 5.1 角色定义（复用 WorkGroup）

WorkGroup 中 `groupId` 对应 `applicationId`（项目ID），通过 `roleCode` 区分角色：

| roleCode | 角色 | 权限 |
|----------|------|------|
| manager | 项目经理 | 创建/分配/删除任务、确认工作量、查看所有成员日志 |
| developer | 开发人员 | 查看/执行分配给自己的任务、提交工作日志 |
| developer | 测试人员 | 创建问题(taskClass=B)、验证任务完成 |

### 5.2 权限校验

- 使用 `@CertificateFilter` 注解验证租户和项目成员身份
- 任务操作权限通过 WorkGroup 中的 roleCode 判断
- 工作日志只能查看自己的（项目经理除外）

## 六、与现有系统的集成

### 6.1 操作日志集成（OperationLog → DevelopTaskLog）

系统已有完整的操作日志体系：
- `OperationLog` 存储在 Elasticsearch 中
- 通过 `@RecordOperationLog` 注解自动记录
- 包含字段：userCode、optTime、applicationId、moduleId、optMethod、optContent

工作总结功能通过 `OperationLogWriter.listOptLog()` 查询用户当天的操作日志。

### 6.2 AI 服务集成

复用 `locode-ai-support` 模块中的 AI 聊天能力：
- 使用 `AiChatManager` 调用通义千问生成工作总结
- 可配置 Prompt 模板

### 6.3 项目组集成（WorkGroup）

- `WorkGroup.groupId` = 项目的 `applicationId`
- 通过 WorkGroup 查询项目成员列表
- 通过 WorkGroup.roleCode 判断用户在项目中的角色

## 七、研发计划

### 第一阶段：任务管理基础功能（预计 3 天）

| 序号 | 任务 | 涉及文件 | 说明 |
|------|------|----------|------|
| 1.1 | DevelopTaskInfo PO 字段扩展 | DevelopTaskInfo.java | 确认字段是否需要调整 |
| 1.2 | DevelopTaskLog PO 字段扩展 | DevelopTaskLog.java | 新增 summaryDate、optLogCount、summaryStatus |
| 1.3 | DAO 层自定义查询 | DevelopTaskInfoDao.java, DevelopTaskLogDao.java | 添加按条件查询方法 |
| 1.4 | Service 接口定义 | DevelopTaskManager.java | 定义完整接口 |
| 1.5 | Service 实现 - 任务CRUD | DevelopTaskManagerImpl.java | 实现任务增删改查 |
| 1.6 | Controller - 任务接口 | DevelopTaskController.java | 实现 8 个任务管理接口 |
| 1.7 | 数据库建表/改表 SQL | resources/sql/ | DDL 脚本 |

### 第二阶段：工作日志与总结功能（预计 3 天）

| 序号 | 任务 | 涉及文件 | 说明 |
|------|------|----------|------|
| 2.1 | Service 实现 - 日志管理 | DevelopTaskManagerImpl.java | 日志添加、查询、确认 |
| 2.2 | 操作日志收集逻辑 | DevelopTaskManagerImpl.java | 从 ES 查询并格式化操作日志 |
| 2.3 | AI 总结生成 | DevelopTaskManagerImpl.java | 集成 AI 服务生成工作总结 |
| 2.4 | Controller - 日志接口 | DevelopTaskController.java | 实现 6 个日志管理接口 |
| 2.5 | 国际化消息 | messages*.properties | 添加错误消息 |

### 第三阶段：权限与优化（预计 2 天）

| 序号 | 任务 | 涉及文件 | 说明 |
|------|------|----------|------|
| 3.1 | 权限校验实现 | DevelopTaskController.java | 基于 WorkGroup 的权限验证 |
| 3.2 | 任务统计接口 | DevelopTaskManagerImpl.java | 按状态/人员统计 |
| 3.3 | 单元测试 | test/ | 核心逻辑测试 |
| 3.4 | Swagger 文档完善 | Controller + PO | 补充 @Operation、@Schema 注解 |

### 第四阶段：前端集成（预计 3 天）

| 序号 | 任务 | 说明 |
|------|------|------|
| 4.1 | 任务看板页面 | 任务列表、状态流转、拖拽排序 |
| 4.2 | 任务详情页面 | 任务信息、日志列表、状态变更 |
| 4.3 | 工作总结页面 | 一键生成总结、查看历史总结 |
| 4.4 | 项目统计面板 | 任务完成率、工作量统计图表 |

## 八、技术要点

### 8.1 操作日志查询优化

操作日志存储在 Elasticsearch 中，查询时需注意：
- 使用 `optTime` 范围查询限定当天
- 使用 `userCode` 精确匹配
- 结果按 `optTime` 升序排列，便于理解工作时间线
- 限制最大返回 500 条，避免数据量过大

### 8.2 AI 总结生成策略

- 操作日志先按 `moduleId` 分组，再按时间排序
- 过滤掉重复和无意义的操作（如频繁的查询操作）
- 将操作日志转换为自然语言描述后再交给 AI
- AI 生成结果保存为草稿，用户可编辑后发布

### 8.3 工作量自动计算

```
calcWorkload = (最后一条操作日志时间 - 第一条操作日志时间) 转换为小时
```

去除超过 30 分钟无操作的间隔（视为休息时间）。

### 8.4 并发与幂等

- 同一用户同一天只能有一份工作总结
- 重复点击"生成总结"时，如果已有草稿则覆盖更新
- 已发布的总结不可覆盖，需先撤回

## 九、数据库变更 SQL

```sql
-- DevelopTaskLog 新增字段
ALTER TABLE f_develop_task_log ADD COLUMN SUMMARY_DATE VARCHAR(10) COMMENT '总结日期 yyyy-MM-dd';
ALTER TABLE f_develop_task_log ADD COLUMN OPT_LOG_COUNT INT COMMENT '操作日志条数';
ALTER TABLE f_develop_task_log ADD COLUMN SUMMARY_STATUS CHAR(1) DEFAULT 'D' COMMENT '总结状态 D:草稿 P:已发布 C:已确认';

-- 添加索引
CREATE INDEX idx_task_log_summary ON f_develop_task_log(USER_CODE, SUMMARY_DATE, TOP_UNIT);
CREATE INDEX idx_task_info_officer ON f_develop_task_info(TASK_OFFICER, TASK_STATE, TOP_UNIT);
CREATE INDEX idx_task_info_app ON f_develop_task_info(APPLICATION_ID, TOP_UNIT);
```
