# 标准作业过程候选契约

所属领域：sop。状态：候选设计，尚未实施。更新/代码核验：2026-10-14，基线 `b9177d40d`。真源为本方案；复用能力查各领域代码，剩余实施统一见[backlog](../backlog.md)。

> 更新：2026-09-14。目标契约，供后续内容、skill 和服务实现；不是已交付 Schema/API。
> 决策依据见 [01 评估](architecture.md)，阶段安排见 [05 计划](../backlog.md)。

## 1. 设计原则

1. **帮助为主**：默认 advisory，给差距、建议和相关实践；过程不承担底层安全授权。
2. **过程即数据**：定义版本化、可裁剪、可评审；先文件试点再考虑服务化。
3. **方法内容独立**：活动引用 skills、模板和实践，不复制正文；推荐可更新，已执行实例的引用版本/hash 留存，不能静默改变历史门禁。
4. **只读检查与副作用分开**：检查可写 SOP 自身证据，但不得发布工件、同步元数据、运行写 API 或推进业务流程。修复和运行验证有独立授权。
5. **证据适用于具体版本和范围**：阶段完成、定义校验、业务认可、部署成功、运行正确分别举证，不互相替代。
6. **不强制建模或建过程实例**：可选择 P0，也可关闭 SOP；平台现有授权和发布纪律照常生效。

## 2. 逻辑模型与身份

```text
ProcessDefinition
  schemaVersion / processId / version / contentHash / name / status
  applicableScenarios / tailoringRules / sharedFragmentRefs（锁定版本）
  phases[]
    phaseId / goal
    activities[]: activityId / inputs / outputs / role / skillRefs / practiceRefs / templateRefs
    deliverables[]: deliverableId / artifactType / required / selector
    exitGate.conditions[]: conditionId / type / enforcement / applicability / checkSpec
  entryConditions[] / requiredCapabilities[]

ProcessInstance
  instanceId / topUnit / applicationId / moduleId? / workItemId?
  processId / processVersion / definitionHash / tailoredDefinitionHash
  charterRef / planDocumentRef / revision / status(active|completed|cancelled)
  selectedArtifactRefs[] / phaseRuns[] / currentPhaseId
  evidenceRefs[] / decisionRefs[] / eventRefs[]

PhaseRun
  phaseRunId / phaseId / iteration
  state(not_started|in_progress|gate_pending|completed|skipped)
  disposition(satisfied|with_advice|risk_accepted|waived)?
  startedAt / completedAt / evidenceRefs[] / openIssues[]

ArtifactRef（按工件类型取适用字段）
  topUnit / applicationId / artifactType / remoteId
  fileNodeId? / resourceId? / tableId? / moduleId?
  revision? / contentHash / publishedVersion? / environmentId?
  displayPath?（仅展示，不是身份）

ProjectCharter
  目标范围 / 过程与版本 / 裁剪理由 / 负责人与确认角色
  编号验收条目 / 本体是否采用 / 已知约束 / 例外政策 / 引用的现有计划
```

作用域必须含 topUnit/applicationId；moduleId 是可选业务上下文，不是文件目录。文件节点 ID 与 remoteId 不混用，表另核 resourceId/tableId。选择器必须物化本次交付清单：移动/改名不丢引用；删除、替换内容、改变依赖会影响证据；不能用“应用所有工件已通过”覆盖清单外对象。

首期一次实例承载一个明确工作项或小切片，不为每个目录创建实例。应用级总览先由现有计划引用这些切片；模块聚合、并行多个活动实例的 UI 后置。服务化时对选定作用域与 workItemId 的活动实例做唯一性/重复创建控制。

## 3. 检查事实、证据与推进决策

### 3.1 事实结果

| result | 含义 | 使用要求 |
| --- | --- | --- |
| passed | 对当前版本与检查范围已有成功证据 | 仍不代表范围外业务正确 |
| failed | 检查运行完成，断言明确不满足 | 输出可复查差距 |
| unknown | 无权限、环境不可用、适配器不支持、用例未运行或覆盖不足 | 不能填成 passed 或 not_applicable；附原因和下一步 |
| stale | 原证据的工件/依赖/规则/环境基线已变化，或过期 | 旧证据留存；重新检查生成新证据 |
| not_applicable | 依明确适用条件裁剪掉，如未采用本体 | 保存适用性理由；不可用来掩盖失败 |

某次测试执行 failed 可成为原始证据；若原因是执行器缺失，SOP 应归为 unknown 并保留原始错误，不把工具未运行误当业务不合格。

### 3.2 强制级别与豁免

| enforcement | 过程推进决策 | 边界 |
| --- | --- | --- |
| advisory（默认） | 可带建议继续，保存实际 result 与未解决项 | 不能把 failed/unknown 改写成 passed |
| warning | 不满足时由有权限的人确认已知风险后继续，形成 risk_accepted 记录 | 不是修改检查结果，也不是自动豁免 |
| blocking | 必须取得有效 passed/not_applicable，或满足明确可豁免政策 | 仅对启用的 SOP 阶段边界生效，不宣称拦住平台所有操作 |

豁免仅针对项目选择的过程条件，要求原因、范围、审批主体、到期时间和证据版本。项目经理只有在该条件明确授予豁免权时才可批准；SOP 的豁免不能覆盖租户/应用/资源权限、数据范围、回收限制或领域发布批准。未授权写入是底层拒绝，不是可豁免门禁。只针对流程形式的裁剪可由项目偏好降低，安全底线不随“轻量”而降低。

### 3.3 证据契约

每条证据至少记录：evidenceId、实例/阶段运行/conditionId、作用域、工件稳定 ID 与 hash/修订、需求基线、检查器名称/版本、相关参数 hash、执行环境、执行时间、执行者与身份来源、result、覆盖项/未覆盖项、脱敏摘要、原始结果引用。视检查类型增加依赖指纹、发布版本、runId、caseIds、断言和有效期限。

- 不把凭据、业务明细、完整提示词默认落库。原始证据受同一作用域授权，读取时重新检查权限。
- 原始机器结果由可信执行器产生。L0 文件记录是可编辑协作材料，不是防伪审计；L1 服务端证据不可被普通文档写入接口伪造。
- 人工确认绑定实际登录人、角色、具体问题、意见和证据 hash；Agent 只能发起请求或引用已有真实确认，不能填写任意 confirmerId 代签。
- 有效性在使用时复核：工件/hash、相关需求、规则版本、身份授权、环境基线改变则失效。时间窗类检查另有 expiresAt；不是所有检查使用统一 TTL。
- 字段、对象依赖不完整时明确“影响范围未知”，由人补足受影响清单，不能自动宣称只影响一个工件。
- 最小服务需在推进前重核修订和证据依赖；发布前由实际发布路径再次核对。SOP 检查通过不能提供跨服务原子锁。

### 3.4 三种验证方式

machine 由确定的查询/校验适配器形成证据；human 由业务负责人或用户代表回答具体可核对问题，可附多视角 checklist；hybrid 同时保留两类结果。机器预检不能替代语义确认。

“每个页面引用字段与 API/表完全匹配”不是已普遍具备的组合检查。现有映射、本体引用或静态检查只能覆盖其支持的部分，其余保持 unknown 或人工确认。

## 4. 候选检查器与现有抓手

下表是能力目录，**不是首期全部开发承诺**。S0 选三类可真实执行的检查映射；S2 先服务化三类，其他按试点需求增加。

| checkKind | 可复用事实源 | 必须补齐的判定边界 |
| --- | --- | --- |
| artifactExists | 工件查询、workspace 树与领域对象 | 对象未回收且归属正确；节点与对象一致；按选定 ID 集合判断 |
| artifactValid | MCP artifact validate、API/页面静态检查、领域发布校验、本体校验 | TS 与 Java 执行层不同；记录规则版本、支持类型和未覆盖项，不能统一称“服务端全量校验” |
| documentExists | ApplicationDocument 元数据与正文查询 | 按稳定 ID 读正文；元数据列表无正文不等于文档空；空文档合法但可不满足本项目交付要求 |
| artifactPublished | PageDefine、OptApiInfo、FlowInfo 正版本、TablePublishLog/物理结构 | 比较选定内容与发布内容/版本；表还核 ORM/物理效果。仅有旧正式记录或更新时间不够 |
| testPassed | 保存测试结果、编辑器测试中心、真实 API/流程验收结果 | 必须有非零预期用例、全部必需断言、环境与内容绑定；静态/桩测试/真实运行分开，completed 不等于通过 |
| metadataSynced | 经授权读取元数据与目标结构 | 只读比较 freshness/hash；不能调用 sync_metadata 充当检查；技术血缘不是平台表元数据同步 |
| jobRunSucceeded | JobController/JobRun 查询、项目批次与对账记录 | 指定 runId、API、businessDate、环境；终态 SUCCESS 之外按需求验数据正确与新鲜度 |
| dataScopeConfigured | API 绑定、OptDataScope、表达式校验 | 已配置且有效不等于权限正确；读写主体/目标、A/M 类型及越权反例另验。完全未配置可能放行，不能推断为默认安全 |
| ontologyValid（可选） | 现有 ontology validate、来源/引用与批准修订 | 分开结构、来源、业务确认、运行；inferred 不当 confirmed；未采用记不适用 |

testPassed 默认读取既有执行证据。需要重跑有副作用用例时，由已有测试/业务执行入口在明确环境、数据清理与授权范围内执行，再引用结果；检查器不内嵌无限重试或生产写测试。耗时检查使用有界批量和超时，不持有实例锁等待远端响应。

## 5. 裁剪、返工与版本演进

启动时用领域熟悉度、规模、项目类型、团队偏好四项选择过程；P4 另按变更风险/范围裁剪。小改动可合并活动，增加字段需先考虑非空约束、数据回填和下游兼容，不能一概视为低风险。

裁剪结果及理由物化、锁定 hash；阶段运行中需要调整时建立显式变更记录，展示前后差异、重算受影响证据并递增实例 revision，不静默改历史或要求所有变化都靠豁免解决。定义、公共片段、关键方法引用版本固定；升级由授权人选择，原实例不自动跟随最新版。

返工是追加新 PhaseRun/iteration 并登记原因：只重开受影响活动，旧检查、人工确认和推进事件保留。一般状态路径为 not_started → in_progress → gate_pending → completed；skipped 表示明确裁剪或决定跳过，不能等于通过。一次循环达到试点设定的时间/次数预算仍有差距时登记未决项，请人决定缩范围或继续，不无限生成修复。

## 6. 文件形态示例（待实现）

```yaml
schemaVersion: 1
processId: iterative-enhancement
version: 0.1.0
name: 存量小切片迭代
phases:
  - phaseId: verify
    goal: 核对本次需求及受影响工件
    exitGate:
      conditions:
        - conditionId: selected-artifacts-valid
          type: machine
          enforcement: advisory
          checkSpec:
            checkKind: artifactValid
            selector: selectedArtifactRefs
        - conditionId: business-accepted
          type: human
          enforcement: advisory
          confirmerRole: 业务负责人
          confirmQuestion: 本次编号需求的业务结果是否符合约定，仍有哪些未解决项？
```

阶段 S0 将补全 JSON Schema、有效/无效样例与引用校验；当前片段不代表可加载执行。

离线过程定义可用 YAML，项目状态优先复用应用 workspace 中普通 JSON 文档（保留 docType，例如 plan）和 Markdown 章程；采用何种 plan 正文扩展须先核现有契约，不自行覆盖既有字段。在线保存走 WorkspaceSyncManager.commit，使用稳定文档 ID、修订和幂等键；不假定任意 .yaml 已能被 VFS 编辑/导入。离线 process-state 文件仅为试点材料，跨应用导入不迁移“已批准”效力；证据需在目标环境重新核验。

## 7. 与相关体系的边界

| 体系 | 分工 |
| --- | --- |
| 本体 | 可选语义载体，任何过程均可采用、后补或省略；读取当前模型与结果，不复制模型/批准状态，不等待独立运行时 |
| 最佳实践 | 活动引用适用做法与验证范围；成功实践进入内容复审，不自动改已执行门禁 |
| skills 与工具 | skill 负责推荐步骤；工具复用现有契约；服务化后的确定性检查权在可信执行端 |
| 计划、工件关系和 PM | 引用需求、交付物、工作项；SOP 只维护过程与证据，不复制任务状态或因阶段结束自动关闭任务 |
| 业务工作流 | 正式多人确认的可选载体；须绑定 evidence hash 并处理撤回/重评审，不执行整条研发过程 |
| 发布与 JobRun | 保持既有授权、事务、幂等与运行语义；SOP 只读取结果及组织交付清单，不承诺全工件事务或自动回滚 |

本体追溯可扩展为需求→模型元素→工件→测试；未采用时使用需求→工件→测试。本体草稿/来源变化只失效相关证据，不清空所有过程历史。
