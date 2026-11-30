# 工作流定义、状态与入口

所属领域：workflow。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

代码真源：[workflow服务](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/)、[DDE流程算子](../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/)、[插件](../../../locode-www/packages/editor-plugins/workflow/)。

flowCode跨版本稳定，flowVersion=0是草稿、正数是发布定义；运行实例固定引用发布版本。发布经FlowInfoDao.lockFlowDraft数据库行锁串行化，单机synchronized已移除。flowInstId/nodeInstId不能从客户端声明直接当授权主体，Service保持最终租户/状态守卫。

工作区文件节点 `fileId` 只用于定位文件、页签和编辑器缓存，与流程原生 `flowCode` 是独立身份。编辑器文档 `id`、`attrs.flowCode` 和保存目标必须指向同一原生流程；读取、编辑及发布前保存不得用文件节点 ID 替换文档 `id`。跨应用导入按领域映射转换流程自身身份及模块归属，图中已声明的身份镜像也必须同步转换，子流程引用按各自映射处理。

2026-10-24 定义诊断重构：必要配置、分组/分支/审批路由和结构不可达统一由 [schema 工作流校验](../../../locode-www/packages/schema/validation/workflow.ts) 产生。编辑器节点、大纲、属性与问题列表消费宿主同一份当前内容报告，不再各自检查；MCP/便携校验调用同一规则实现，结果不隐藏、不在调用层改级别。诊断只提醒，保存和发布均可继续；旧保存阻断及 Java `checkFlowDef` 重复预检已删除，实际发布仍核对草稿身份、修订及真实事务结果。

文件问题只在控制台集中显示。节点、连线、分组及流程属性页没有顶部问题汇总，字段提示来自同一报告并显示在对应输入框下；字段组件不作必填兜底检查。时限、继承节点、预警时间和超时接口由共享必要配置规则检查。审批阈值、审批人数/人员参数、催办次数以及“候选选项缺少当前引用”的旧本地诊断已删除，不另加替代规则；真实输入转换和独立上下文资源操作的错误仍按原行为处理。

发布摘要规范化生成的节点、边身份及引用。编辑器重新打开正式版本时，仅本边唯一的
`editorTransId` 和精确 `source:/target:` 生成 handle，可连同本端点唯一同 kind 的 port ID
按该边规范化；仅摘要内部用不同类型标记生成引用和作者原值，避免自定义值与生成标记碰撞。
自定义 handle/port、碰撞或不匹配的身份不豁免。端口位置、布局、条件、端点、
审批参数、角色、模块及其他图定义字段仍参与摘要。重新打开并保存不应仅因这些生成身份重绑而
要求发布新版本；真实变更仍须按当前草稿摘要审核，数据库行锁和摘要 CAS 保持生效。

A/C/D/R/E/S/F分别是开始/业务/自动/路由/同步/子流程/结束。路由支持分支/汇聚/并行/多实例/游离；V变量多实例已实现，旧“未使用”描述已清理。状态见 [架构](architecture.md)，审批参数/结果/意见见 [approval](approval.md)。管理状态修改遵循当前状态机，不是任意写入口。

PageBinding挂在业务节点optParam，URL传真实任务身份和业务主键；页面先调用业务API再提交流程。流程不承接业务表，业务侧三表对账见 [示例](../examples/README.md)。失败先核实真实业务与节点状态，不以重复提交代替恢复。

11类DDE流程入口字段/枚举真源 [Gateway fixtures](../../../locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams/)和Java Operation。taskList要求主体/租户，flowQuery/flowStats使用统一条件与白名单，viewFlow支持nodeList/flowGraph/lastUpdateNode及默认30m timeSpan。阅读模板见 [specification](../examples/workflow-specification.json)，不是运行真源。

待办任务的 `lastUpdateTime` 是当前节点更新时间，新节点尚未办理时可能为空。
`flowLastUpdateTime` 是流程实例最近更新时间，首次办理前使用流程创建时间；待办支持按该字段在数据库分页前排序。
行政审批办理列表的“更新时间”读取 `flowLastUpdateTime`，不再读取当前节点的更新时间。

`initiator.deptManager` 以流程单位、`preApprover.deptManager` 以上一节点单位为明确上下文，
先核同租户有效机构及目标人员的实际任职；明确单位无效时拒绝，不换用其他关系。
没有明确单位时，仅唯一有效 `F` 工作关系的单位可自动解析，`T` 从属关系不是通用“主部门”标记，
多个或缺失工作单位、缺失职级或无主管结果均返回受控错误。主管仍按原 `postRank` 职级表达式求集合，不新增排本人或角色别名；
同为 `A0` 的任职不会因此被识别成行政职务 `JL` 的经理，行政职务匹配与职级比较分别处理。
业务上的非本人审批和具体 `XZ` 职务/`GW` 岗位规则需由已确认流程与接口单独约束。

提交动态 `GW` 待办时，引擎使用流程租户及待办中保存的机构和岗位查询当前任职。未指定机构时沿用该租户的岗位范围。转派后若待办已有具名属主，且属主仍在岗，其有效受托人也可办理。静态锁定的待办按原属主和有效委托办理。权限检查发生在保存流程变量和完成节点之前。

运行时 BJ 工作组成员的身份为流程实例、角色、运行令牌和用户。同一用户可以在父、子、兄弟令牌各有一条绑定。
选人和公式均使用最近一级有此角色成员的令牌，例如 `T.10.1` 依次查找 `T.10.1`、`T.10`、`T`。
分配成员只替换该令牌的名单，节点脚本清除当前令牌。实例团队删除接口传 `runToken` 时只撤销指定范围，省略时撤销所有令牌中的相应角色或成员。已有控制库应先按数据库选用 [MySQL](../../../locode-background-apis/deploy/sql/20261109_work_team_token_mysql.sql)、[Vastbase](../../../locode-background-apis/deploy/sql/20261109_work_team_token_vastbase.sql) 或 [H2](../../../locode-background-apis/deploy/sql/20261109_work_team_token_h2.sql) 升级主键。

`D(C)` 自动 API 节点仅在原生 `DataOptResult` 无步骤错误且响应码为 `0` 或 `200` 时自动提交。
明确失败、空回执或调用异常阻止后续流转，不自动重试、补偿或推断业务库已回滚；应核对原执行记录。
内部直接调用先从真实 API 记录初始化执行上下文，不能以调用参数代替 API 的租户和归属。

## 流程模块上下文与组织分配发现

2026-10-25：ShenBi 的四个 `mcp__locode_flow__*` 工具读取和维护原生模块定义、租户字典与任职记录。`.flow.json` 中的名称、展示字段或办件参数不替代原生模块写入。

| 工具                             | 读写对象与边界                                                                                                                                                        |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read_module_context`            | 当前应用 `moduleId` 的变量、阶段、BJ 办件角色、模块机构，含公共模块定义；每行保留来源 `moduleId`，返回完整上下文 `fingerprint`。                                      |
| `update_module_context`          | `kind=variable/stage/role/organize`，只增改 `entries` 指定的本模块条目；保留未指定条目与字段，不通过业务模块覆盖公共模块。                                            |
| `read_assignment_context`        | 原生角色类型、机构表达式、当前租户 RT 行政职务和 ST 岗位真实编码、机构及选定机构的任职候选。XZ 对应任职 `userRank`，GW 对应 `userStation`，不以系统角色代替行政职务。 |
| `update_organization_dictionary` | `kind=rank/station`，仅增改当前应用租户 `<topUnit>-RT/-ST` 固定 F 目录中的 U 用户条目；不改目录元信息、不删除、不改 F/S/G 保护条目、不接受任意目录或其他租户。        |

写入流程为读取指纹 → 使用同一 `expectedFingerprint` 与选定条目获得真实 `diff` 预览 → 审阅后 `confirmWrite:true` → 独立读取原生结果。新变量需给 `varDesc/varType`；新阶段需 `stageName`；新办件角色、模块机构需 `roleName`；新字典条目需 `dataValue`。更新可只给主键与需变更字段，空值清除仅对可空字段有效。一次最多 100 条，不提供全量替换或删除入口。

确认写入沿用项目 generation 和 ProjectWriteGate 同事务 app 行锁；范围复核在锁内执行，模块指纹同时覆盖本模块与公共模块。RT/ST 是跨应用共享的租户目录，另使用目录行锁和条目 `FOR UPDATE` 当前读比较指纹，避免 MySQL REPEATABLE READ 的旧快照越过 CAS。目录保存保持原生 ResourceAdmin 权限；模块定义保持原生应用开发权限。内容未变化不增加项目修订。

机构缺失时返回 `requiresUnitSelection=true` 和空候选，不选首个机构。字典条目存在仅代表可用编码，不代表有人任职；选定机构后按原生任职记录给出全部匹配人员及 `relType`。该证据不代替运行时角色公式、关系过滤、授权委托或业务中禁止本人审批的规则，多人候选由已确认的流程规则处理。

计划模式允许两个上下文读取工具，两个更新工具均不可用。独立回读失败、内容不符、提交后 5xx/协议异常或写入回执丢失均不能声明核验完成，也不自动重放；内置助手与外部 MCP 共享结构化错误，保留已收到的原生回执及 `readback:false`，先重新读取原生上下文再处理。读取、预览和确认均限定真实模块的应用归属，不能靠模型传入 `topUnit`、目录代码或人员列表扩大范围。

代码入口：[FlowModuleController](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowModuleController.java)、[FlowModuleContextManagerImpl](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowModuleContextManagerImpl.java)、[MCP service](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/flowModuleContextService.ts)。验证入口见 [testing](testing.md)。
