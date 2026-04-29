# 规则驱动工作流引擎设计方案

## 一、需求背景

将"AI驱动的动态工作流"改为"规则驱动的动态工作流"，核心变化：

| 原方案 | 新需求 |
|--------|--------|
| 运行时AI决策下一步 | 运行时纯规则引擎，无需AI |
| 材料只有名称和角色 | 材料关联录入页面 |
| 审核规则只定义审核人 | 审核规则增加触发条件 |
| 审核对象无展示定义 | 审核对象有展示页面和主键 |
| 日志记录 | 待办表 + 日志表 |
| AI决策下一步 | 规则自动生成下一步待办 |

---

## 二、可行性验证

### 结论：完全可行

### 理由

1. **去除AI运行时依赖**：将AI的"智能判断"转化为"预定义规则"，本质上是把AI的决策逻辑固化为条件表达式，技术上更简单、更可控
2. **规则引擎成熟**：项目已有DDE（动态数据引擎），具备表达式解析和执行能力，可直接复用
3. **页面关联**：现有`PageDefine`模块支持页面定义，可直接关联
4. **待办机制**：现有`UserTask`表结构可参考，新建独立的待办表

---

## 三、核心概念定义

### 1. 流程定义结构

```json
{
  "flowCode": "project_approval",
  "flowName": "项目立项审批",
  "subject": {
    "name": "项目",
    "primaryKey": "projectId",
    "displayPage": "page_project_detail",
    "listPage": "page_project_list"
  },
  "materials": [
    {
      "code": "application_form",
      "name": "项目申请书",
      "inputRole": "applicant",
      "inputPage": "page_application_form",
      "required": true,
      "inputCondition": "true"
    },
    {
      "code": "feasibility_report",
      "name": "可行性报告",
      "inputRole": "applicant",
      "inputPage": "page_feasibility_form",
      "required": true,
      "inputCondition": "subject.projectType == 'major'"
    },
    {
      "code": "budget_sheet",
      "name": "预算表",
      "inputRole": "finance_staff",
      "inputPage": "page_budget_form",
      "required": true,
      "inputCondition": "materials.application_form.status == 'submitted'"
    }
  ],
  "reviewRules": [
    {
      "code": "dept_review",
      "name": "部门审核",
      "material": "application_form",
      "reviewers": ["dept_manager"],
      "triggerCondition": "materials.application_form.status == 'submitted'",
      "passCondition": "reviewResult == 'approved'",
      "rejectAction": "return_to_applicant"
    },
    {
      "code": "finance_review",
      "name": "财务审核",
      "material": "budget_sheet",
      "reviewers": ["finance_manager"],
      "triggerCondition": "materials.budget_sheet.status == 'submitted' && reviews.dept_review.status == 'passed'",
      "passCondition": "reviewResult == 'approved' && budget <= 1000000",
      "rejectAction": "return_to_finance_staff"
    }
  ],
  "notifyRules": [
    {
      "triggerCondition": "reviews.finance_review.status == 'passed'",
      "viewers": ["pmo_office"],
      "message": "项目 ${subject.name} 已通过审批"
    }
  ],
  "completionCondition": "reviews.dept_review.status == 'passed' && reviews.finance_review.status == 'passed'",
  "outputTemplate": "approval_certificate"
}
```

---

## 四、数据模型设计

### 1. 流程定义表 `rule_flow_define`

```sql
CREATE TABLE rule_flow_define (
    flow_code VARCHAR(64) PRIMARY KEY,
    flow_name VARCHAR(200) NOT NULL,
    -- 审核对象定义
    subject_name VARCHAR(100),
    subject_primary_key VARCHAR(64),
    subject_display_page VARCHAR(64),
    subject_list_page VARCHAR(64),
    -- 规则JSON
    materials_json TEXT,
    review_rules_json TEXT,
    notify_rules_json TEXT,
    completion_condition VARCHAR(500),
    output_template VARCHAR(64),
    -- 元数据
    version INT DEFAULT 1,
    status CHAR(1) DEFAULT 'A',
    create_time DATETIME,
    update_time DATETIME
);
```

### 2. 材料定义表 `rule_flow_material`

```sql
CREATE TABLE rule_flow_material (
    material_id VARCHAR(64) PRIMARY KEY,
    flow_code VARCHAR(64) NOT NULL,
    material_code VARCHAR(64) NOT NULL,
    material_name VARCHAR(200),
    input_role VARCHAR(64),
    input_page VARCHAR(64),           -- 关联的录入页面
    is_required CHAR(1) DEFAULT 'T',
    input_condition VARCHAR(500),     -- 录入触发条件
    order_ind INT,
    UNIQUE(flow_code, material_code)
);
```

### 3. 审核规则表 `rule_flow_review`

```sql
CREATE TABLE rule_flow_review (
    review_id VARCHAR(64) PRIMARY KEY,
    flow_code VARCHAR(64) NOT NULL,
    review_code VARCHAR(64) NOT NULL,
    review_name VARCHAR(200),
    material_code VARCHAR(64),
    reviewer_roles VARCHAR(500),      -- 审核角色，逗号分隔
    trigger_condition VARCHAR(500),   -- 触发审核的条件
    pass_condition VARCHAR(500),      -- 通过条件
    reject_action VARCHAR(64),        -- 驳回动作
    order_ind INT,
    UNIQUE(flow_code, review_code)
);
```

### 4. 流程实例表 `rule_flow_instance`

```sql
CREATE TABLE rule_flow_instance (
    flow_inst_id VARCHAR(64) PRIMARY KEY,
    flow_code VARCHAR(64) NOT NULL,
    subject_id VARCHAR(64) NOT NULL,  -- 审核对象主键
    subject_name VARCHAR(200),
    inst_status VARCHAR(20),          -- RUNNING/COMPLETED/TERMINATED
    context_json TEXT,                -- 流程上下文（材料状态、审核状态等）
    creator VARCHAR(64),
    create_time DATETIME,
    complete_time DATETIME
);
```

### 5. 待办记录表 `rule_flow_todo`（核心新增）

```sql
CREATE TABLE rule_flow_todo (
    todo_id VARCHAR(64) PRIMARY KEY,
    flow_inst_id VARCHAR(64) NOT NULL,
    flow_code VARCHAR(64) NOT NULL,
    subject_id VARCHAR(64),
    -- 待办类型与内容
    todo_type VARCHAR(20) NOT NULL,   -- INPUT/REVIEW/VIEW
    todo_code VARCHAR(64),            -- 对应material_code或review_code
    todo_name VARCHAR(200),
    -- 页面关联
    action_page VARCHAR(64),          -- 操作页面
    display_page VARCHAR(64),         -- 展示页面
    -- 指派信息
    assignee_role VARCHAR(64),
    assignee_user VARCHAR(64),
    -- 状态
    todo_status VARCHAR(20),          -- PENDING/IN_PROGRESS/COMPLETED/CANCELLED
    -- 时间
    create_time DATETIME,
    claim_time DATETIME,
    complete_time DATETIME,
    -- 来源追溯
    trigger_rule VARCHAR(500),        -- 触发此待办的规则
    prev_todo_id VARCHAR(64)          -- 上一个待办ID
);

CREATE INDEX idx_todo_user ON rule_flow_todo(assignee_user, todo_status);
CREATE INDEX idx_todo_inst ON rule_flow_todo(flow_inst_id, todo_status);
```

### 6. 操作日志表 `rule_flow_log`

```sql
CREATE TABLE rule_flow_log (
    log_id VARCHAR(64) PRIMARY KEY,
    flow_inst_id VARCHAR(64) NOT NULL,
    todo_id VARCHAR(64),
    -- 操作信息
    action_type VARCHAR(20),          -- START/SUBMIT/APPROVE/REJECT/CANCEL
    action_code VARCHAR(64),
    action_name VARCHAR(200),
    -- 操作人
    operator VARCHAR(64),
    operator_name VARCHAR(100),
    -- 操作结果
    action_result VARCHAR(20),
    result_data TEXT,                 -- 操作数据JSON
    remark VARCHAR(500),
    -- 规则执行记录
    triggered_rules TEXT,             -- 本次操作触发的规则
    generated_todos TEXT,             -- 本次操作生成的待办ID列表
    -- 时间
    action_time DATETIME
);

CREATE INDEX idx_log_inst ON rule_flow_log(flow_inst_id, action_time);
```

---

## 五、规则引擎核心设计

### 1. 条件表达式上下文

```java
public class RuleFlowContext {
    private String flowInstId;
    private String subjectId;
    private Map<String, Object> subject;           // 审核对象属性
    private Map<String, MaterialStatus> materials; // 材料状态
    private Map<String, ReviewStatus> reviews;     // 审核状态
    private Map<String, Object> variables;         // 流程变量

    /**
     * 供表达式引擎使用
     * 解析 subject.projectType, materials.xxx.status 等
     */
    public Object getValue(String expression) {
        // 实现表达式解析逻辑
    }
}

public class MaterialStatus {
    private String status;      // PENDING/SUBMITTED/APPROVED/REJECTED
    private Date submitTime;
    private Map<String, Object> data;
}

public class ReviewStatus {
    private String status;      // PENDING/PASSED/REJECTED
    private String reviewer;
    private Date reviewTime;
    private String opinion;
}
```

### 2. 规则引擎接口

```java
public interface RuleFlowEngine {

    /**
     * 启动流程 - 创建实例并生成初始待办
     */
    FlowInstance startFlow(String flowCode, String subjectId, String creator);

    /**
     * 提交材料 - 更新状态并触发规则生成新待办
     */
    void submitMaterial(String flowInstId, String materialCode,
                        Map<String, Object> data, String operator);

    /**
     * 审核操作 - 更新状态并触发规则生成新待办
     */
    void doReview(String flowInstId, String reviewCode,
                  String result, String opinion, String operator);

    /**
     * 核心：根据规则生成待办
     */
    List<TodoItem> evaluateAndGenerateTodos(String flowInstId);

    /**
     * 检查流程是否完成
     */
    boolean checkCompletion(String flowInstId);
}
```

### 3. 待办生成逻辑（核心实现）

```java
@Service
public class RuleFlowEngineImpl implements RuleFlowEngine {

    @Autowired
    private ExpressionEvaluator evaluator; // 复用DDE的表达式引擎

    @Override
    @Transactional
    public List<TodoItem> evaluateAndGenerateTodos(String flowInstId) {
        // 1. 加载流程实例和上下文
        FlowInstance inst = loadInstance(flowInstId);
        RuleFlowContext context = buildContext(inst);
        FlowDefine define = loadDefine(inst.getFlowCode());

        List<TodoItem> newTodos = new ArrayList<>();

        // 2. 评估材料录入规则
        for (MaterialDefine material : define.getMaterials()) {
            if (shouldCreateInputTodo(material, context)) {
                TodoItem todo = createInputTodo(inst, material);
                newTodos.add(todo);
            }
        }

        // 3. 评估审核规则
        for (ReviewRule rule : define.getReviewRules()) {
            if (shouldCreateReviewTodo(rule, context)) {
                TodoItem todo = createReviewTodo(inst, rule);
                newTodos.add(todo);
            }
        }

        // 4. 评估通知规则
        for (NotifyRule rule : define.getNotifyRules()) {
            if (evaluator.evaluate(rule.getTriggerCondition(), context)) {
                sendNotification(inst, rule);
            }
        }

        // 5. 检查完成条件
        if (evaluator.evaluate(define.getCompletionCondition(), context)) {
            completeFlow(inst);
        }

        // 6. 保存待办并记录日志
        saveTodos(newTodos);
        logTodoGeneration(flowInstId, newTodos);

        return newTodos;
    }

    private boolean shouldCreateInputTodo(MaterialDefine material, RuleFlowContext ctx) {
        // 材料未提交 && 触发条件满足 && 没有已存在的待办
        return ctx.getMaterialStatus(material.getCode()) == null
            && evaluator.evaluate(material.getInputCondition(), ctx)
            && !hasPendingTodo(ctx.getFlowInstId(), "INPUT", material.getCode());
    }

    private boolean shouldCreateReviewTodo(ReviewRule rule, RuleFlowContext ctx) {
        // 审核未完成 && 触发条件满足 && 没有已存在的待办
        ReviewStatus status = ctx.getReviewStatus(rule.getCode());
        return (status == null || status.getStatus().equals("PENDING"))
            && evaluator.evaluate(rule.getTriggerCondition(), ctx)
            && !hasPendingTodo(ctx.getFlowInstId(), "REVIEW", rule.getCode());
    }
}
```

---

## 六、系统架构图

```
┌─────────────────────────────────────────────────────────────────┐
│                    规则驱动工作流引擎                            │
├─────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐ │
│  │ 规则定义管理  │  │ 表达式引擎   │  │ 待办生成器             │ │
│  │ FlowDefine   │  │ (复用DDE)    │  │ TodoGenerator          │ │
│  └──────────────┘  └──────────────┘  └────────────────────────┘ │
├─────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐ │
│  │ 流程实例管理  │  │ 待办管理     │  │ 操作日志               │ │
│  │ FlowInstance │  │ TodoManager  │  │ FlowLogger             │ │
│  └──────────────┘  └──────────────┘  └────────────────────────┘ │
├─────────────────────────────────────────────────────────────────┤
│                       页面关联层                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐ │
│  │ 录入页面     │  │ 审核页面     │  │ 展示页面               │ │
│  │ InputPage    │  │ ReviewPage   │  │ DisplayPage            │ │
│  └──────────────┘  └──────────────┘  └────────────────────────┘ │
├─────────────────────────────────────────────────────────────────┤
│                      现有基础设施                                │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐ │
│  │ PageDefine   │  │ 用户/组织    │  │ 通知中心               │ │
│  │ 页面管理     │  │ UserUnit     │  │ Notification           │ │
│  └──────────────┘  └──────────────┘  └────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

---

## 七、核心流程时序

```
用户操作          规则引擎                    待办表              日志表
   │                 │                         │                   │
   │ 1.提交材料      │                         │                   │
   │────────────────>│                         │                   │
   │                 │ 2.更新材料状态           │                   │
   │                 │                         │                   │
   │                 │ 3.评估所有规则           │                   │
   │                 │   - 材料录入条件         │                   │
   │                 │   - 审核触发条件         │                   │
   │                 │   - 完成条件             │                   │
   │                 │                         │                   │
   │                 │ 4.生成新待办             │                   │
   │                 │─────────────────────────>│                   │
   │                 │                         │                   │
   │                 │ 5.记录操作日志           │                   │
   │                 │─────────────────────────────────────────────>│
   │                 │   (含触发规则、生成待办)  │                   │
   │                 │                         │                   │
   │<────────────────│ 6.返回结果               │                   │
   │                 │                         │                   │
```

---

## 八、与原AI方案对比

| 维度 | 原AI方案 | 新规则方案 |
|------|----------|------------|
| 运行时依赖 | 需要AI服务 | 纯规则引擎，无外部依赖 |
| 决策方式 | AI动态判断 | 条件表达式预定义 |
| 可预测性 | 可能有不一致 | 完全确定性 |
| 性能 | AI调用有延迟 | 毫秒级响应 |
| 成本 | AI调用费用 | 无额外成本 |
| 灵活性 | 高（AI理解自然语言） | 中（需要写条件表达式） |
| 可审计性 | 需要记录AI决策 | 规则本身即审计依据 |

---

## 九、AI的定位调整

AI不参与运行时，但可用于：

1. **规则设计辅助**：根据政策文件自动生成规则JSON
2. **条件表达式生成**：自然语言转条件表达式
3. **规则校验**：检查规则完整性和逻辑冲突

---

## 十、结论

改进后的方案完全可行，且更加稳定可控。核心优势：

1. **运行时零AI依赖**：性能和稳定性有保障
2. **规则驱动**：决策过程完全可追溯
3. **页面关联**：用户体验更完整
4. **待办+日志双表**：业务追踪清晰
