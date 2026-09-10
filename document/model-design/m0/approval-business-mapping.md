# 行政审批试点：业务对象与工件映射确认单

日期：2026-09-10。技术基线 `1e65d51fd` 已推送至 `origin/feature/ontology`；本单及后续验证为第二轮工作。

状态：开发库事实已核对；业务模型和角色范围待用户确认。测试中的 `automated-test-only` 只模拟复核，不代表业务签字。

可审阅的候选定义：[approval-pilot.ontology.json](./approval-pilot.ontology.json)。含真实来源 ID、六个查询参数和建议角色；尚未写入开发库，provenance 保留 inferred，不能直接发布。

## 1. 范围与事实来源

- 应用：商务厅行政审批系统 `P5r46zx8`，租户 `Txuy9xgj`。
- 本体设计模块：`P5r46zx8_7jFPWQVQThagZUqYdhB9Sg`；表设计文档 `09d3926f770a82d58055761849f9563e`。
- API/页面主要位于 `P5r46zx8_files`，流程位于 `P5r46zx8_flow`。同应用跨模块引用符合当前授权契约。
- 只查询工件定义、表结构与角色元数据；未查询申请人业务记录，未执行业务 API，也未修改开发库。

## 2. 待确认业务模型

| 语义对象 | 真实来源 | 主键/关系 | 建议边界 |
| --- | --- | --- | --- |
| `approvalCase` 行政审批办件 | `OPT_BASE_INFO` | `DJ_ID`；已有列 BIZSTATE、FLOWCODE、OPTID | 办件身份、业务状态与流程关联 |
| `applicationDetail` 审批申请资料 | `OPT_APPLY_INFO` | `DJ_ID`；与办件按 DJ_ID 关联 | 申请材料与申请人信息，申请人名称在 Agent 上下文隐藏 |
| `approval.details` 办件申请资料 | 两表共享 DJ_ID，登记保存同时写两表 | 候选 one-to-one；非数据库外键验收结论 | 完整办件按一对一建模；历史缺项/孤立资料尚未抽样统计 |

`V_OPT_APPLY_INFO` 是查询读模型，不另外制造同一办件的第三个业务身份。表结构事实与保存实现支持此划分，最终术语、关联基数及历史例外由业务确认。

## 3. 动作和页面的真实调用链

| 建议动作 | API | 源码事实 | 定义级风险与可见性建议 |
| --- | --- | --- | --- |
| `approval.list` 查询审批办件 | `02c88339` | 查询 V_OPT_APPLY_INFO、LOCODE_OPT_FLOW_LINK；6 个已登记查询参数 | query/read，可发现 |
| `approval.save` 保存审批登记 | `c318262e2fc1` | 实现包含写 OPT_BASE_INFO、OPT_APPLY_INFO | command/reversible-write；需人工确认；暂不供 Agent 发现/执行 |
| `approval.start` 发起审批流程 | `032fae383093` | 写 OPT_BASE_INFO、关联流程；实际流程由办件和业务映射选择 | command/approval；人工确认；暂不发现/执行 |
| `approval.submit` 提交审批任务 | `b59cc36ffe14` | 办理页提交动作使用此 API，涉及流程推进与关联信息 | command/approval；人工确认；暂不发现/执行 |

上述 API 的 TASK_TYPE 都是 `G`，不能用 HTTP 方法推断只读。只进行了定义分析，没有调用这些写 API。写接口未声明完整参数/幂等契约，本轮不虚构参数、幂等键或可撤销保证；`reversible-write` 是待确认分类，不是实际补偿能力的验收。

- 登记页 `d143277d`（01 行政审批登记）：`DATA_STRUCTURE.methods.query` 引用 `02c88339`；`handleSave` 引用 `c318262e2fc1` 和 `032fae383093`。
- 办理页 `a0b6fae9`（03 行政审批办理）：`handleSubmitAction` 引用 `b59cc36ffe14`。
- 流程 `001592/v2`（省市商务厅行政审批流程V2）：包含 26 个人工节点，多处节点 `optCode=a0b6fae9`，可追溯到办理页。
- `001592/v2` 是覆盖样本，不强制所有办件绑定此流程；不把流程节点 ID 直接当作 BIZSTATE 业务值。状态值映射、真实办理推进和运行时行级权限仍属于后续业务运行验收。

## 4. 角色范围建议

开发库 `F_ROLE_INFO` 查询：本应用无独立角色记录；所属租户有 `Rh58wj0b`（投资业务员）和 `Txuy9xgj_Admin`（系统管理员）。未读取或修改任何用户角色关系。

建议第一轮只让具备应用访问权限且拥有 **投资业务员 `Rh58wj0b`** 的用户发现这两类定义及查询动作；管理员仍走现有设计管理权限。实例数据、自动保存、自动发起和自动审批均不在此授权内。测试 fixture 的 `ontology-pilot-reader` 是隔离测试角色，尚未部署为平台角色。

请业务确认：

1. 是否认可“审批办件＋申请资料，共享 DJ_ID、一对一候选关系；查询视图作为读模型”的划分？
2. 是否同意以投资业务员作为本轮定义只读试点角色，隐藏申请人名称，写动作维持人工操作且不开放 Agent execute？如需其他角色或字段范围，请明确更正。

以上确认只确定试点建模和定义可见范围，不代替历史业务数据质量验收，也不授权 Agent 执行业务写操作。

## 5. 可复现验证与发现的修复

- `OntologyBusinessPilotTest`：真实元数据脱敏 fixture → 真实表逆向适配 → 未确认候选阻断 → 模拟复核 → 分组保存 → 全部真实校验器/漂移检测 → warning 复核 → 发布 → 上下文角色过滤 → 删除来源 API/列 → 发布阻断与影响分析。发布与索引使用实际 DAO/事务，来源数据访问与登录角色在隔离环境模拟。
- `OntologyPilotSourceTest`：使用真实开发库 DAO/适配器，再核对上述 API 参数、SQL 写表事实、页面方法引用和流程节点引用；不执行业务写入。
- 两表来源快照、API 安全参数结构、页面方法引用及流程节点证据保存在 `locode-platform-core/src/test/resources/ontology/approval-business-pilot.json`；没有业务行、凭据或可执行 API 脚本。候选 provenance 仍为 inferred，业务确认仍为 pending。
- 本轮修复：API 参数兼容 `params:[{参数名:{type,...}}]` 的已发布格式；流程候选 states 与 transition 使用一致节点标识、优先实体 firstNodeId、数字流程号生成合法语义 ID；Schema 补齐既有生命周期 source/states/transition.label 契约。

最终执行结果见 [收尾验收记录](../m1-m2-closeout-results.md)。本轮验证的是定义服务闭环；尚未进行浏览器、真实登录 HTTP/MCP 会话及生产业务执行联调。

后续更新（2026-09-10 21:14）：按用户授权启动最新后端，codefan 真实测试登录、匿名拒绝、草稿/历史读取、草稿校验以及 MCP initialize/tools-list、validate/summary 已通过。此只读检查未执行浏览器或业务写入，也不代替本单的业务模型/角色确认；详见验收记录第三轮。
