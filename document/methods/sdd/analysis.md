# SDD 调研结论与依据

**2026-11-09 调研记录。** 下文保留当时的行业对标、平台能力观察和收益假设。2026-11-12 完成了句式对照，执行范围和验收条件随后合并到一份计划。[SDD 能力验证计划](../process/sdd-capability-plan.md)

## 1. SDD 定义与术语边界

SDD 的 Spec 是分层产物，不是单一需求文档。业界实现一致呈现为：

| 层 | 产物 | 约束力 |
| --- | --- | --- |
| 需求规格化 | EARS 条目（见 §3） | 自然语言结构化，消除歧义但不强制校验 |
| 设计规格 | 数据模型、API、页面结构、技术方案 | 结构与契约约束 |
| 任务拆解 | 小粒度原子任务（CodeWave ≤4 小时；spec-kit 按 T001 [P] [US1] 编组） | 上下文隔离 |
| 受控生成 | 在领域类型/契约约束下的代码生成 | 强制校验兜底（CodeWave 由 NASL 承担） |

结论：**需求规格驱动是 SDD 的入口子集，不等于 SDD**。只做需求结构化而不接设计、任务与校验链路，属于"流程上 SDD"（CodeWave 对此类实践的明确批评）。CodeWave V4.5 另有两点参考：存量应用增量迭代（自动关联校验需求与历史内容）、Code2Spec 逆向导入。

## 2. 乐扣现有载体对照

| SDD 阶段 | 乐扣现有载体 | 状态 | 证据 |
| --- | --- | --- | --- |
| 需求规格化 | `locode-www/skills/locode-requirements/`：已要求 traceable/testable、Source/Actor/Trigger/Result/Acceptance condition 五要素，REQ 编号目前 optional；requirement 为自由 Markdown（`document/application/Description/contracts.md`） | 雏形，需规范化 | skill 正文 |
| 显式澄清 | 本体 inferred 标记、assumptions 清单（`ontology-schema-v1.json` provenance）；无澄清卡点机制 | 缺口 | schema/contracts |
| 业务设计 | ontology 对象/属性/关系/动作/生命周期/策略 + 逻辑图（`document/ontology/Description/architecture.md`） | 已具备 | ontology 合同 |
| 设计规格 | plan 文档自由结构（`document/app-development/sop/`）；无工件清单段 | 缺口 | sop 合同 |
| 任务拆解 | ShenBi 任务账本按会话工作，非规格派生（`document/shenbi/Description/contracts.md`：TodoWrite 是可选进度工具非执行许可） | 缺口 | shenbi 合同 |
| 工件生成、保存与发布 | 现有生成流程按任务使用校验和差异检查。IDE 文件通过 VFS 自动同步，外部 MCP 按工具合同提交，发布另按权限执行。 | 这些能力可供试点复用 | [工件生命周期](../../shenbi/Description/artifact-lifecycle.md) |
| 变更传导 | 依赖索引与双向影响分析 REST 端点已实现。MCP 和编辑器 Agent 的按需分析入口待接入。 | REST 已有，Agent 接入待开发 | [本体合同](../../ontology/Description/contracts.md) · [ONT-02](../../ontology/backlog.md) |
| 验收追溯 | requirementRef(docId+sectionId+MD5) 漂移检测（ONT-BIND-120/121）；cross-domain-acceptance 四栏人工映射；无 REQ→用例结构化映射 | 部分 | `locode-www/packages/schema/contracts/ontology/artifact-validation.ts` |

## 3. EARS 需求语法

EARS（Easy Approach to Requirements Syntax，Mavin et al., IEEE RE'09）用固定子句顺序约束需求写作：`WHILE <状态>, WHEN <触发>, the <系统> SHALL <响应>`。响应子句即测试断言，是"可验证"的来源。

| 模式 | 关键词 | 句式 | 示例 |
| --- | --- | --- | --- |
| 无条件 | 无 | 系统 SHALL 响应 | 系统须以 bcrypt 哈希所有密码 |
| 事件驱动 | WHEN | WHEN 触发，系统 SHALL… | WHEN 用户提交合法凭据，系统 SHALL 1 秒内跳转首页 |
| 状态驱动 | WHILE | WHILE 状态，系统 SHALL… | WHILE 购物车为空，系统 SHALL 禁用支付按钮 |
| 异常行为 | IF…THEN | IF 异常，THEN 系统 SHALL… | IF 支付被拒，THEN 系统 SHALL 提示并保持购物车不变 |
| 可选特性 | WHERE | WHERE 特性启用，系统 SHALL… | WHERE 启用双重认证，系统 SHALL 先要求验证码 |

复合需求用关键词组合（WHILE+WHEN）。写作纪律：一条需求一件事（and/or 必拆）、SHALL 表义务、响应可度量、只说 what 不说 how、每条唯一编号。2 状态 × 2 事件通常推出 4 条需求，可作遗漏检查。

## 4. 可复用的能力与待验证的映射

1. **需求章节校对已实现。** 本体 provenance 的 `requirementRef`（docId、sectionId、归一化 MD5）可定位需求 Markdown 章节并比较内容。哈希不一致报 `ONT-BIND-120`，无法定位报 `ONT-BIND-121`。将该检查细化到单条需求属于候选改动。[工件校验代码](../../../locode-www/packages/schema/contracts/ontology/artifact-validation.ts)
2. **EARS 到业务模型的映射待验证。** 可以试用 `actionType.preconditions` 表达前提、生命周期转换表达触发、`actionType.effects` 表达结果。目前 Schema 提供这些业务字段。哪些需求能对应、哪些需要人工澄清，有待在真实样本中验证。[本体 Schema](../../../locode-www/packages/schema/contracts/ontology/ontology-schema-v1.json)
3. **影响分析 REST 已实现。** 后端可从来源或模型元素查询依赖及版本变化。方案拟让 MCP 工具和编辑器 Agent 按需调用现有端点，把结果用于规格变更分析。[后端控制器](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/controller/OntologyDefineController.java) · [本体遗留工作 ONT-02](../../ontology/backlog.md)

## 5. 11 月 9 日调研提出的候选差异

| 当时关注的差异 | 调研依据 | 当时设想的做法 | 初估代价 |
| --- | --- | --- | --- |
| 需求无 EARS 约束 | requirement 自由 Markdown，hash 只判"变没变"，不判"是否可验证" | requirements skill 固化五模式模板 | 低 |
| 锚点粒度到章不到条 | sectionId 为章节锚点，章节局部修改使整章关联失效 | provenance 引用提升到 REQ 条目级 | 中 |
| 澄清无卡点 | inferred 散落模型，无 [待明确] 显式标注 | 缺口标注 + 澄清优先于补默认（对齐 spec-kit 上限 3 条的做法） | 低 |
| plan 无工件清单 | plan 自由结构 | plan-template 增设工件清单段（表/API/页面/流程） | 低 |
| 任务非规格派生 | ShenBi 账本按会话工作 | 任务引用 REQ 与工件清单，按任务隔离上下文 | 中 |
| impact 无入口 | ONT-02 待交付 | 接 MCP 与编辑器 | 中 |
| REQ→用例无映射 | `locode-www/skills/locode/references/cross-domain-acceptance.md` 四栏靠人工维护，无从需求生成用例能力 | REQ→用例结构化映射 + 证据登记 | 中 |

## 6. 三条红线（与现有边界冲突，不做）

1. **本体不加 SDD 阶段状态机**。CodeWave 的强制约束由 NASL 承担；乐扣对应物是 PageSchema/DDE 合同。本体只做语义层："模型声明不能授予执行权限""普通本体检查不执行表达式"（`document/ontology/Description/architecture.md`、`diagnostics.md`）不动。
2. **新增诊断一律 warning 非阻断**。"未评审不阻断保存/生成"是 ontology README 明文；需求落点覆盖率提示沿用 `x-diagnostic-severity` 机制，不得变成保存/生成门槛。
3. **不复活 SOP 已拆除的机器账本与阶段门禁，不新建表**。`document/app-development/sop/process/01-sop-phase-one-plan.md` 记录了完整拆除清单（plan bind/status/detach、机器需求解析/ID 分配、自动进度投影等）；SDD 落地走"模板规范 + 可选人工确认环节"路线，数据载体复用 F_APPLICATION_DOCUMENT 与现有 provenance，不新增数据库表。

## 7. 业界对标来源

| 来源 | 关键参照 |
| --- | --- |
| 网易 CodeWave SDD（community.codewave.163.com / codewave.163.com/info / grow.163.com） | 六段链路与逐级传导、EARS 标准化 + 显式澄清、NASL 兜底约束、V4.5 增量迭代与 Code2Spec、原子任务上下文隔离 |
| GitHub spec-kit（github.com/github/spec-kit 及实践文档） | constitution→specify→clarify→plan→tasks→implement 流水线、spec（what）/plan（how）分离、[NEEDS CLARIFICATION] 显式缺口 ≤3、checklist 质量门 |
| AWS Kiro | requirements.md 强制 EARS 化；从 EARS 条目提取 properties 生成属性测试（需求→用例自动化的实证） |
| EARS 原始规范（Mavin et al., RE'09；handwiki/testmuai/require-kit 整理） | 五模式句式、九条写作规则、好需求五特性（无歧义/可追溯/一致/可验证/完整） |

## 8. 实施必要性反思

本节回答"是否值得做"。立场：从乐扣自己的实测分母出发，不照搬业界宣传数据；结论分层到阶段，而不是对 SDD 整体表态。

### 8.1 不利证据（必须正视）

| 证据 | 来源 | 对 SDD 的含义 |
| --- | --- | --- |
| 首轮对照：无模型 16分29秒 vs 有模型 20分54秒，均未通过交互；增加结构反而更慢 | `ontology/Description/evaluation.md`（ONT-04） | 规格化前置成本是真实的；"加规格必然省钱"在本平台未被证明，业方案例（60→16 人天等）不能直接迁移 |
| 失败集中在页面契约、工具参数和编排，不是语义偏差 | 同上："语义模型不能代替组件契约校验" | SDD 主要改善语义走样；我们样本中的主要失败模式不在其射程内，指望 SDD 修复当前生成失败率会失望 |
| 建模工时不完整，模型界面未达预期（ONT-01） | 同上 | 持续成本被低估；需求结构化在每个项目上都要再付一次 |
| 平台未上线，无外部用户分母 | AGENTS.md | "企业客户需要审计/交接/影响分析"目前是推断，不是本平台用户的事实诉求 |

### 8.2 有利证据

| 证据 | 对 SDD 的含义 |
| --- | --- |
| 本体提供动作与生命周期字段，已有 requirementRef 章节锚点和 impact REST 端点 | 试点可复用这些能力。需求条目映射、工具接入及到验收证据的追溯仍需逐项验证。 |
| 需求锚点漂移检测（ONT-BIND-120/121）已在工件核对中运行 | 可发现所引用的需求章节被修改或无法定位。 |
| EARS 在航空航天/工业界（NASA、Airbus、Bosch 等）数十年使用，并被 Kiro 等工具实证可自动转测试 | 可验证需求写作本身是低风险的行业实践，与 SDD 整体成败解耦 |
| CodeWave 以 SDD 为产品核心卖点并发布提效数据 | 若乐扣面向同类企业客户，SDD 是竞争叙事对齐项（战略价值，非工程收益） |
| AI 生成前的显式澄清机制（spec-kit ≤3 问、CodeWave 不自动补默认）直指"模型编造默认值"类缺陷 | 这是当前神笔对话中真实存在且可低成本改善的问题 |

### 8.3 成本与收益分层

原草案将模板调整、平台接入和两次完整交付合计估为 30–43 人日，另估每个中等规模需求的 EARS 写作与建模需要 0.5–2 人日。这两项是 11 月 9 日的研究估算。现行两项验证按各自所需的材料和评审工作估算。[执行顺序与投入](../process/sdd-capability-plan.md#下一步工作建议)

收益按确定性分三档：

| 确定性 | 收益 | 说明 |
| --- | --- | --- |
| 较高（不依赖 SDD 整体成功） | 变更影响传导；规格即交接文档；可验证需求写作 | impact 接入 = ONT-02 既有事项；EARS 是数十年行业验证的实践 |
| 中等（合理推断） | 显式澄清减少 AI 编造默认值；需求→用例映射降低漏测 | 机制直接，但本平台未量化 |
| 未证明（ONT-04 明文） | 生成修正次数下降、交付总成本下降 | 本轮对照不支持；必须由下一次对照实验给出分母 |

### 8.4 调研后的决定

11 月 12 日 TestOnt02 历史对照中，现行需求写法和 EARS 都是 3/4，都漏问审批人来源。这次结果支持保留现行写法。后续工作聚焦变更范围预测和开发前澄清。[逐项结果与决定](../process/sdd-capability-plan.md#11-月-12-日表达试验与决定)
