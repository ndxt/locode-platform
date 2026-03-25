# 新型工作流引擎 - AI智能审批流程

现在的工作流引擎是一个根据规章制度建立的一个状态机，一个图形化绘制的规则引擎。在现在AI加持的场景下这样的机制比较古板，也不灵活。
一般政府的政策文件也只是要求必须具备哪些条件、有哪些文件、经过什么样的职能部门审计就可以通过，我们是否可以用AI做一个灵活的引擎，有以下几点考虑：
1. 业务所需的资料，分别由谁录入
2. 哪些资料需要发送给哪些人审核
3. 哪些资料需要发送给那些人查阅
4. 审核通过的标准
5. 审核报告（证书）的制作条件与格式
6. 流程完成的标记。
AI工作流引擎，根据这些信息自动指派任务，并记录任务执行日志，自动判断流程结束。
————————————
以上是AI流程的设想，请协助判断是否可行？如果可行请给出设计思路与研发计划，或者其他想法与建议。

# 可行性分析

## 结论：可行

基于对现有系统架构的分析，AI工作流引擎的设想是可行的，理由如下：

### 技术基础已具备
1. **AI能力已集成**：项目已有`locode-ai-support`模块，集成了Spring AI Alibaba和通义千问，具备AI对话、Agent、Text2SQL等能力
2. **DDE Agent先例**：`DdeAgentManager`已实现了"根据业务描述生成业务操作流JSON"的能力，证明AI可以理解业务需求并生成结构化输出
3. **工作流引擎成熟**：现有`FlowEngine`、`FlowDefine`、`FlowTaskManager`等组件提供了完整的流程运行时支持

### 核心价值
- **从"画流程图"到"描述规则"**：传统工作流需要精确绘制状态机，AI工作流只需描述业务规则
- **动态适应性**：AI可以根据实际情况动态判断下一步操作，而非固定路径
- **降低使用门槛**：业务人员无需理解流程图概念，用自然语言描述即可

### 风险与挑战
1. **AI决策的可解释性**：需要记录AI的决策依据，便于审计
2. **边界情况处理**：AI可能对模糊规则产生不一致的判断
3. **性能考量**：每次任务分配都调用AI会有延迟和成本

---

# 设计思路

## 一、核心概念重定义

### 1. 流程定义 → 业务规则描述
不再定义节点和流转线，而是定义：

```json
{
  "flowCode": "project_approval",
  "flowName": "项目立项审批",
  "rules": {
    "requiredMaterials": [
      {"name": "项目申请书", "inputRole": "申请人", "required": true},
      {"name": "可行性报告", "inputRole": "申请人", "required": true},
      {"name": "预算表", "inputRole": "财务专员", "required": true}
    ],
    "reviewRules": [
      {"material": "项目申请书", "reviewers": ["部门主管"], "action": "审核"},
      {"material": "可行性报告", "reviewers": ["技术专家", "部门主管"], "action": "审核"},
      {"material": "预算表", "reviewers": ["财务主管"], "action": "审核"}
    ],
    "notifyRules": [
      {"material": "项目申请书", "viewers": ["项目管理办公室"], "action": "查阅"}
    ],
    "approvalCriteria": "所有必需材料审核通过，且预算不超过100万",
    "completionMark": "生成立项批复文件",
    "outputTemplate": "立项批复书模板"
  }
}
```

### 2. 节点实例 → 任务实例
AI根据规则动态生成任务，而非预定义节点：

```java
public class AiTask {
    private String taskId;
    private String flowInstId;
    private String taskType;      // INPUT(录入) / REVIEW(审核) / VIEW(查阅) / OUTPUT(输出)
    private String materialName;  // 关联的资料名称
    private String assignee;      // 指派人
    private String status;        // PENDING / IN_PROGRESS / COMPLETED / REJECTED
    private String aiDecision;    // AI决策说明
    private Date createTime;
    private Date completeTime;
}
```

### 3. 流转规则 → AI决策引擎

```java
public interface AiFlowDecisionEngine {
    /**
     * 根据当前流程状态，决定下一步任务
     * @param flowInstId 流程实例ID
     * @param context 当前上下文（已完成的任务、已提交的材料等）
     * @return 下一批需要创建的任务
     */
    List<AiTask> decideNextTasks(String flowInstId, FlowContext context);

    /**
     * 判断流程是否可以结束
     */
    FlowCompletionResult checkCompletion(String flowInstId, FlowContext context);

    /**
     * 生成审核报告/证书
     */
    Document generateOutput(String flowInstId, FlowContext context);
}
```

## 二、系统架构

```
┌─────────────────────────────────────────────────────────────┐
│                      AI工作流引擎                            │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │ 规则解析器   │  │ AI决策引擎  │  │ 任务调度器          │  │
│  │ RuleParser  │  │ AiDecision  │  │ TaskScheduler       │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │ 材料管理    │  │ 任务管理    │  │ 日志记录            │  │
│  │ Material    │  │ TaskManager │  │ AuditLogger         │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
├─────────────────────────────────────────────────────────────┤
│                    现有基础设施                              │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │ AI Support  │  │ 用户/组织   │  │ 通知中心            │  │
│  │ (通义千问)   │  │ UserUnit    │  │ Notification        │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## 三、核心流程

### 1. 流程启动
```
用户发起申请
  → 解析业务规则
  → AI分析需要哪些材料
  → 创建材料录入任务
  → 分配给对应角色
```

### 2. 任务完成后的决策
```
用户完成任务（提交材料/审核通过）
  → 更新流程上下文
  → AI分析当前状态
  → 决策：
    - 还需要哪些材料？→ 创建录入任务
    - 哪些材料可以送审？→ 创建审核任务
    - 哪些人需要知会？→ 创建查阅任务
    - 是否满足完成条件？→ 生成输出/结束流程
```

### 3. AI决策的Prompt设计
```
你是一个政务审批流程专家。根据以下业务规则和当前状态，决定下一步操作。

【业务规则】
{rules_json}

【当前状态】
- 已提交材料：{submitted_materials}
- 已完成审核：{completed_reviews}
- 待处理任务：{pending_tasks}

【请输出】
1. 需要创建的新任务（JSON数组）
2. 流程是否可以结束（boolean）
3. 决策理由（用于审计日志）
```

## 四、与现有系统的集成

### 复用现有组件
| 现有组件 | 复用方式 |
|---------|---------|
| `FlowInstance` | 扩展，增加AI规则字段 |
| `UserTask` | 改造为`AiTask`，增加AI决策字段 |
| `FlowEngine` | 新建`AiFlowEngine`，调用AI决策 |
| `AiChatManager` | 直接复用，作为AI决策的底层调用 |
| `NotificationCenter` | 复用，发送任务通知 |
| `OperationLog` | 复用，记录AI决策日志 |

### 新增组件
| 组件 | 职责 |
|-----|-----|
| `AiFlowRule` | 业务规则PO |
| `AiFlowRuleDao` | 规则持久化 |
| `AiFlowDecisionEngine` | AI决策核心 |
| `AiTaskManager` | AI任务管理 |
| `MaterialManager` | 材料管理 |

---

# 研发计划

## 第一阶段：基础框架

### 1.1 数据模型设计
- 设计`ai_flow_rule`表（业务规则定义）
- 设计`ai_flow_instance`表（流程实例）
- 设计`ai_task`表（任务实例）
- 设计`ai_material`表（材料管理）
- 设计`ai_decision_log`表（AI决策日志）

### 1.2 核心接口定义
- `AiFlowRuleManager`：规则管理接口
- `AiFlowEngine`：AI流程引擎接口
- `AiDecisionEngine`：AI决策引擎接口
- `AiTaskManager`：任务管理接口

### 1.3 AI决策引擎实现
- 设计决策Prompt模板
- 实现`AiDecisionEngineImpl`
- 集成现有`AiChatManager`

## 第二阶段：流程运行时

### 2.1 流程生命周期
- 流程创建（解析规则、初始化上下文）
- 任务分配（AI决策 + 角色匹配）
- 任务执行（材料提交、审核操作）
- 流程推进（状态更新、下一步决策）
- 流程结束（完成判断、输出生成）

### 2.2 任务管理
- 任务创建与分配
- 任务状态流转
- 任务超时处理
- 任务委托/转办

### 2.3 材料管理
- 材料上传与存储
- 材料版本管理
- 材料审核状态

## 第三阶段：高级特性

### 3.1 审计与追溯
- AI决策日志记录
- 决策可解释性展示
- 流程回溯查询

### 3.2 规则管理
- 规则可视化编辑器
- 规则版本管理
- 规则测试/模拟

### 3.3 智能优化
- 基于历史数据优化决策
- 异常流程预警
- 效率分析报表

## 第四阶段：集成与迁移

### 4.1 与现有工作流并存
- 提供切换开关
- 数据迁移工具

### 4.2 API兼容
- 保持现有API兼容
- 新增AI工作流专用API

---

# 其他建议

## 1. 渐进式实施
建议先选择一个简单的审批场景（如请假审批）作为试点，验证AI决策的准确性和稳定性，再逐步推广到复杂场景。

## 2. 人工兜底机制
AI决策应该有人工干预入口：
- 管理员可以手动指派任务
- 对AI决策不满意时可以人工覆盖
- 关键节点可设置为"AI建议 + 人工确认"模式

## 3. 成本控制
- 对简单决策使用规则引擎，复杂决策才调用AI
- 缓存相似场景的决策结果
- 批量处理任务分配，减少AI调用次数

## 4. 合规性考虑
- 所有AI决策必须有日志
- 提供决策依据的可视化展示
- 支持审计查询和导出
