# 轻量级审批流引擎设计方案

## 一、设计目标

针对审批流程场景，设计一个简洁易用的轻量级引擎，核心目标：

1. **专注审批**：只处理审批流程，不考虑复杂业务流程
2. **多人审批**：支持多人并行会签、多人串行依次审批
3. **灵活加签**：支持前加签、后加签、并行加签
4. **灵活指定审批人**：支持角色、职务、相对关系、公式等多种方式
5. **统一定义**：流转规则、审批人、审批页面一体化配置
6. **进度可视**：清晰展示审批进度和状态
7. **政务支持**：支持公文审核、证件发放、行政许可等政务场景

---

## 二、核心概念

### 1. 审批流程结构

```
发起 → 阶段1 → 阶段2 → ... → 阶段N → 完成
         ↑_______驳回_________|

阶段内部支持：
┌─────────────────────────────────────┐
│ 单人审批：  A                        │
│ 多人并行：  A ─┬─ 全部通过/一人通过   │
│            B ─┤                     │
│            C ─┘                     │
│ 多人串行：  A → B → C               │
└─────────────────────────────────────┘
```

- 流程由多个阶段组成
- 每个阶段可以有触发条件（条件不满足则跳过）
- 每个阶段支持单人、多人并行、多人串行三种模式
- 驳回可以退回到任意前置阶段
- 加签动态插入临时审批人

### 2. 审批对象类型

| 类型 | 说明 | 示例 |
|------|------|------|
| 业务申请 | 内部业务审批 | 项目立项、请假、报销、采购 |
| 公文审核 | 公文流转审批 | 发文审核、收文办理、文件会签 |
| 证件发放 | 证照办理审批 | 营业执照、许可证、资质证书 |
| 行政许可 | 政务审批事项 | 建设许可、经营许可、备案登记 |

### 3. 审批任务

每个阶段产生的待办事项，指派给具体审批人。

---

## 三、流程定义模型

### 1. 完整示例：项目立项审批

```json
{
  "flowCode": "project_approval",
  "flowName": "项目立项审批",
  "flowType": "BUSINESS",

  "subject": {
    "name": "项目",
    "tableName": "project_info",
    "primaryKey": "project_id",
    "titleField": "project_name",
    "viewPage": "page_project_view"
  },

  "stages": [
    {
      "code": "submit",
      "name": "提交申请",
      "type": "INPUT",
      "approveMode": "SINGLE",
      "assignee": { "type": "INITIATOR" },
      "formPage": "page_project_form",
      "canAddSign": false
    },
    {
      "code": "dept_review",
      "name": "部门审核",
      "type": "APPROVE",
      "approveMode": "SINGLE",
      "assignee": {
        "type": "FORMULA",
        "value": "initiator.deptManager"
      },
      "formPage": "page_approve_form",
      "viewPage": "page_project_view",
      "canAddSign": true,
      "rejectTo": "submit"
    },
    {
      "code": "expert_review",
      "name": "专家评审",
      "type": "APPROVE",
      "approveMode": "PARALLEL",
      "passRule": "ALL",
      "assignee": {
        "type": "ROLE",
        "value": ["tech_expert", "finance_expert"]
      },
      "formPage": "page_expert_review",
      "viewPage": "page_project_view",
      "canAddSign": true,
      "rejectTo": "submit"
    },
    {
      "code": "leader_approval",
      "name": "领导审批",
      "type": "APPROVE",
      "approveMode": "SEQUENTIAL",
      "condition": "subject.budget > 100000",
      "assignee": {
        "type": "POSITION",
        "value": ["副总经理", "总经理"]
      },
      "formPage": "page_approve_form",
      "viewPage": "page_project_view",
      "canAddSign": true,
      "rejectTo": "dept_review"
    }
  ],

  "onComplete": {
    "updateField": { "status": "approved" },
    "notify": ["initiator"]
  }
}
```

### 2. 政务示例：公文发文审核

```json
{
  "flowCode": "document_publish",
  "flowName": "公文发文审核",
  "flowType": "DOCUMENT",

  "subject": {
    "name": "公文",
    "tableName": "official_document",
    "primaryKey": "doc_id",
    "titleField": "doc_title",
    "viewPage": "page_document_view"
  },

  "stages": [
    {
      "code": "draft",
      "name": "拟稿",
      "type": "INPUT",
      "approveMode": "SINGLE",
      "assignee": { "type": "INITIATOR" },
      "formPage": "page_document_draft"
    },
    {
      "code": "dept_review",
      "name": "部门核稿",
      "type": "APPROVE",
      "approveMode": "SINGLE",
      "assignee": { "type": "FORMULA", "value": "initiator.deptManager" },
      "formPage": "page_document_review",
      "rejectTo": "draft"
    },
    {
      "code": "countersign",
      "name": "会签",
      "type": "APPROVE",
      "approveMode": "PARALLEL",
      "passRule": "ALL",
      "condition": "subject.needCountersign == true",
      "assignee": { "type": "FIELD", "value": "subject.countersignDepts" },
      "formPage": "page_countersign",
      "rejectTo": "draft"
    },
    {
      "code": "office_review",
      "name": "办公室审核",
      "type": "APPROVE",
      "approveMode": "SINGLE",
      "assignee": { "type": "ROLE", "value": ["office_director"] },
      "formPage": "page_document_review",
      "rejectTo": "dept_review"
    },
    {
      "code": "leader_sign",
      "name": "领导签发",
      "type": "APPROVE",
      "approveMode": "SINGLE",
      "assignee": { "type": "FIELD", "value": "subject.signLeader" },
      "formPage": "page_leader_sign",
      "rejectTo": "office_review"
    },
    {
      "code": "number_print",
      "name": "编号印发",
      "type": "INPUT",
      "approveMode": "SINGLE",
      "assignee": { "type": "ROLE", "value": ["document_clerk"] },
      "formPage": "page_number_print"
    }
  ],

  "onComplete": {
    "updateField": { "doc_status": "published" },
    "generateDocument": "official_document_template",
    "notify": ["initiator", "subject.countersignDepts"]
  }
}
```

### 3. 政务示例：证件发放

```json
{
  "flowCode": "license_issue",
  "flowName": "营业执照办理",
  "flowType": "LICENSE",

  "subject": {
    "name": "执照申请",
    "tableName": "license_application",
    "primaryKey": "app_id",
    "titleField": "company_name",
    "viewPage": "page_license_view"
  },

  "stages": [
    {
      "code": "apply",
      "name": "提交申请",
      "type": "INPUT",
      "approveMode": "SINGLE",
      "assignee": { "type": "INITIATOR" },
      "formPage": "page_license_apply"
    },
    {
      "code": "material_check",
      "name": "材料审查",
      "type": "APPROVE",
      "approveMode": "SINGLE",
      "assignee": { "type": "ROLE", "value": ["window_staff"] },
      "formPage": "page_material_check",
      "rejectTo": "apply",
      "actions": ["APPROVE", "REJECT", "SUPPLEMENT"]
    },
    {
      "code": "field_verify",
      "name": "现场核查",
      "type": "APPROVE",
      "approveMode": "PARALLEL",
      "passRule": "ALL",
      "condition": "subject.needFieldVerify == true",
      "assignee": { "type": "ROLE", "value": ["field_inspector"] },
      "formPage": "page_field_verify",
      "rejectTo": "apply"
    },
    {
      "code": "approval",
      "name": "审批决定",
      "type": "APPROVE",
      "approveMode": "SEQUENTIAL",
      "assignee": { "type": "ROLE", "value": ["section_chief", "division_director"] },
      "formPage": "page_approval_decision",
      "rejectTo": "material_check"
    },
    {
      "code": "license_make",
      "name": "制证",
      "type": "INPUT",
      "approveMode": "SINGLE",
      "assignee": { "type": "ROLE", "value": ["license_maker"] },
      "formPage": "page_license_make"
    },
    {
      "code": "license_issue",
      "name": "发证",
      "type": "INPUT",
      "approveMode": "SINGLE",
      "assignee": { "type": "ROLE", "value": ["window_staff"] },
      "formPage": "page_license_issue"
    }
  ],

  "onComplete": {
    "updateField": { "status": "issued", "issue_date": "${now}" },
    "generateDocument": "business_license_template",
    "notify": ["initiator"]
  }
}
```

---

## 四、阶段审批模式

### 1. 审批模式说明

| 模式 | 说明 | 通过规则 | 适用场景 |
|------|------|----------|----------|
| `SINGLE` | 单人审批 | 该人通过即通过 | 普通审批节点 |
| `PARALLEL` | 多人并行 | 同时审批，按passRule判断 | 会签、专家评审 |
| `SEQUENTIAL` | 多人串行 | 依次审批，全部通过才通过 | 多级领导审批 |

### 2. 并行审批通过规则 (passRule)

| 规则 | 说明 |
|------|------|
| `ALL` | 全部通过才算通过（会签） |
| `ANY` | 任一人通过即算通过（或签） |
| `MAJORITY` | 过半数通过即算通过（票决） |
| `RATIO:0.7` | 指定比例通过（如70%） |

### 3. 模式示例

```json
// 单人审批
{
  "approveMode": "SINGLE",
  "assignee": { "type": "FORMULA", "value": "initiator.deptManager" }
}

// 多人并行-会签（全部通过）
{
  "approveMode": "PARALLEL",
  "passRule": "ALL",
  "assignee": { "type": "ROLE", "value": ["tech_expert", "finance_expert", "legal_expert"] }
}

// 多人并行-或签（任一通过）
{
  "approveMode": "PARALLEL",
  "passRule": "ANY",
  "assignee": { "type": "POSITION", "value": ["副总经理", "总经理"] }
}

// 多人并行-票决（过半数）
{
  "approveMode": "PARALLEL",
  "passRule": "MAJORITY",
  "assignee": { "type": "ROLE", "value": ["committee_member"] }
}

// 多人串行-依次审批
{
  "approveMode": "SEQUENTIAL",
  "assignee": { "type": "POSITION", "value": ["科长", "处长", "局长"] }
}
```

---

## 五、审批人指派规则

| 类型 | 说明 | 示例 |
|------|------|------|
| `INITIATOR` | 发起人 | `{ "type": "INITIATOR" }` |
| `USER` | 指定用户 | `{ "type": "USER", "value": ["user001"] }` |
| `ROLE` | 角色 | `{ "type": "ROLE", "value": ["dept_manager"] }` |
| `POSITION` | 职务 | `{ "type": "POSITION", "value": ["总经理"] }` |
| `FORMULA` | 公式 | `{ "type": "FORMULA", "value": "initiator.deptManager" }` |
| `FIELD` | 对象字段 | `{ "type": "FIELD", "value": "subject.reviewer" }` |

### 公式语法

```
initiator                    # 发起人
initiator.deptManager        # 发起人的部门主管
initiator.directLeader       # 发起人的直接领导
subject.deptId.manager       # 审批对象所属部门的主管
subject.creatorId.leader     # 审批对象创建人的领导
```

---

## 六、数据模型

### 1. 流程定义表 `opt_flow_define`

```sql
CREATE TABLE opt_flow_define (
    flow_code VARCHAR(64) PRIMARY KEY COMMENT '流程编码',
    flow_name VARCHAR(200) NOT NULL COMMENT '流程名称',
    flow_type VARCHAR(20) COMMENT '流程类型: BUSINESS/DOCUMENT/LICENSE/PERMIT',
    -- 审批对象
    subject_table VARCHAR(64) COMMENT '对象表名',
    subject_pk VARCHAR(64) COMMENT '对象主键字段',
    subject_title VARCHAR(64) COMMENT '对象标题字段',
    subject_view_page VARCHAR(64) COMMENT '对象查看页面',
    -- 配置
    stages_json TEXT COMMENT '阶段配置JSON',
    on_complete_json TEXT COMMENT '完成动作JSON',
    -- 元数据
    status CHAR(1) DEFAULT 'A' COMMENT '状态',
    create_time DATETIME,
    update_time DATETIME
);
```

### 2. 阶段定义表 `opt_flow_stage`

```sql
CREATE TABLE opt_flow_stage (
    stage_id VARCHAR(64) PRIMARY KEY,
    flow_code VARCHAR(64) NOT NULL,
    stage_code VARCHAR(64) NOT NULL COMMENT '阶段编码',
    stage_name VARCHAR(200) COMMENT '阶段名称',
    stage_type VARCHAR(20) COMMENT 'INPUT/APPROVE/NOTIFY',
    -- 审批模式
    approve_mode VARCHAR(20) DEFAULT 'SINGLE' COMMENT 'SINGLE/PARALLEL/SEQUENTIAL',
    pass_rule VARCHAR(20) COMMENT 'ALL/ANY/MAJORITY/RATIO:0.7',
    -- 条件与指派
    stage_condition VARCHAR(500) COMMENT '触发条件',
    assignee_type VARCHAR(20) COMMENT '指派类型',
    assignee_value TEXT COMMENT '指派值',
    -- 页面
    form_page VARCHAR(64) COMMENT '操作页面',
    view_page VARCHAR(64) COMMENT '查看页面',
    -- 流转
    can_add_sign CHAR(1) DEFAULT 'T' COMMENT '允许加签',
    reject_to VARCHAR(64) COMMENT '驳回到阶段',
    order_ind INT COMMENT '顺序',
    UNIQUE(flow_code, stage_code)
);
```

### 3. 流程实例表 `opt_flow_instance`

```sql
CREATE TABLE opt_flow_instance (
    inst_id VARCHAR(64) PRIMARY KEY COMMENT '实例ID',
    flow_code VARCHAR(64) NOT NULL COMMENT '流程编码',
    flow_type VARCHAR(20) COMMENT '流程类型',
    -- 审批对象
    subject_id VARCHAR(64) NOT NULL COMMENT '对象ID',
    subject_title VARCHAR(200) COMMENT '对象标题',
    -- 状态
    current_stage VARCHAR(64) COMMENT '当前阶段',
    inst_status VARCHAR(20) COMMENT 'RUNNING/APPROVED/REJECTED/CANCELLED',
    -- 发起人
    initiator VARCHAR(64) COMMENT '发起人',
    initiator_name VARCHAR(100),
    -- 时间
    create_time DATETIME,
    complete_time DATETIME
);

CREATE INDEX idx_inst_status ON opt_flow_instance(inst_status);
CREATE INDEX idx_inst_initiator ON opt_flow_instance(initiator);
```

### 4. 审批任务表 `opt_flow_task`

```sql
CREATE TABLE opt_flow_task (
    task_id VARCHAR(64) PRIMARY KEY COMMENT '任务ID',
    inst_id VARCHAR(64) NOT NULL COMMENT '实例ID',
    stage_code VARCHAR(64) NOT NULL COMMENT '阶段编码',
    stage_name VARCHAR(200) COMMENT '阶段名称',
    -- 审批模式
    approve_mode VARCHAR(20) COMMENT 'SINGLE/PARALLEL/SEQUENTIAL',
    -- 任务类型
    task_type VARCHAR(20) COMMENT 'NORMAL/ADD_SIGN',
    add_sign_type VARCHAR(20) COMMENT 'BEFORE/AFTER/PARALLEL',
    -- 指派
    assignee VARCHAR(64) COMMENT '处理人',
    assignee_name VARCHAR(100),
    -- 状态
    task_status VARCHAR(20) COMMENT 'PENDING/WAITING/CLAIMED/APPROVED/REJECTED/CANCELLED',
    -- 结果
    result VARCHAR(20) COMMENT '审批结果',
    opinion VARCHAR(1000) COMMENT '审批意见',
    -- 页面
    form_page VARCHAR(64),
    view_page VARCHAR(64),
    -- 时间
    create_time DATETIME,
    claim_time DATETIME,
    complete_time DATETIME,
    -- 顺序（用于串行和加签排序）
    seq_no INT DEFAULT 0 COMMENT '串行序号',
    order_ind INT DEFAULT 0 COMMENT '排序号'
);

CREATE INDEX idx_task_assignee ON opt_flow_task(assignee, task_status);
CREATE INDEX idx_task_inst ON opt_flow_task(inst_id, stage_code);
```

### 5. 操作日志表 `opt_flow_log`

```sql
CREATE TABLE opt_flow_log (
    log_id VARCHAR(64) PRIMARY KEY,
    inst_id VARCHAR(64) NOT NULL,
    task_id VARCHAR(64),
    -- 操作
    action VARCHAR(20) COMMENT 'START/SUBMIT/APPROVE/REJECT/ADD_SIGN/CANCEL/TRANSFER',
    stage_code VARCHAR(64),
    stage_name VARCHAR(200),
    -- 操作人
    operator VARCHAR(64),
    operator_name VARCHAR(100),
    -- 结果
    result VARCHAR(20),
    opinion VARCHAR(1000),
    -- 时间
    action_time DATETIME
);

CREATE INDEX idx_log_inst ON opt_flow_log(inst_id, action_time);
```

---

## 七、核心引擎接口

```java
public interface OptFlowEngine {

    /**
     * 发起审批
     */
    FlowInstance start(String flowCode, String subjectId, String initiator);

    /**
     * 审批通过
     */
    void approve(String taskId, String opinion, String operator);

    /**
     * 驳回
     */
    void reject(String taskId, String opinion, String operator);

    /**
     * 加签
     * @param type BEFORE-前加签, AFTER-后加签, PARALLEL-并行加签
     */
    void addSign(String taskId, String type, List<String> assignees,
                 String reason, String operator);

    /**
     * 转办
     */
    void transfer(String taskId, String toUser, String reason, String operator);

    /**
     * 撤回
     */
    void cancel(String instId, String operator);

    /**
     * 获取我的待办
     */
    List<FlowTask> getMyTasks(String userId);

    /**
     * 获取流程进度
     */
    FlowProgress getProgress(String instId);
}
```

---

## 八、核心流程逻辑

### 1. 发起审批

```java
@Transactional
public FlowInstance start(String flowCode, String subjectId, String initiator) {
    // 1. 加载流程定义
    FlowDefine define = loadDefine(flowCode);

    // 2. 加载审批对象
    Map<String, Object> subject = loadSubject(define, subjectId);

    // 3. 创建流程实例
    FlowInstance inst = new FlowInstance();
    inst.setInstId(generateId());
    inst.setFlowCode(flowCode);
    inst.setFlowType(define.getFlowType());
    inst.setSubjectId(subjectId);
    inst.setSubjectTitle(subject.get(define.getSubjectTitle()).toString());
    inst.setInitiator(initiator);
    inst.setInstStatus("RUNNING");
    inst.setCreateTime(new Date());
    saveInstance(inst);

    // 4. 创建第一个阶段的任务
    StageDefine firstStage = define.getStages().get(0);
    inst.setCurrentStage(firstStage.getCode());
    updateInstance(inst);
    createTasksForStage(inst, firstStage, subject, initiator);

    // 5. 记录日志
    logAction(inst.getInstId(), null, "START", null, null, initiator);

    return inst;
}
```

### 2. 创建阶段任务（支持多人模式）

```java
private void createTasksForStage(FlowInstance inst, StageDefine stage,
                                  Map<String, Object> subject, String initiator) {
    // 解析审批人
    List<String> assignees = assigneeResolver.resolve(
        stage.getAssignee(), initiator, subject);

    if (assignees.isEmpty()) {
        // 没有审批人，自动跳过此阶段
        advanceToNextStage(inst, stage.getCode());
        return;
    }

    String approveMode = stage.getApproveMode();

    switch (approveMode) {
        case "SINGLE":
            // 单人审批：取第一个审批人
            createTask(inst, stage, assignees.get(0), "PENDING", 0, 0);
            break;

        case "PARALLEL":
            // 多人并行：同时创建所有任务
            for (int i = 0; i < assignees.size(); i++) {
                createTask(inst, stage, assignees.get(i), "PENDING", 0, i);
            }
            break;

        case "SEQUENTIAL":
            // 多人串行：第一个PENDING，其他WAITING
            for (int i = 0; i < assignees.size(); i++) {
                String status = (i == 0) ? "PENDING" : "WAITING";
                createTask(inst, stage, assignees.get(i), status, i, i);
            }
            break;
    }
}

private void createTask(FlowInstance inst, StageDefine stage,
                        String assignee, String status, int seqNo, int orderInd) {
    FlowTask task = new FlowTask();
    task.setTaskId(generateId());
    task.setInstId(inst.getInstId());
    task.setStageCode(stage.getCode());
    task.setStageName(stage.getName());
    task.setApproveMode(stage.getApproveMode());
    task.setTaskType("NORMAL");
    task.setAssignee(assignee);
    task.setAssigneeName(getUserName(assignee));
    task.setTaskStatus(status);
    task.setFormPage(stage.getFormPage());
    task.setViewPage(stage.getViewPage());
    task.setSeqNo(seqNo);
    task.setOrderInd(orderInd);
    task.setCreateTime(new Date());
    saveTask(task);
}
```

### 3. 审批通过（支持多人模式）

```java
@Transactional
public void approve(String taskId, String opinion, String operator) {
    FlowTask task = loadTask(taskId);
    FlowInstance inst = loadInstance(task.getInstId());
    FlowDefine define = loadDefine(inst.getFlowCode());
    StageDefine stage = findStage(define, task.getStageCode());

    // 1. 更新任务状态
    task.setTaskStatus("APPROVED");
    task.setResult("APPROVED");
    task.setOpinion(opinion);
    task.setCompleteTime(new Date());
    updateTask(task);

    // 2. 记录日志
    logAction(inst.getInstId(), taskId, "APPROVE",
              task.getStageCode(), task.getStageName(), operator);

    // 3. 根据审批模式处理
    handleApproveByMode(inst, task, stage, define);
}

private void handleApproveByMode(FlowInstance inst, FlowTask task,
                                  StageDefine stage, FlowDefine define) {
    String approveMode = stage.getApproveMode();

    switch (approveMode) {
        case "SINGLE":
            // 单人审批：直接进入下一阶段
            advanceToNextStage(inst, task.getStageCode());
            break;

        case "PARALLEL":
            // 多人并行：检查通过规则
            handleParallelApprove(inst, task, stage, define);
            break;

        case "SEQUENTIAL":
            // 多人串行：激活下一个任务或进入下一阶段
            handleSequentialApprove(inst, task, stage, define);
            break;
    }
}

private void handleParallelApprove(FlowInstance inst, FlowTask task,
                                    StageDefine stage, FlowDefine define) {
    List<FlowTask> stageTasks = loadTasksByStage(inst.getInstId(), task.getStageCode());
    String passRule = stage.getPassRule();

    int total = stageTasks.size();
    int approved = (int) stageTasks.stream()
        .filter(t -> "APPROVED".equals(t.getResult())).count();
    int rejected = (int) stageTasks.stream()
        .filter(t -> "REJECTED".equals(t.getResult())).count();
    int pending = total - approved - rejected;

    boolean shouldPass = false;
    boolean shouldReject = false;

    switch (passRule) {
        case "ALL":
            // 全部通过
            if (approved == total) {
                shouldPass = true;
            } else if (rejected > 0) {
                shouldReject = true;
            }
            break;

        case "ANY":
            // 任一通过
            if (approved > 0) {
                shouldPass = true;
                // 取消其他待办任务
                cancelPendingTasks(inst.getInstId(), task.getStageCode());
            } else if (rejected == total) {
                shouldReject = true;
            }
            break;

        case "MAJORITY":
            // 过半数
            if (approved > total / 2) {
                shouldPass = true;
                cancelPendingTasks(inst.getInstId(), task.getStageCode());
            } else if (rejected > total / 2) {
                shouldReject = true;
                cancelPendingTasks(inst.getInstId(), task.getStageCode());
            }
            break;

        default:
            // RATIO:0.7 格式
            if (passRule.startsWith("RATIO:")) {
                double ratio = Double.parseDouble(passRule.substring(6));
                if (approved >= total * ratio) {
                    shouldPass = true;
                    cancelPendingTasks(inst.getInstId(), task.getStageCode());
                } else if (rejected > total * (1 - ratio)) {
                    shouldReject = true;
                    cancelPendingTasks(inst.getInstId(), task.getStageCode());
                }
            }
    }

    if (shouldPass) {
        advanceToNextStage(inst, task.getStageCode());
    } else if (shouldReject) {
        rejectToStage(inst, stage, define);
    }
    // 否则等待其他人审批
}

private void handleSequentialApprove(FlowInstance inst, FlowTask task,
                                      StageDefine stage, FlowDefine define) {
    // 查找下一个等待中的任务
    FlowTask nextTask = findNextWaitingTask(inst.getInstId(), task.getStageCode(), task.getSeqNo());

    if (nextTask != null) {
        // 激活下一个任务
        nextTask.setTaskStatus("PENDING");
        updateTask(nextTask);
    } else {
        // 所有串行任务完成，进入下一阶段
        advanceToNextStage(inst, task.getStageCode());
    }
}
```

### 4. 驳回

```java
@Transactional
public void reject(String taskId, String opinion, String operator) {
    FlowTask task = loadTask(taskId);
    FlowInstance inst = loadInstance(task.getInstId());
    FlowDefine define = loadDefine(inst.getFlowCode());
    StageDefine stage = findStage(define, task.getStageCode());

    // 1. 更新任务状态
    task.setTaskStatus("REJECTED");
    task.setResult("REJECTED");
    task.setOpinion(opinion);
    task.setCompleteTime(new Date());
    updateTask(task);

    // 2. 取消当前阶段的其他任务
    cancelPendingTasks(inst.getInstId(), task.getStageCode());

    // 3. 记录日志
    logAction(inst.getInstId(), taskId, "REJECT",
              task.getStageCode(), task.getStageName(), operator);

    // 4. 根据通过规则判断是否真的驳回
    if ("PARALLEL".equals(stage.getApproveMode())) {
        // 并行模式下，根据passRule判断
        handleParallelReject(inst, task, stage, define);
    } else {
        // 单人或串行模式，直接驳回
        rejectToStage(inst, stage, define);
    }
}

private void rejectToStage(FlowInstance inst, StageDefine stage, FlowDefine define) {
    String rejectTo = stage.getRejectTo();
    if (rejectTo != null) {
        StageDefine targetStage = findStage(define, rejectTo);
        inst.setCurrentStage(rejectTo);
        updateInstance(inst);

        Map<String, Object> subject = loadSubject(define, inst.getSubjectId());
        createTasksForStage(inst, targetStage, subject, inst.getInitiator());
    } else {
        // 没有指定退回阶段，流程终止
        inst.setInstStatus("REJECTED");
        inst.setCompleteTime(new Date());
        updateInstance(inst);
    }
}
```

### 5. 加签

```java
@Transactional
public void addSign(String taskId, String type, List<String> assignees,
                    String reason, String operator) {
    FlowTask currentTask = loadTask(taskId);
    FlowInstance inst = loadInstance(currentTask.getInstId());

    for (int i = 0; i < assignees.size(); i++) {
        String assignee = assignees.get(i);
        FlowTask signTask = new FlowTask();
        signTask.setTaskId(generateId());
        signTask.setInstId(inst.getInstId());
        signTask.setStageCode(currentTask.getStageCode());
        signTask.setStageName(currentTask.getStageName() + "(加签)");
        signTask.setApproveMode("SINGLE");
        signTask.setTaskType("ADD_SIGN");
        signTask.setAddSignType(type);
        signTask.setAssignee(assignee);
        signTask.setAssigneeName(getUserName(assignee));
        signTask.setFormPage(currentTask.getFormPage());
        signTask.setViewPage(currentTask.getViewPage());
        signTask.setCreateTime(new Date());

        switch (type) {
            case "BEFORE":
                // 前加签：加签任务先执行，当前任务等待
                signTask.setTaskStatus("PENDING");
                signTask.setSeqNo(currentTask.getSeqNo());
                signTask.setOrderInd(currentTask.getOrderInd() - assignees.size() + i);
                if (i == 0) {
                    currentTask.setTaskStatus("WAITING");
                    updateTask(currentTask);
                }
                break;

            case "AFTER":
                // 后加签：当前任务先执行，加签任务等待
                signTask.setTaskStatus("WAITING");
                signTask.setSeqNo(currentTask.getSeqNo() + i + 1);
                signTask.setOrderInd(currentTask.getOrderInd() + i + 1);
                break;

            case "PARALLEL":
                // 并行加签：与当前任务同时执行
                signTask.setTaskStatus("PENDING");
                signTask.setSeqNo(currentTask.getSeqNo());
                signTask.setOrderInd(currentTask.getOrderInd());
                break;
        }

        saveTask(signTask);
    }

    // 记录日志
    logAction(inst.getInstId(), taskId, "ADD_SIGN",
              currentTask.getStageCode(), "加签给:" + String.join(",", assignees),
              operator);
}
```

### 6. 流程推进

```java
private void advanceToNextStage(FlowInstance inst, String currentStageCode) {
    FlowDefine define = loadDefine(inst.getFlowCode());
    Map<String, Object> subject = loadSubject(define, inst.getSubjectId());

    StageDefine nextStage = findNextStage(define, currentStageCode, subject);

    if (nextStage == null) {
        // 流程完成
        completeFlow(inst, define, subject);
    } else {
        // 创建下一阶段任务
        inst.setCurrentStage(nextStage.getCode());
        updateInstance(inst);
        createTasksForStage(inst, nextStage, subject, inst.getInitiator());
    }
}

private StageDefine findNextStage(FlowDefine define, String currentStage,
                                   Map<String, Object> subject) {
    List<StageDefine> stages = define.getStages();
    boolean found = false;

    for (StageDefine stage : stages) {
        if (found) {
            // 检查条件
            if (stage.getCondition() == null ||
                evaluateCondition(stage.getCondition(), subject)) {
                return stage;
            }
            // 条件不满足，跳过此阶段，继续找下一个
        }
        if (stage.getCode().equals(currentStage)) {
            found = true;
        }
    }

    return null; // 没有下一阶段，流程结束
}

private void completeFlow(FlowInstance inst, FlowDefine define, Map<String, Object> subject) {
    inst.setInstStatus("APPROVED");
    inst.setCompleteTime(new Date());
    updateInstance(inst);

    // 执行完成动作
    OnCompleteAction action = define.getOnComplete();
    if (action != null) {
        // 更新对象字段
        if (action.getUpdateField() != null) {
            updateSubjectFields(define, inst.getSubjectId(), action.getUpdateField());
        }
        // 生成文档
        if (action.getGenerateDocument() != null) {
            generateDocument(action.getGenerateDocument(), subject);
        }
        // 发送通知
        if (action.getNotify() != null) {
            sendNotifications(action.getNotify(), inst, subject);
        }
    }
}
```

---

## 八、审批人解析

```java
@Service
public class AssigneeResolver {

    @Autowired
    private UserUnitEngine userUnitEngine;

    public List<String> resolve(AssigneeRule rule, String initiator,
                                 Map<String, Object> subject) {
        switch (rule.getType()) {
            case "INITIATOR":
                return Arrays.asList(initiator);

            case "USER":
                return rule.getValues();

            case "ROLE":
                return userUnitEngine.getUsersByRoles(rule.getValues());

            case "POSITION":
                return userUnitEngine.getUsersByPositions(rule.getValues());

            case "FORMULA":
                return resolveFormula(rule.getValue(), initiator, subject);

            case "FIELD":
                Object value = getFieldValue(subject, rule.getValue());
                return value != null ? Arrays.asList(value.toString()) : Collections.emptyList();

            default:
                throw new IllegalArgumentException("Unknown assignee type: " + rule.getType());
        }
    }

    private List<String> resolveFormula(String formula, String initiator,
                                         Map<String, Object> subject) {
        // 解析公式: initiator.deptManager, subject.deptId.manager 等
        String[] parts = formula.split("\\.");

        if ("initiator".equals(parts[0])) {
            return resolveUserRelation(initiator, parts[1]);
        } else if ("subject".equals(parts[0])) {
            String fieldValue = subject.get(parts[1]).toString();
            if (parts.length > 2) {
                return resolveUnitRelation(fieldValue, parts[2]);
            }
            return Arrays.asList(fieldValue);
        }

        return Collections.emptyList();
    }

    private List<String> resolveUserRelation(String userId, String relation) {
        switch (relation) {
            case "deptManager":
                return userUnitEngine.getDeptManager(userId);
            case "directLeader":
                return userUnitEngine.getDirectLeader(userId);
            default:
                return Collections.emptyList();
        }
    }

    private List<String> resolveUnitRelation(String unitId, String relation) {
        switch (relation) {
            case "manager":
                return userUnitEngine.getUnitManager(unitId);
            default:
                return Collections.emptyList();
        }
    }
}
```

---

## 九、进度查询

```java
public class FlowProgress {
    private String instId;
    private String flowName;
    private String subjectTitle;
    private String status;           // RUNNING/APPROVED/REJECTED/CANCELLED
    private int percent;             // 0-100
    private String currentStage;
    private List<StageProgress> stages;
}

public class StageProgress {
    private String stageCode;
    private String stageName;
    private String status;           // PENDING/RUNNING/COMPLETED/SKIPPED
    private List<TaskInfo> tasks;    // 该阶段的任务（含加签）
}

public class TaskInfo {
    private String taskId;
    private String assignee;
    private String assigneeName;
    private String status;
    private String result;
    private String opinion;
    private Date completeTime;
    private boolean isAddSign;
}
```

```java
public FlowProgress getProgress(String instId) {
    FlowInstance inst = loadInstance(instId);
    FlowDefine define = loadDefine(inst.getFlowCode());
    List<FlowTask> allTasks = loadTasksByInst(instId);

    FlowProgress progress = new FlowProgress();
    progress.setInstId(instId);
    progress.setFlowName(define.getFlowName());
    progress.setSubjectTitle(inst.getSubjectTitle());
    progress.setStatus(inst.getInstStatus());
    progress.setCurrentStage(inst.getCurrentStage());

    // 计算各阶段进度
    List<StageProgress> stageProgresses = new ArrayList<>();
    int completedCount = 0;
    int totalCount = 0;

    for (StageDefine stage : define.getStages()) {
        StageProgress sp = new StageProgress();
        sp.setStageCode(stage.getCode());
        sp.setStageName(stage.getName());

        // 查找该阶段的任务
        List<FlowTask> stageTasks = allTasks.stream()
            .filter(t -> t.getStageCode().equals(stage.getCode()))
            .collect(Collectors.toList());

        if (stageTasks.isEmpty()) {
            // 检查是否被跳过
            if (isStageSkipped(define, stage, inst)) {
                sp.setStatus("SKIPPED");
            } else {
                sp.setStatus("PENDING");
            }
        } else {
            boolean allCompleted = stageTasks.stream()
                .allMatch(t -> "APPROVED".equals(t.getTaskStatus()) ||
                              "REJECTED".equals(t.getTaskStatus()));
            sp.setStatus(allCompleted ? "COMPLETED" : "RUNNING");

            // 转换任务信息
            sp.setTasks(stageTasks.stream().map(this::toTaskInfo).collect(Collectors.toList()));
        }

        if ("COMPLETED".equals(sp.getStatus())) {
            completedCount++;
        }
        if (!"SKIPPED".equals(sp.getStatus())) {
            totalCount++;
        }

        stageProgresses.add(sp);
    }

    progress.setStages(stageProgresses);
    progress.setPercent(totalCount > 0 ? (completedCount * 100 / totalCount) : 0);

    return progress;
}
```

---

## 十、API 接口

```java
@RestController
@RequestMapping("/opt/flow")
@Tag(name = "审批流程")
public class OptFlowController {

    @Autowired
    private OptFlowEngine flowEngine;

    @PostMapping("/start")
    @Operation(summary = "发起审批")
    public ResponseData start(@RequestBody StartRequest req) {
        FlowInstance inst = flowEngine.start(
            req.getFlowCode(),
            req.getSubjectId(),
            getCurrentUser()
        );
        return ResponseData.success(inst);
    }

    @PostMapping("/approve/{taskId}")
    @Operation(summary = "审批通过")
    public ResponseData approve(@PathVariable String taskId,
                                @RequestBody ApproveRequest req) {
        flowEngine.approve(taskId, req.getOpinion(), getCurrentUser());
        return ResponseData.success();
    }

    @PostMapping("/reject/{taskId}")
    @Operation(summary = "驳回")
    public ResponseData reject(@PathVariable String taskId,
                               @RequestBody RejectRequest req) {
        flowEngine.reject(taskId, req.getOpinion(), getCurrentUser());
        return ResponseData.success();
    }

    @PostMapping("/addSign/{taskId}")
    @Operation(summary = "加签")
    public ResponseData addSign(@PathVariable String taskId,
                                @RequestBody AddSignRequest req) {
        flowEngine.addSign(taskId, req.getType(), req.getAssignees(),
                          req.getReason(), getCurrentUser());
        return ResponseData.success();
    }

    @PostMapping("/cancel/{instId}")
    @Operation(summary = "撤回")
    public ResponseData cancel(@PathVariable String instId) {
        flowEngine.cancel(instId, getCurrentUser());
        return ResponseData.success();
    }

    @GetMapping("/myTasks")
    @Operation(summary = "我的待办")
    public ResponseData myTasks() {
        List<FlowTask> tasks = flowEngine.getMyTasks(getCurrentUser());
        return ResponseData.success(tasks);
    }

    @GetMapping("/progress/{instId}")
    @Operation(summary = "审批进度")
    public ResponseData progress(@PathVariable String instId) {
        FlowProgress progress = flowEngine.getProgress(instId);
        return ResponseData.success(progress);
    }

    @GetMapping("/myInitiated")
    @Operation(summary = "我发起的")
    public ResponseData myInitiated() {
        List<FlowInstance> list = flowEngine.getMyInitiated(getCurrentUser());
        return ResponseData.success(list);
    }
}
```

---

## 十一、与现有工作流对比

| 特性 | 现有工作流引擎 | 轻量审批流引擎 |
|------|---------------|---------------|
| 适用场景 | 复杂业务流程 | 审批流程、公文流转、证照办理 |
| 流程结构 | 任意图结构 | 阶段列表（支持条件跳过） |
| 审批模式 | 单人为主 | 单人/多人并行/多人串行 |
| 并行通过规则 | 无 | 全部通过/任一通过/过半数/比例 |
| 配置复杂度 | 高（节点+流转线+条件） | 低（阶段列表+审批人规则） |
| 加签支持 | 需要额外开发 | 内置支持（前/后/并行） |
| 审批人规则 | 基础角色 | 6种规则+公式 |
| 进度展示 | 需要额外开发 | 内置支持 |
| 政务场景 | 需要定制 | 原生支持 |
| 学习成本 | 高 | 低 |

---

## 十二、总结

本方案的核心特点：

1. **极简模型**：流程 = 阶段列表，无需理解复杂的图结构
2. **多人审批**：支持单人、多人并行（会签/或签/票决）、多人串行三种模式
3. **内置加签**：前加签、后加签、并行加签开箱即用
4. **灵活指派**：支持6种审批人指派方式，覆盖常见场景
5. **一体化配置**：阶段定义包含条件、审批人、页面，配置集中
6. **进度可视**：内置进度计算，支持时间轴展示
7. **政务支持**：原生支持公文审核、证件发放、行政许可等政务场景
8. **独立轻量**：不依赖现有工作流引擎，可独立部署
