# 生成价值优先：油料出库单据最小切片

> **2026-09-13 适用范围调整**：本文作为已确认业务规则、生成输入和历史证据保留。执行顺序以 [当前计划第4节](./ontology-development-plan.md#milestone-progress) 为准，不再由下文历史 GEN/M 编号扩展研发范围；本期在 workspace 模型文件中维护和确认，由既有工具生成并由既有引擎运行，不建设独立本体运行时。

> 2026-09-11 用户确认：出库申请单＋明细＋单据审核＋查询。审批通过仅代表单据审核通过，不扣库存；FIFO、二次校验、库存扣减后续实施。
> 首要目标见[增强方案 §1](./ontology-enhancement-proposal.md)。本文件保留生成验收依据，不将生成草稿或通过结构测试写成完整业务验收。

## 1. 原始需求依据与边界

来源：[油料仓库需求 DOCX](./test-case-doc/oil-warehouse-mag.docx)，[段落证据与 hash](./acceptance/oil-outbound-source.json)。P 编号为 word/document.xml 的 body 直属段落序号，计入空段落，不是页码。

| 需求编号 | 来源/决策 | 本轮必须体现 | 明确不等同于 |
| --- | --- | --- | --- |
| OIL-01 | P020 | 申请单表达取货人、领用部门；明细表达产品名称、规格、数量 | 不能沿用报销“金额合计”作为油料数量 |
| OIL-02 | P013＋用户切片确认 | 单据审核、查询；区分单据状态与实际出库状态 | 审核通过不是出库完成 |
| OIL-03 | P036 | 查询保留单号、时间、人员维度；明确时间字段含义 | 导出/打印尚未纳入首轮 |
| OIL-04 | P037 | 业务角色与既有平台权限共同约束；操作界面不替代后端权限检查 | 既有 A/B 测试角色不自动等于真实仓库角色 |
| OIL-05 | P021/P024/P025＋用户切片确认 | 模型/页面说明后续阶段；禁止审核动作绑定库存扣减 | FIFO、二次校验、实际库存变化尚未交付 |
| OIL-06 | P045 | 复用平台表单、表格、选项、按钮及已有流程任务能力，生成后可视化修改 | 不另建专用渲染器、业务工作流引擎 |

源文档 P010/P011/P022 已标设备能力待定，P047 提示部分内容可能由 AI 生成。保留来源并逐项确认，不因来自需求文档就把所有假设设为 verified。P042～044 的时延、误差率和可用性属于整套系统指标，本切片无实测证据，不承诺已满足。

## 2. 模型草案与待确认问题

候选对象：OutboundRequest（单号、取货人、领用部门、申请时间、审核状态）与 OutboundLine（产品、规格、数量）；以单据—明细关系表达可多行申请。对象主键、行主键、申请人身份与取货人字段分开，避免误认为取货人必定是登录用户。

已交付[canonical Schema 候选文件](./acceptance/oil-outbound-candidate.ontology.json)：实际语义 ID 为 outboundRequest/outboundLine，离线结构校验通过，未写入开发库。provenance 保持 inferred；实现未知的动作只作为 x-action-intents 中的待绑定意图，不伪造 canonical action 的 optApiId。x-source-evidence 使用文件 SHA-256，不能当成平台 requirementRef 的章节 MD5。该文件不是可直接发布/执行的业务模型。

以下为首次候选阶段的问题记录；当前隔离验收答复已在第 7 节更新，真实业务签认仍独立保留：

| 问题 | 暂定处理 | 影响与下一步 |
| --- | --- | --- |
| Q-01 数量单位、是否允许小数 | 保留数量与单位设计疑问，不沿用旧 fixture 的整数数量限制 | 影响表字段、输入组件及 DDE 校验；生成可执行保存 API 前确认 |
| Q-02 取货人与申请人是否相同，部门来源 | 分开建模，不用登录用户名覆盖需求中的取货人 | 影响权限和表单默认值；需明确身份/组织选择来源 |
| Q-03 审核由谁办理，是否允许申请人审核自己 | 用现有 A/B 账号验证隔离技术；真实任务指派仍待确认 | 不把测试角色映射当成业务签认 |
| Q-04 审核退回、驳回、修改、作废规则 | 原文存在修改/作废，但细则未知；保留后续需求，不生成可直接执行的作废行为 | 首轮状态草稿可参考待审/通过/驳回，具体转换须评审 |
| Q-05 产品/规格来自已有主数据还是手填 | 优先发现已有元数据/API；找不到时显式说明未绑定 | 不虚构字典 ID、API ID 或复制已有产品表 |
| Q-06 单号规则和查询时间口径 | 单号生成能力先盘点平台，查询时间暂指申请时间并标记假设 | 影响查询参数和显示文案；后续需确认 |

已确认的是切片范围和“不扣库存”边界，不是上述全部问题。未确认项先进入需求/模型/生成计划，允许保存草稿；涉及其业务执行的工件不得伪装为已验证。

## 3. 平台能力复用清单

以下为已定位的代码事实源，不代表已有可直接绑定的业务 API。实现前读取当前版本的真实契约，不抄写另一套参数列表。

| 工件 | 复用事实源 | 生成策略 |
| --- | --- | --- |
| 页面 | `locode-www/packages/schema/contracts/page/data-entry/form.ts`、form-item.ts、input.ts、select.ts，`data-display/table.ts`、`general/button.ts` | 一份申请/审核表单加可配置列表；共享对象字段和状态选项，不为各角色复制一整套页面 |
| 页面校验 | `locode-www/packages/schema/contracts/page/static-validation.ts` | 使用现有 PageSchema/组件校验；能在现有编辑器打开和修改 |
| DDE API | `locode-www/packages/schema/contracts/gateway/nodes/check.ts` 等节点契约，`gateway/static-validation.ts` | 用既有校验、查询、保存及流程调用节点；先发现可复用 API，不以节点名存在推断业务实现已登记 |
| 工作流 | 既有 FlowInfo、流程编辑器及 `locode-www/vendor/claude-lib/packages/locode-mcp/src/flowDraft.ts` | 复用节点/转换/任务指派和校验；单据审核只推进审核状态，不生成第二套执行引擎 |
| 生成草稿 | `locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts` 的 validate/stage 通道 | 页面/API/流程先校验暂存，保留 baseVersion 和人工覆盖，逐步接通真实工件 |
| 数据设计 | 平台 MetaTable/MetaColumn 与已有表设计通道 | 从业务模型导出所需字段建议，不把 every object 自动变成新表；合成数据符合已确认单位/精度和关系 |

每个生成工件说明需求依据、模型元素/版本、复用能力、目标 ID、修改类型和自定义代码理由。零新增脚本是优先策略，不是为了数量指标牺牲正确性；必要脚本要解释为何既有组件不能满足。

## 4. 开发顺序调整

| 顺序 | 本轮交付 | 对应原任务 | 退出证据 |
| --- | --- | --- | --- |
| GEN-A | 原始需求证据、切片范围、模型草案/疑问、生成错误清单 | RV-001/003，DEV-01 | OIL-01～06 有来源，范围确认与假设分开 |
| GEN-B | 修复 Agent 上下文缺失的字段语义、枚举等；明确未提供的契约部分 | M3、RV-004，DEV-03 | 不猜必填、派生字段和状态标签；权限裁剪回归通过 |
| GEN-C | 建模/工件复用盘点→最小生成计划；按需求追溯表、页面、DDE、流程草稿 | M4-001～004，DEV-05 | 生成工件能被既有校验器和编辑器读取，OIL-05 无违规副作用 |
| GEN-D | Studio 必要编辑/诊断/diff、人工修改保留及再生成 | M6，DEV-04/08 | 改模型或需求能定位受影响工件，不覆盖无关手工修改 |
| GEN-E | 有/无本体对照、需求变化回归，再接隔离执行主路径 | RV-004/005，M4-006、DEV-09 | 生成质量报告＋原 ACC 用例状态，不能用协议成功替代 |

DEV-02 的候选/证据分离和发布预检按 GEN-C/D 的实际依赖补齐；暂停扩展独立复杂审批状态体系。DEV-06/07 的通用查询网关、确认/补偿等按生成场景需要后移，优先复用现有 DDE/工作流执行能力。已经实现的鉴权、版本、幂等要求不降低；原清单仍作为范围账本，不因后移而标完成。

## 5. 生成质量验收与反例

每组保存相同原始需求、平台契约/可用工具、账号、模型供应商与版本、生成参数、数据及预算。有本体组额外记录建模和修正成本；无本体组仍可用正常平台工具，不人为剥夺能力。先固定判定规则，再收集输出；当前没有对照运行结果。

| 用例 | 观察/操作 | 通过条件 |
| --- | --- | --- |
| GF-01 需求覆盖 | 对照 OIL-01～06 检查四类工件 | 取货人/部门/规格/数量未丢失；每条确认需求可定位，假设不冒充需求 |
| GF-02 状态副作用 | 检查审核动作、DDE 图和流程节点 | 没有审核即扣库存；页面不把审核通过显示为已出库；不能只检查文案 |
| GF-03 跨工件一致 | 比对字段类型、必填、约束、状态枚举、API 参数和流程映射 | 同一模型语义一致；未确定的单位/任务指派有阻断说明 |
| GF-04 低代码复用 | 记录组件/节点引用、自定义脚本与重复工件 | 用既有契约并通过现有校验；额外代码有必要性说明，编辑器可打开 |
| GF-05 人工修正 | 改一处表单布局及一个业务字段后再生成 | 布局不改变业务模型，手工覆盖保留；业务字段变更影响可追溯 |
| GF-06 需求变更 | 将数量单位/精度从未知变为已确认，再更新模型 | 只更新受影响的数据字段、表单和 API 校验，列出修改依据并复跑 |

评价记录需求遗漏、错误规则、跨工件不一致、现有校验器失败、人工修正项/工时、重复工件、自定义代码、token/延迟及建模维护工时。安全/错误副作用为硬失败，不用综合平均分掩盖；不预设收益百分比。至少保留失败样本和人工复核意见，单次生成不能推导长期质量。

原[联合验收](./ontology-m1-m6-joint-acceptance.md) E2E/ACC/EXT 继续保留作为运行及外部业务证据；GF 是优先验证生成目标的主线，不替代 Oracle 基数或真实业务签认。旧金额 35.50 fixture 仍是独立技术回归，不能把它重新命名为油料数量对账结果。

## 6. 本轮实作记录

- GEN-A：完整阅读 DOCX，提取九段证据及源文件 hash；用户已确认最小切片，Q-01～06 的隔离验收约定已于本轮确认，真实仓库业务签认仍单独保留。
- GEN-B：发现并修复 full 上下文丢失 required/title/derived/constraints 与枚举定义的问题；仅补充当前可见对象引用的非 inferred valueTypes，隐藏/无关枚举不返回。显式列出尚未提供的计算/动作/生命周期契约部分，防止把只读发现结果当成完整生成规格。
- 后续 GEN-C/D 尚未交付四类可运行工件；该早期阶段未创建业务表或发布工件，后续真实执行进度见 §7/§8。生成收益须由 GF 对照进一步验证。
- 验证：源文件及九段正文 hash、文档链接及所列组件/节点契约路径核对通过；候选 ontology JSON 离线 Schema 校验通过。后端首轮 23 项回归通过；补充超长枚举预算用例后，上下文测试 9/9 通过。新上下文代码未部署，GF 对照仍待执行。


## 7. 隔离验收约定及生成实作（2026-09-11 续）

本节更新第 3 节问题表的当前状态，适用范围仅为 TestOnt01 隔离验收：

- 用户确认数量允许 2 位小数、单位升；规格手填；固定 UserB 审核且禁止自审。
- 用户确认取货人与申请人分开，取货人/部门手填；单号用平台唯一 ID，按申请时间查询；草稿→待审核→通过/驳回，驳回结束，暂不开放修改/作废。
- 产品名称手填、数量大于零、至少一条明细是为跑通切片采用的实现约定，不能写成原需求明确规定。数据库总位数 18、字符串长度 128 是存储实现选择，不是用户确认的业务上限。
- 候选模型保留 inferred；上述确认不等同于全部模型工件已经发布或业务验收完成。

生成代码使用 MCP 包的 `generateOntologyPageDrafts`、`reconcileOntologyPageDraft` 和 `generateOntologyTableDrafts`。页面与数据草稿从同一属性 required/scale/unit 派生；canonical property 新增可选 scale/unit，scale 只适用于数值，整数只能为 0，省略不默认补精度。后端授权上下文保留这两个字段。数值格式不是数据值校验的替代；DDE 仍需拒绝非法数值和超精度输入。

交付与证据：

- 2 个页面评审草稿、13 个语义字段追踪，平台页面静态校验及工件校验通过。页面控件禁用，不冒充已完成的主从录入和查询页面。
- 三方合并（上次生成/人工编辑/新生成）保留布局、节点顺序、样式和独立编辑；同字段冲突或删除已人工修改的字段时保留人工版本并报告冲突。页面校验失败也不能自动接受。
- 真实 codefan 登录只读发现 TestOnt01 无页面/API/流程，已存在 8 张元数据表，其中包含 product；本切片不重复创建产品主数据。
- 已在绑定资源 Pczof9e0:H2 创建两张**隔离元数据设计并发布物理表**：ont_test_outbound_request → jtZcFDT1SZuZgXm5IBgb0Q；ont_test_outbound_line → 72JtPaD5Tj6aTTG7kKdTFw。已审阅生成 SQL 并发布两张物理表，元数据回读成功；随后仅写入 AI_TEST 隔离样本，见 §8。
- 生成结果和报告保存在 `locode-platform-core/target/ontology-generation/oil-outbound/`；源文件与重跑脚本入版本管理，target 报告不入 Git。

目标复盘：已验证“模型变化→受影响的页面/字段变化”和“不覆盖人工布局”，开始补足生成价值主线。GF-03/05/06 目前只是局部自动化证据，尚不代表四类工件一致、编辑器实测或全业务验收。GEN-C/D 继续完成主从页面、查询/保存/审核 DDE、工作流绑定及实际运行；GEN-E 有无本体对照仍待开展。


本轮后续验证：

- SQL 预览得到 quantity number(18,2)，与模型 scale=2 一致；已真实发布上述两张空的隔离测试表，发布结果无诊断。数据设计脚本同时检查已发布元数据和未发布草稿，避免重复创建。
- 生成 `ontOilQueryV1.api.json`（开始→元数据查询→返回）和 `ontOilReviewV1.flow.json`（开始→单据审核→结束）骨架，复用平台契约和既有前后端转换器，工件结构及 Gateway 静态校验通过。查询权限/数据范围、申请时间过滤、review.optCode 办理页以及保存/提交/办理 API 仍待绑定，未注册或开放执行。
- 流程角色类型 BJ 为真实 HTTP 返回的办件角色，拟由受信任的创建流程 DDE 设置 oilReviewer=UserB；仅配置角色骨架不构成禁止自审的后端验证。
- MCP 定向回归 31/31，后端 schema/context/security/publication/closeout 回归 26/26，MCP TypeScript 检查通过。页面和流程脚本已重跑通过。离线校验脚本已支持 canonical Schema 新增的 allOf 与 if/then 条件，并覆盖非法整数小数位数、非数值 scale、越界 scale 等反例。
- 后续顺序：先保存/提交/办理 DDE 的输入校验、事务与任务归属检查，再接主从页面和办理页，最后跑 A 申请/B 审核、越权/自审/重复提交/驳回/数量非法输入的真实闭环。不要把当前草稿骨架等同于业务执行完成。


## 8. 保存链路的真实执行证据（2026-09-11）

- 已创建并回读主从关联 requestLines，relationId=5656aMe_Qzu_PBIxOEXJcA，request_id→request_id；候选模型 source 已记录实际表/列/关联标识，仍不自动变为业务 verified。
- 已生成并登记 ontOilSaveV1：Check→显式错误分支→Map 白名单字段→元数据 new + relations=[requestLines]。POST JSON 从 __request_body 读取，先赋给局部 input 才能传给左值 Check；申请人用根上下文 __.__session_user.userCode，客户端传入的状态/身份/主键被忽略，单位固定升。
- 真实 HTTP 首轮发现 error 出口直接返回诊断数组仍被包装成 code=0，已经改为明确的 {code:701,message:...}。常量对象直接存值，不能伪造 __type__=constant 包装。超精度请求现返回 701。
- UserD 以现有 manager 身份创建并调试草稿。codefan 虽为租户管理员，在此应用的项目身份为 projectMember，DDE 草稿创建返回 403；没有修改其角色或放宽权限。
- 保存 API 经调试成功和主从回读后已发布到隔离应用，仅新增申请人角色 Rt1nu6k7tu 的显式 API 权限。UserA 真实登录调用正式 /dde/run/ontOilSaveV1 成功，主表 1 行、明细 1 行、数量 2.50 升、状态 draft、申请人为 UserA。此授权仅是平台普通接口权限，不等于已完成本体 Agent Action 执行网关。
- UserB、UserU 调用该保存 API 得到 403，匿名得到 HTTP 401；没有把申请人/审批人混成开发者。
- 构造超过 varchar(128) 的明细规格触发 SQL 错误 code=800，调用前后该唯一测试标记的主从行数都是 [0,0]，验证本次失败未残留半张单据。此前用超大数量触发的是校验分支，不能算事务回滚证据；最终记录使用真实存储错误。
- 当前仅持久化两组成功样本：UserD 调试样本 12.34 升及 UserA 正式样本 2.50 升；均为 AI_TEST 数据，未运行库存动作。报告见 target/ontology-generation/oil-outbound/save-http-*.json。

本段目标复盘：真实算子及 HTTP 验证发现了静态结构校验覆盖不到的请求体位置、保留变量左值、错误响应包装问题。后续生成上下文必须同时提供业务语义、传输约定和平台运行时契约。优先补齐元数据长度/数值范围到输入校验的映射，避免普通输入错误落到底层 SQL 异常；不为此复制另一套数据库元模型。

继续待办：固定 UserB 的提交/审批 DDE 与办理页、自审/重复提交拒绝、通过/驳回落库、查询授权与时间过滤、完整页面联调、有无本体对照。当前真实保存成功不代表审批闭环或 M3～M6 全部完成。SQL 异常目前仍包含底层描述，需在错误映射验收中处理。开发文件未提交，新本体上下文 scale/unit 尚未重启部署；本轮 DDE 使用现有已运行平台算子。

最终定向回归：MCP 32/32、后端 30/30 通过；MCP TypeScript 检查通过。以上统计不包含尚未完成的固定 UserB 审批闭环与页面端到端验收。

## 9. 提交审核投影与界面状态（2026-09-11）

UserD 在 Studio 中看到的仍是 M0.1 界面。当前新增成果主要是上下文、生成器、表及保存 DDE；本体交互界面和出库主从页面尚未集成。按 GEN-C→GEN-D 的依赖推进，不把已有后端能力描述为已交付交互产品。

新增 `generateOilSubmitDraft.ts`，读取候选模型确认规则和测试环境的 UserB 身份映射，生成 `ontOilSubmitV1.api.json` 及 `submit-draft-report.json`。投影使用既有 query/branch/create-flow/map/update 节点：仅按请求主键取已存单据，校验登录用户、单据归属、草稿状态和禁止自审，固定 oilReviewer；创建结果具有 flowInstId 后才生成 pending 更新。客户端不能覆盖申请人、审批人、状态或向流程透传 optParams。该流程代码只是草稿目标，尚未登记发布。

真实 DDE 参数解析测试发现：直接写 `=变量` 或普通 `${变量}` 字符串不会在此参数通道求值。已在本投影改用显式 `__type__: variable`，同时核对查询主键、流程业务主键、会话用户、流程变量和固定指派。静态 Schema 通过不能代替运行时参数验证，这是本体生成准确性验收的一项实际失败样本。

验证：新增后端 `OilOutboundSubmitProjectionTest` 4/4，通过真实表达式和 Map 算子验证上述规则；Node `oilSubmitGeneration.test.ts` 1/1 验证生成图与 Java fixture 一致，MCP TypeScript 检查通过。本次仅运行新增定向测试，不将此前统计冒充本轮全量回归。

发布前继续完成：并发提交的持久化占用/版本条件，流程库与业务资源之间的一致性及失败恢复，实例与单据绑定，审批结果回写及办理页，真实双账号授权。当前读取草稿后再更新不能防并发，已有状态检查也不等于幂等完成；报告明确 runnable=false，未注册、授权或执行提交接口。继续复用平台工作流，不另建本体专属流程引擎。

## 10. 条件提交与统一 SQL 输出（2026-09-11 续）

按用户建议，SQL 执行节点不增加输出开关，统一输出 `{ affectedRows, sql, parameters }`：影响行数、实际 JDBC SQL、按占位符顺序绑定的参数。批量返回总行数及逐次对应的 SQL/参数数组；异常继续走原 DDE 执行器和事务处理，不返回包含 error 的成功对象。算法版本为 sql-run-v2。旧单次 QueryAndNamedParams 输出及批量 SQL 字符串输出的消费者需迁移，不能称为完全兼容的输出变更；已同步 Gateway 契约和 API 技能参考。

提交生成器在创建流程前使用既有 sql-run 做条件更新：只修改指定主键、当前会话申请人且不是 UserB、状态为 draft 的单据；分支检查 `claimRequest.affectedRows == 1`。表/列/资源绑定改变即要求重新核查，不拼接客户端 SQL。生成 SQL 的原因是当前元数据更新节点未提供本切片所需的按状态条件更新及影响行数输出，复用 SQL 节点比增加本体专属执行服务更直接。此更新处于现有资源事务内，失败时可回滚；不增加新的业务状态。

真实 H2 测试执行生成 SQL 和平台 RunSqlOperation，使用两个独立连接并发请求验证仅一方影响 1 行，另一方为 0；验证错误申请人拒绝、回滚后可再次取得提交资格、单次/批次实际参数输出、批次第二次失败后第一次更新回滚。后端 9/9（SQL 集成 5、提交投影 4）；Gateway 定向契约 141/141；MCP 生成 fixture 对照 1/1、Schema 与 MCP 类型检查、算子清单检查通过。

仍未完成：流程独立提交成功而业务资源提交失败时的恢复、确定的单据/实例绑定、真实 HTTP 并发、审批结果落库与办理页。因此提交草稿继续 runnable=false，不发布。新 RunSqlOperation 尚未部署，前后台保持当前运行状态。目标复盘：本轮补齐的是生成接口所需的最小平台能力，不能把单库并发通过扩展解释为跨资源一致性通过。

附：额外执行页面 prop-structure 测试时，1,004 项断言通过但存在 603 个空 describe 导致套件失败（No test found in suite）。该文件遍历页面 builtinContracts，本次未修改这些页面契约；单独执行 Gateway/契约键两文件的 141 项通过。空套件问题另行保留，不作为本轮 SQL 功能通过的证据。

## 11. 提交恢复与表达式契约（2026-09-11）

提交草稿在取得单据条件更新资格后，按固定流程定义和已存单据主键查询最多两个实例。仅复用唯一、运行中且业务主键和申请人一致的实例；空集合才允许新建，归属异常、终态或多实例明确失败。数组取值复用 `${findReview[0].flowInstId}`；template 参数使用 `=${array[0].attr}`，参见平台 expressionUsage.md，不另建本体表达式规则。

实际 BizOptFlow 引擎与 H2 验证了复用、冲突回滚、新建及重复提交拒绝。流程查询/创建使用测试替身，不能作为独立流程库提交失败或真实跨资源恢复的验收证据。生成器显式输出 extProps.transactionErrorPolicy=rollbackOnError，并保证编辑器读写保留该运行时策略。

回滚核查：普通节点异常且 exitWhenError=true 会自动回滚；但默认 commitPartial 下，end(resultType=error) 可能返回错误同时提交之前的写入，已有 H2 复现。当前提交草稿显式配置 rollbackOnError 防止该问题；引擎默认行为未改，全平台错误结束一致性作为后续待办，不能宣称已全局修复。

验证：后端提交投影/SQL及引擎集成/异常策略共 21/21，MCP 生成及策略回读 3/3。模板语法补充后投影 7/7 重跑通过。本体专用 6 个脚本迁入 document/model-design/scripts，fixture 校验 10/10、脚本语法检查通过。提交仍未发布，审批回写、办理页和真实双账号闭环继续待验。

## 12. 提交返回契约与响应丢失重试（2026-09-11）

新建和复用实例均返回 `{requestId, flowInstId, flowCode, reviewState}`，单据标识来自已读取的业务记录，实例标识来自新建或严格核验后的查询结果；固定流程 ontOilReviewV1、状态 pending。不再返回两种不同形状的原始流程数据，后续页面可用同一契约关联单据和流程。本轮没有新增业务库实例字段；持久关联仍使用平台 flowOptId，真实查询唯一性和审批回写继续待验证。

新增故障注入用例：流程替身保留已创建实例后抛出响应失败，真实引擎回滚 H2 单据更新；重试按业务主键找到该实例，返回一致结果且创建次数仍为 1。该用例验证生成图的恢复分支，不替代真实流程库事务、进程崩溃或跨资源提交失败验证。

后端 SQL/提交图 11 项、参数投影 7 项共 18/18 通过；MCP 生成及事务策略 3/3、TypeScript 检查通过。继续保留 runnable=false，未部署或发布提交 API。目标复盘：本次收敛生成工件的业务返回契约，服务于后续页面与接口一致性，没有增加本体专属运行时。下一步是固定 UserB 的审批办理及结果回写契约，再接页面和真实闭环。

## 13. 审批用例驱动的通用本体一致性修正（2026-09-11）

研发目标再次校准：油料仓库仅为验证本体能力的隔离用例，不以完成仓库业务系统为目标。审批办理/结果回写用于验证模型语义能否指导 DDE、工作流和页面生成，并发现通用契约缺口。

本轮发现 CrossArtifactValidator 对 state effect 原来只匹配目标状态，可能把另一个动作的 transition 当作匹配项。现改为同时匹配 action 和 to：例如“驳回”声明 approved，不能借用“通过”的 transition 消除诊断。沿用 ONT-SEM-106 warning，不将历史提示规则自动升级为发布错误。另外新增 ONT-SEM-107 error：生命周期 transition 引用的已存在动作，其 target 必须与生命周期 object 一致；缺失引用仍交由 ReferenceValidator 诊断。

回归覆盖审批通过/驳回、非审批任务完成、同一审核动作多个显式结果，以及跨对象错绑、借用其他动作目标状态两类反例。CrossArtifactValidatorTest 5、SemanticGraphValidatorTest 1、OntologyCloseoutTest 7，共 13/13 通过。

边界：仅对 canonical actions/lifecycles 声明做一致性核对；不推断未绑定的候选 action intent，不验证动作实际执行效果，不自动注册实现，也不证明工作流与业务库原子性。油料候选仍未形成已发布审批 action，实际办理/回写尚未完成。后续优先补齐候选评审与工件映射证据，避免只在测试生成脚本中硬编码业务规则后声称本体能力完成。

## 14. 生命周期到条件回写片段的通用投影（2026-09-11）

新增 MCP 包内部辅助函数 generateOntologyTransitionDraft，消费 canonical objects/actions/lifecycles 的结构和调用方核查过的表绑定。选择转换后核对动作类型及归属、state effect、源/目标状态、单字段稳定键、列及资源绑定，生成既有 sql-run 的条件更新配置。所有状态值使用绑定参数；业务主键采用调用方指定的已存记录表达式，不拼接请求值或从名称猜测表名。模型中不存在 canonical lifecycle/action 时拒绝生成，不能从油料测试约定推造已发布动作。

输出包含模型/对象/动作/转换及物理绑定溯源、expectedAffectedRows=1、rollbackOnError 要求和待完成项。仅生成回写片段，不包含权限或任务归属验证，不编译其他 effects，也不承诺流程与资源库原子性；runnable 固定 false。暂不支持复合键、自循环转换或需要方言引用的标识符，以免把不完整规则当成完整实现。该函数尚未注册为 MCP 工具或接入编辑器。

离线入口（在 locode-mcp 包目录运行）：

```powershell
node --import tsx test/generateOntologyTransitionDraft.ts model.json options.json output.json
node --import tsx --test test/ontologyTransitionDraft.test.ts
```

options.json 指定 lifecycleId、transitionId、binding（serviceId/tableId/tableName）、storedKeyExpression。输入需先通过 canonical Schema 和调用方权限检查；此入口不是 Schema 或权限服务。输出文件必须不存在，记录原始模型及 options 的 SHA-256，防止覆盖已评审结果。油料候选缺少 canonical 审批 action/lifecycle，因此仍不能通过此入口完成实际审批生成；后续候选评审/绑定是明确依赖。

验证覆盖通过/驳回/普通任务完成、模型变更传播、状态参数化、多源状态、动作错绑/缺失/重复、状态效果冲突、字段绑定漂移和输出防覆盖。5 项 Node 测试、MCP TypeScript 检查通过；没有运行数据库或真实工作流，不作为业务执行验收。目标复盘：本轮开始将测试生成器里的状态回写规律沉淀为通用投影，油料没有成为通用代码中的特例。

## 15. M3 设计评审与 M4 已评审生成上下文（2026-09-11）

新增 POST /app/ontology/draft/stage/{applicationId}/{moduleId}（expectedRevisions）与 approve 同路径（reviewId/contentHash/comment）。根草稿行锁串行化正常本体保存和评审；服务端从当前登录取得评审人，沿用现有管理员/开发者设计写权限，记录操作日志。暂存先检查阻断诊断，批准绑定规范化内容 hash 和全部分组修订；重暂存后旧 reviewId 失效。保存根或组草稿移除根评审记录，客户端提交的 x-design-review 不被保留。

GET /app/ontology/draft/generation-context/{applicationId}/{moduleId} 要求当前设计批准有效，只对开发者开放完整设计。与普通用户已发布 discovery 的权限裁剪分离，不改变 inferred 事实，不授权业务执行。MCP 包服务新增 generateReviewedOntologyTransition，从该接口取定义后生成通用回写片段，携带 designReviewId/designContentHash/draftRevisions；尚未注册独立工具或接入界面。

本次设计批准门禁用于新增生成入口。历史 publish 接口仍沿用既有技术诊断与 warning 确认机制，尚未强制 stage/approve；该迁移和发布全链路回归继续待办，不宣布 M3-001 全部完成。现有 ApplicationDocument 通用写入口和并发分组修改的真实事务测试也需集中核验，单元测试不替代数据库事务证明。

后端评审/预检/安全 11/11，MCP 发现及生成 17/17、类型检查通过。没有调用真实批准或发布接口，没有重启现有服务。下一步继续 M5 的动作预检和执行授权边界，不将设计可见性当成执行许可。

## 16. M5 动作定义预检边界（2026-09-11）

新增 POST /app/ontology/runtime/{ontologyId}/actions/{actionId}/preview?expectedVersion=N。服务从最新发布定义取得动作，检查模块/租户访问、版本及独立 preview 策略；discover/read/execute 均不隐含 preview。静态角色条件和对象策略共同检查，未确认元素、错绑/重复策略、未知行/属性条件拒绝，不执行策略字符串。

当前是 action-definition-preflight：executable=false、sideEffects=false，明确返回实例权限、参数、前置条件、实现权限尚未检查。不返回潜在隐藏的属性名和效果表达式；没有调用 DDE/工作流、读取业务行或提供 execute。此阶段仅为 M5 权限及版本边界实现，不能标为完整 Action Preview。后端设计评审/生成上下文/预检/安全 14/14 通过。

## 17. 候选独立存储与显式生成选择（2026-09-11）

候选使用 F_APPLICATION_DOCUMENT 的 ontoCandidate 类型（兼容现有 DOC_TYPE varchar(16)），按 candidateId 命名，不使用 ontology 类型。新增 GET/PUT /app/ontology/candidates/{applicationId}/{moduleId}/{candidateId}，及 POST 同路径 /decision。保存包含 baseVersion/category/content/evidence；确认包含 baseVersion/contentHash/decision/reason，decision 为 accepted/rejected/deferred，服务端记录当前用户。新内容或来源变化恢复 pending，完整旧内容与历史评审保留。不会自动导入草稿、发布或置 verified，原有 227 个对象没有迁移或删除。

通用文档写入口禁止编辑/删除候选，避免绕过 hash、修订和历史记录；通用 ontology 文档保存也移除伪造的 x-design-review。候选管理仅开发者可用。真实 H2 + ApplicationDocument DAO 测试验证现有列宽下的存储、采纳后仍不参与草稿合并、事务回滚保留旧确认和通用写入拒绝；权限及历史/修订测试同轮共 3/3。

M4 的 generateReviewedOntologyTransition 新增显式 candidateIds（最多20个、不重复）。只选择当前已采纳、最新评审 hash 一致的 action/lifecycle 候选，拒绝与基础模型 ID 冲突。仅在内存生成视图组合，输出带每个候选修订/hash 和设计评审 hash，不写 canonical actions，也不伪造已发布实现。这样可先生成尚待登记的实现工件，再按平台发布事实建立 Action 绑定。MCP 发现/生成 19/19、类型检查通过。

待办：候选清单分页/迁移预览与恢复、真实 HTTP/界面评审、候选生成 Schema 与平台工件完整验证、实际实现登记及执行验收。测试替身的 accepted 不代表业务签认。

## 18. M5 参数契约与双端预检工具（2026-09-11）

动作预检现在接受可选 JSON 参数对象，在 preview 授权后按已发布 action.parameters 检查必填、声明外字段、原始执行指令字段、严格标量类型、整数、枚举及日期。参数字符串始终为字面量，不执行 ${...}；诊断不回显参数值。date 接受 ISO 日期，datetime 接受带 offset 或本地 ISO 日期时间；json 当前仅对象/数组，objectKey 当前仅字符串，复合键/时区业务语义仍需后续执行契约。

新增 mcp__locode_ontology__action_preview（wire 名由既有映射生成），必填 ontologyId/actionId/expectedVersion，parameters 可选。浏览器 Runtime/外部 MCP 同 handler，effects={workspace:none,external:read}，不得触发写授权。参数检查成功仍 executable=false；实例权限、前置条件、实现权限、确认和幂等仍待实现，不开放 execute。

后端参数/预检/设计评审/候选持久化/文档保护 13/13，MCP 发现/生成/预检 20/20、类型检查通过。当前均未部署，真实登录 HTTP/MCP 联调待集中执行。
