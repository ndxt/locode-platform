# 原能力与效率计划技术交付审计（2026-10-09）

本次只梳理技术交付与剩余价值，没有执行验收。已完成开发不重新列为开发待办；历史测试、历史真实运行、当前源码和当前部署四层分别判断。原始复盘完整分段读取了1–627行；下列判断以其第10.8节最新范围为准，第7节保留为原工作ID目录。

本次静态基线：HEAD **69750a6bd04276a2e348155bea985e493e37a095**。没有运行测试、模型、HTTP、SQL、浏览器或服务操作；没有读取秘密配置、两个受保护task-histories或批量旧Trace。源码“存在”不证明10/09服务已加载，也不证明业务验收通过。

## 1. 最新四项应怎样记账

| 原复盘第10.8项 | 已交付且不应重做的部分 | 仍需保留的边界 |
| --- | --- | --- |
| 1 重复预览空转及小批结束 | 发布预览守卫；TodoWrite.checkpoint；Max54/Pi17定向回归；隔离传输下真实glm-5.3四请求、单次确认写入和batch_checkpoint。后来真实浏览器attempt-27及后续小批也有检查点证据 | 检查点不等于全局完成；不能由这些证据关闭所有成功空转、跨参数循环、所有暂停/恢复路径 |
| 2 最大结果定向减量 | 已有来源测量、文件树分页、diff有界预览、Read重复正文出站投影；候选已经收束 | 工具返回字节下降不等于通过验收的总token/成本下降。只对新增真实排名支持的高占用继续处理 |
| 3 最小能力与恢复 | 六类恢复隔离组合Max/Pi各14项共28/28；H2业务约束3/3与MCP跨层12/12；DB原生适配器及跨域证据机制 | 固定五域真实闭环、语义采用及完整运行证据未闭合；H2夹具不能填入公司MySQL或本地样本通过 |
| 4 小规模同条件评测 | glm-5.3六请求、三个只读答案场景的原始/投影对照已完成；原始2/3、投影3/3；缓存与输出单列 | 支持收束重复读取候选，不是五域生成总成本、长期任务或统计显著收益。无需再跑同一六请求或扩全模型/全引擎矩阵 |

来源：[原复盘L533–595](../2026-09-28-agent-capability-efficiency-review.md)、[检查点交付L3–23](../2026-09-30-agent-batch-boundary.md)、[恢复矩阵L3–9](../2026-09-30-agent-recovery-matrix.md)、[数据库语义L5–13](../2026-09-30-agent-database-semantic-acceptance.md)、[六请求对照L3–16](../2026-10-01-agent-glm-paired-evaluation.md)。

## 2. 原工作ID → 实施、测试与未闭合层

第7节实际列出**12个原ID**，不是12个全部未实现任务。表中测试数字是交付时记录，本轮未重跑；“未关闭”表示父项所需证据不足，不能倒推其下所有代码尚未开发。

| 原ID | 已实现/实施更新 | 已测与历史现场层 | 尚未闭合及投入判断 |
| --- | --- | --- | --- |
| P0-0 上下文实际加载基线 | CONTEXT-2/4/5/14：真实出站投影的六类估算、五类来源、逐工具参数身份/规模和前12结果；面板明确未测量。ToolSearch与目录分页也已完成 | 来源专项84项、Pi115、面板74等交付回归；历史只读探针及CONTEXT-14真实请求归因已观察 | 完整失败/压缩usage覆盖和“每个验收通过闭环”成本仍未知。复用现有测量，禁止再建总量计数器或重封旧成本 |
| P0-1 固定基线与修复状态 | OBS/GOOD归档、工具规模分母修正、Web UI及历史工具状态、固定API前向样本、恢复及成本夹具已有 | vendor/Web/Pi各批本地回归及固定API候选第四轮30/30；此前失败保留 | 不等于全部40个历史观测均有因果复现，也不等于独立新业务范围通过。只补与当前阻碍有关的最小反例 |
| P0-2 参数/反馈/契约一致性 | API-INPUT-1/2、API-RESULT-1、API-AUDIT-2、小枚举反馈、loopObject清理、DB严格回读/NULL、原生表达式拒绝、unknown/rejected分层已交付 | 原复盘记录MCP313+1跳过、Java/schema/MCP专项及真实负例/发布恢复；不能将不同批次数字相加为当前套件 | 剩余是当前真实作者工具入口、传输与领域合同的相关反例，不重新开发整套schema、结果或回读框架 |
| P0-2A API元数据单真源 | API-META-1/2替换旧Swagger工具/快照；canonical extProps、说明和fake；后来元数据保存改工作区CAS/stage而非旧PUT | 初批后端46/46、消费端19/19；后来真实七API文档/MCP、两API说明修复有分层记录 | 单真源开发已完成。正式文档、动态OpenAPI展示/导出、权限和已发布业务语义分别验，目录可读不自动证明发布 |
| P0-3 任务身份与证据门禁 | LONGTASK-1/2/4/6；CROSS-EVIDENCE-1–4；DB原生URI；需求来源、依赖闭包、身份指纹、equalsFrom、分页inspect及局部失效 | 需求14/14、跨引用16/16、依赖13/13等；两引擎确定性回归 | 权威清单的自然语言覆盖和字段业务含义须独立核对。缺checks/未知身份不能删分母；无需重建第二账本 |
| P0-4 压缩/停止/恢复/反循环 | 重复失败三次退避、完整同参只读五次退避、checkpoint、HTTP429截止、unknown commit先读原身份、单一会话所有者/生命周期已有实现与测试文件 | LONGTASK-5真实第六次未执行；28项恢复组合；真实batch_checkpoint；旧维护停止仍单列 | 成功但非read-only的Skill no-op、动态/超大结果、跨参数语义空转及根运行进展门仍需具体反例证明覆盖。不是“反循环尚未实现” |
| P0-5 Skill/资源正文与来源去重 | Max inline/preload、MCP当前请求投影、Pi Skill/slash/preload与资源投影都已完成；真实重读和contextPatch/fork边界保留 | CONTEXT-3A162项、Pi99等历史测试；固定Read投影48.327%字节下降；六请求小对照已完成 | 真实全任务净收益未证明；不能按“曾读过”缓存或将所有Skill声明只读。去重不等于阻止no-op循环 |
| P0-6 高使用技能入口/职责整理 | SKILLS-1–5、CONTRACT-1/2、IDENTITY-1/2、MAPPING-1；10入口首轮整理；四域生成参考内容比较；过时URI/别名/安装迁移清理 | 四域342文件重现、包/资源/内容检查及后续必要规则专项 | 不做第二次全库重构。只修当前入口不一致、必要规则缺口和可定位生成反例；内容可重现不证明全部后台语义一致 |
| P1-1 跨域映射与纵向闭环 | 稳定身份、依赖版本、权威需求分母、equalsFrom、本体草稿读取、需求—成果证据指导均已交付 | CROSS-EVIDENCE专项与历史物理回读；本体骨架/模块身份现场证据 | 真实本体元素→字段/节点的采用及业务闭环未完成；可执行机制存在不等于样本有完整映射。不要建自然语言规则编译器 |
| P1-2 五域技能/结构编辑/运行配方 | 五域模板/规则/配方、typed/JSON写入和原生DB/发布工具已有；固定API前向样本与原生20例历史19/20部分证明 | DB-VERIFY-1–7及H2语义夹具；页面草稿、流程及部分运行历史分层保留 | 页面主路径/错误态、合法流程上下文、terminal-update及整体五域仍有实际缺口。由真正作者修业务；Codex只修可复现通用合同/代码 |
| P2-1 缓存/模型路由/并行 | 已有按需工具/来源/缓存字段计量；小对照为决策依据。没有证据支持把额外路由/并行架构标为必要新开发 | 有限glm-5.3对照已完成；无同质量的全任务路由/并行收益结论 | 按10.8明确暂缓，不计当前收束欠项。不得用更多模型/Agent数量代表能力提升 |
| P2-2 独立worker/长稳 | 现有生命周期、同ID会话所有者、取消/flush/重建测试已存在；六类隔离恢复已测 | 基础可靠性不是空白。完整独立worker、长期内存/日志压力无充分交付证据 | 完整迁移暂缓；只有新的UI存活瓶颈或关浏览器继续执行产品要求才重评。既有OOM缓解不证明所有分配根因已解决 |

批次索引与状态依据：[原复盘L212–223](../2026-09-28-agent-capability-efficiency-review.md)、[实施表L294–350](../2026-09-28-agent-capability-efficiency-review.md)、[历史未完成项L370–397](../2026-09-28-agent-capability-efficiency-review.md)、[最新范围L533–627](../2026-09-28-agent-capability-efficiency-review.md)。这里采用后续状态覆盖早期“待实现”文字，保留旧测试/失败事实。

## 3. 10/09当前HEAD的代表核对

本表只是静态核对，不是最新测试通过或运行加载证明。

| 能力 | 当前精确源码/测试位置 | 本次可以确认的层 |
| --- | --- | --- |
| canonical API与当前保存通道 | ApiDocAssembler.java L52–61、158–170；artifactService.ts L2298–2416 | 文档从extProps派生，普通Gateway包含应用ID；保存有原stage/baseRevision和工作区提交。旧Swagger副本/旧PUT不列重新开发 |
| 持久分母与检查点 | batchProgress.ts L36、103–114、332–442；QueryEngine.ts L922–928、1785–1790 | equalsFrom/requirementSource/checkpoint与后续未执行边界存在 |
| 当前循环/进展保护 | toolLoopGuard.ts L6–11、49–148、257；QueryEngine.ts L1752–1775；createSkillTool.ts L82–114 | 同参失败/完整只读已有保护；进展提醒/停止是执行策略配置，不能假定覆盖任意根运行；Skill已在上下文仍会应用contextPatch |
| 出站来源和有界归因 | contextMeasurement.ts L13–18、65–71、182–235 | sourceBreakdown与toolResultBreakdown存在；完整合计和前12/omitted分开，不能把估算当usage |
| DB分层且不伪完成 | databaseComparison.ts L235–288；databaseVerification.ts L227–285 | tableProperties比较、completionEvidence:false及CHECK/trigger/驱动未验证限制存在 |
| 内容级Skill漂移检查 | scripts/check-locode-skill-contract-drift.mjs L8–12、31–73 | 四域生成器+逐路径/内容比较，新增流程拓扑检查入口；没有退回数量检查 |
| 生命周期与所有者 | vendor/claude-lib/test/runtime-lifecycle.test.ts；runtime-session-ownership.test.ts L103–325、379起；recovery-matrix.test.ts L1–5 | 当前测试文件覆盖同ID排队、取消/flush、dispose和Max恢复；本次未执行，不宣称HEAD通过 |
| 作者页面入口与元数据 | runtimeTools.ts L619–678、768–788、974–988；packages/schema/types/page.ts L80–101 | embedded paths与外部stdio明确区分；page hydration读取root content.moduleId、flow读取attrs.moduleId；当前PageSchema类型未声明moduleId |
| 页面必要规则已有部分 | skills/locode-page/references/validation-rules.md L94；references/page-schema.md L50–56 | 已有SET后无参数query会读旧state的特定反例及入口单向状态指导；不能说“所有状态合同尚未写” |

上表路径以locode-www为前缀，Java例外为locode-platform-core/src/main/java/net/locode/platform/dde/utils/ApiDocAssembler.java。可点击代表源码：
[账本](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/batchProgress.ts)、
[循环守卫](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/toolLoopGuard.ts)、
[出处测量](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/contextMeasurement.ts)、
[原生工具](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/runtimeTools.ts)、
[DB分层](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/databaseComparison.ts)、
[契约生成检查](../../../../locode-www/scripts/check-locode-skill-contract-drift.mjs)。

## 4. 需要先分清的集成缺口

P13 serializer已在隔离分支codex/shenbi-tool-history以e0729a967d6d6025486637e77164706315fdbd22交付，记录71项定向测试通过，明确原checkout与原浏览器未变、原运行未加载该worktree构建、作者根因未证明。**10/09只读git祖先核对返回非祖先（exit1）**；当前anthropicModel.ts L390–416仍投影tool_use后才判断完整配对回执。不能把隔离分支测试写成当前主线交付或部署通过，也不应再从零写同一修复。

后续页面module指导提交9095d1cbb也不是当前HEAD祖先（exit1）；与当前PageSchema未声明moduleId、runtime已读取root.moduleId相符。这说明需先核对已交付改动是否要定向集成及当前入口差异，不等于已证新的持久化根因。尤其当前校验资料已有旧state查询反例，避免把所有资料重复重写。

来源：[P13公共交付记录L12–13、28、51、129–151](../check-1003/runs/local-20261003-143730-6fb2/p13-serializer-source-delivery-review.json)、[当前provider投影](../../../../locode-www/vendor/claude-lib/packages/core/src/adapters/anthropicModel.ts)、[当前PageSchema](../../../../locode-www/packages/schema/types/page.ts)。本次没有读取旧Trace、运行产物或秘密环境，也没有声称这些改动已解锁作者。

## 5. 当前最多保留三项技术候选

这些是下一计划的准入建议，本轮没有实施或派发。

1. **核对并定向集成已有已测公共修复/指导。** 先处理上述serializer、页面元数据与实际embedded入口的集成差异；对当前HEAD作最窄差异审查，复用已完成回归而非重做框架。之后才能另行取得实际加载证据。保护完整配对，缺回执只能标unknown，不能伪造成功/失败或改raw history。集成/加载改善不等于作者根因已确认。失败作者重派仍须相关技术/合同改善及其真实加载证据；若获准抽验，只按原SID/模型/权限做有界单目标，不原样重发失败批次或换会话绕过身份。
2. **针对真正成功空转与无进展边界补最小因果复现。** 复用现有ToolLoopGuard、executionPolicy和Trace身份，仅核已经观察到的Skill alreadyInContext、强制工具恢复或跨参数循环。Skill有fork/权限/contextPatch副作用，不能全部标只读；普通五次读取退避已经有真抽验，不原样重测。只有有进展/合理等待反例也通过且有明确源缺陷才修；否则保存unknown并停止，不给旧失败批次再一次同样机会。
3. **收束一个真实五域闭环所需的公共合同与分层证据。** 复用DB/依赖/分母机制，优先当前页面注册组件、参数/状态快照、模块归属、正式发布及合法业务上下文的真实断点。只补通用明确缺口；业务定义由真正作者生成，不能手补JSON/SQL、扩权、重放unknown发布或已决流程凑通过。未确认共性时归作者/业务验收缺口，不修通用renderer或新增HTML fallback。

本体推理、全驱动、额外缓存、更多模型/Agent、完整worker、全设备视觉和第二次全库Skills重构继续延期，不作为当前阻碍。成本后续只围绕新增真实Trace与通过质量门槛的小闭环增量采集；六请求已完成对照及旧Trace57–64不重新封装或推算缺usage。

## 6. 证据层次与引用清单

- API单一真源：[交付L13–30、36–47](../2026-09-28-api-contract-unification.md)；后续CAS/拒绝与unknown分层：[工作区合同L11–19](../2026-10-01-agent-metadata-workspace-contract.md)。初批旧PUT说明只作历史，不能当现用入口。
- Skills内容与职责：[内容检查L5–25、29–35、51–53](../2026-09-28-skill-contract-content-check.md)。参考可重现≠全部后端语义通过。
- 跨域版本：[依赖L5–18](../2026-09-28-cross-domain-version-dependencies.md)；[需求分母L5–21](../2026-09-28-requirement-denominator.md)；[真实身份/字段引用L5–18](../2026-09-28-cross-domain-reference-evidence.md)。这些是确定性机制，不证明自然语言范围无遗漏。
- DB：[分层L5–17](../2026-09-28-database-layer-comparison.md)；[隔离业务语义L5–13](../2026-09-30-agent-database-semantic-acceptance.md)。模型转述与完整独立语义审计分开，fixture不迁入现场分母。
- 生命周期与循环：[同参只读保护L8–30、38–55](../2026-09-28-unchanged-read-backoff.md)；[六类恢复L3–9](../2026-09-30-agent-recovery-matrix.md)；[检查点L3–23](../2026-09-30-agent-batch-boundary.md)。已有功能保留，不以局部通过关闭所有场景。
- 效率：[六请求配置、usage、失败和限制L3–16](../2026-10-01-agent-glm-paired-evaluation.md)。不重跑这个已收束候选，不把缓存/静态字节/完成轮usage混加为总节省。

本文件是技术交付审计，不裁定固定样本整体验收，不重新登记成本或通过数；10/09主计划由ROOT合并其他审计后形成。
