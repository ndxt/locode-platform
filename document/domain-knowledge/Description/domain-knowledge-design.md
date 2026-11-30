# Locode 全局领域知识库详细设计

一期由 5173 门户、8080 Java 主 API 和既有外部 MCP 提供知识维护与展示。二期支持 ShenBi 在项目中使用公开知识，以及从结项工件提取知识、提交入库申请。入口为 `http://localhost:5173/specialty`。[一期运行与授权](operations.md)

能访问该部署的任何人都可浏览已发布内容，包括未登录的访问者。部署可位于内网。知识条目具有全局身份，由 `system` 租户的授权人员维护。项目人员可申请贡献经授权的成果，并用已公开的知识编写需求、建立本体和设计数据表。[领域知识库文档入口](../README.md)

## 领域中心的三种更新入口

| 业务场景 | 谁可以做什么 | 生效边界 |
| --- | --- | --- |
| 外部 Agent 经 MCP 批量整理 | Codex、OpenCode 等使用维护者的具名委托，按本批清单检索并精读已有知识，逐项决定复用、修订或新增。公开及外部处理许可沿用现行规则。 | 已获维护授权的普通资料可直接发布。同份资料中已核准的新增和修订可合并发行，同批共用一份回执。 |
| 完结项目通过内置 ShenBi 投稿（二期） | 从版本发布页发起申请或更新，与 ShenBi 对话选材、查重、修改建议并核对脱敏预览，确认后提交一张项目投稿单。 | `system` 租户的 `tenantOwner`、`tenantAdmin` 或 `resourceAdmin` 在网页逐条审核。审核人可一键批量发布采纳的新增和修订项。 |
| 管理员在详情页手工纠正属性 | 复用“编辑分类信息”和 `entry_metadata_publish`。行业、业务标签允许增减及随条目补充新定义；客户类型含组织类型、企业所有制、企业规模；来源地区可到省或市。可选字段支持按原约定设置、更正或清空。 | 维护者按当前版本和摘要保存实际变化，生成同一知识 ID 的后继版。来源地区描述该知识从哪里取得。法规的适用辖区、有效期、正文和来源依据走内容修订。 |

“等相关属性”按修改效果判断。仅用于归类、展示、筛选且不改变业务含义的属性，可以逐项加入网页编辑字段清单，明确合法值、清空语义和差异校验。例如将水务案例的企业所有制纠正为“国有”、将来源补为“江苏省/南京市”，适合在详情页完成；将审批期限从十日改为五日，或更换支撑结论的条款，须重新核对依据。Java 校验 `ref`、`expectedHash` 和 `operationId`，未改动的其余知识字段及来源引用必须保留。[详情属性表单](../../../locode-www/specialty/src/entry-classification-editor.tsx) · [现行 Java 分类更新](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/SpecialtyMetadataEdit.java)

工作台保留完整网页编修，供少量人工纠错及仅限内部处理的材料使用。详情页提供分类属性编辑，两处沿用相同的授权和发行流程。[候选编辑器](../../../locode-www/specialty/src/candidate-editor.tsx) · [草稿导入器](../../../locode-www/specialty/src/draft-import.ts) · [采用依据与试点计数](../process/catalog-scale-plan-20261125.md)

**单次保存的代价。** 打开详情、展开编辑表单和取消均不增加领域写记录。按现有 Java 路径，一次有实际变化的属性保存提交一个写操作，在内部分配一个候选、生成同一 ID 的后继版本和一个发行回执。五表基线按单独发行计，新增一行 CANDIDATE、一行 RELEASE、一行永久 OPERATION，更新已有 ENTRY。Git 在同一路径产生一次变更，ES 覆盖对应 ID 的文档。假设一年有 100 次这样的人工保存，全年新增约 300 行 SQL 记录，增加专表 0 张。这个频率仅用于换算。写入时按受影响的候选、版本和发行记录增量写入。[实际写入路径](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/SpecialtyManagerImpl.java) · [样本与计数](../process/catalog-scale-plan-20261125.md)

## 1. 页面入口和角色

产品首页 `/home` 的“领域中心”链接打开 `/specialty`。访客从知识分类进入相应结果，或在知识检索页浏览全部公开条目、组合筛选。详情页以稳定的 `entryId` 提供当前正文，可打开 GitLab 文件变更记录。维护人员使用已有平台账号登录，在 `/specialty/manage` 查看已授权操作。Shell 和 Preview 在进入 IDE 工作区前分派这些路径。[页面路径](../../../locode-www/apps/documents/site-path.ts) · [Shell 入口](../../../locode-www/apps/locode-shell/src/entry.ts) · [领域中心页面](../../../locode-www/specialty/src/main.tsx)

```text
产品首页 /home → 领域中心 /specialty
                ├─ 首页 → 搜索入口、最近发布、行业分类
                ├─ 知识分类 /categories → 知识检索 /search（带所选分类）
                ├─ 知识检索 /search → 全部或筛选后的公开条目 → 当前正文 /entry?entryId=…
                └─ 维护工作台 /manage（领域维护者可见）
                     ├─ 知识维护记录 → 编修、发布、撤回或删除
                     └─ 项目投稿 → 逐条审核 → 发布采纳项
```

| 身份 | 一期现状及二期项目身份 |
| --- | --- |
| 访客、普通开发人员 | 一期开放目录与标签筛选、当前正文及公开来源。读者无需选项目或租户。普通开发者在二期可提交当前项目的获准资料供审核。 |
| Web 维护人员 | 与模板中心相同，`system` 租户的 `tenantOwner`、`tenantAdmin` 和 `resourceAdmin` 可登记资料、编修候选，删除未发布候选或按当前修订和摘要直接发布。当前发布的条目可通过具名 Web 工作台撤回。 |
| 外部 MCP | PAT 所属用户须持有任一上述角色。向导签发的 `locode:specialty` 令牌可编修、删除候选和直接发布。使用 `locode:mcp` 项目令牌时，须按 `tokenId` 显式委托 `editor` 或 `publisher` 对应能力。处理来源及候选须符合材料许可。 |
| 项目贡献者 | 二期从版本发布页发起、查看和更新本项目的申请。项目侧沿用申请应用模板的角色和应用租户校验，取材另按原工件权限。 |

Java 以平台认证主体查验 `system` 租户角色。二期读取来源工件和交付目标项目时，沿用各应用的原生授权。[一期授权配置](operations.md) · [模板中心权限](../../template/Description/contracts.md#入口和权限) · [来源应用权限](../../platform/Description/permission-model.md)

## 2. 知识条目、标签和查询

| 对象 | 一期字段及规则 |
| --- | --- |
| 全局条目 | 稳定 `entryId`、不可变 `version`、类型、标题、摘要、正文、适用条件、例外、未决项、公开来源定位、关联或替代条目、适用的生成目标。按 `entryId` 读取。响应含所读版本 `entryId@version` 和规范化公开内容的 SHA-256 `contentHash`。 |
| 标签与适用性 | 行业和业务可多选，词表保存稳定 ID、显示名和别名。按省或省／市登记知识来源地区。业务辖区如果影响结论，记录原文和适用条件。来源卡记录原文版次与公布信息。条目用业务日期、起止日及适用期模式判断时效。标签有助于发现，实际适用还需读取正文和例外。 |
| 来源和候选 | 私有来源登记出处定位、材料许可、是否可交外部 Agent 及获准摘录。每个候选保存一条拟公开知识及其证据、来源卡、目标基线和修改建议，可按修订查看差异。另生成公开来源卡，只含获准传播的机构、出处、版次、锚点或匿名化案例说明。 |
| 版本与审计 | 分开记录资料发布日期、业务生效区间及库内发布时间。直接发布核对候选修订、公开内容摘要与当前基线。关系模式按操作 ID 在 SQL 永久记录操作者、渠道、动作、时间及结果定位。发布回执含版本引用、摘要、发行号和 Git 提交。 |

例如，读者在目录中看到“按金额分级审批的验收方法”，可以通过 `approval.amount-boundary` 打开当前知识。检索列表显示行业和业务标签名称。按条目 ID 精读返回 `ref`、`contentHash`、`entry` 及其公开来源卡。其中 `entry` 带稳定标签 ID、适用范围、正文以及固定的公开来源卡引用、摘要和锚点。条目类型是验收方法，其证据来自获准公开的项目经验。公共条目字段、关系、规范化和可复验的 JSON 样例以[领域知识结构](domain-knowledge-structure.md)为准。

一期查询在每个知识 ID 当前公开的唯一版本中按行业、业务、客户类型、来源地区、业务日期、知识类型、生成目标和关键词筛选。网页「客户类型」分组含组织类型、企业所有制和企业规模。HTTP 与 MCP 使用 `customerType`、`customerOwnership` 和 `customerSize`，每项使用一个稳定枚举值，可与行业及业务同时筛选。`sourceRegion` 可传省名或“省名/市名”。选择省份时包含该省名下各城市。分类接口返回相同三个分面及各项的已发布条目计数。同一标签维度内取并集，不同维度之间取交集。通过 `limit` 和结果页的 `nextCursor` 连续翻页。按 `entryId` 精读时，已撤回的条目停止供应。二期由 ShenBi 结合项目任务处理适用范围不明、当地口径冲突等澄清问题。[一期检索实现](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/search/SpecialtySearchQuery.java)

公开检索可用 `date` 指定单个业务日，或用 `dateFrom`、`dateTo` 给出含首尾的业务日期范围（`YYYY-MM-DD`），单日和范围互斥。省略一端表示该方向不限。在当前发布的条目中，选择自身适用期与查询期间有交集的条目。条目的截止日 `until` 不计入适用期。参考类版本按全时段适用处理，适用期未知的版本不参与日期匹配。

## 3. 知识来源与分期

一期由维护者或获委托的外部 Agent 手工登记材料定位、处理和公开许可，可附获准摘录，随后准备候选、来源卡与合并建议。主管部门网站和附件也可按这条既有路径整理。二期新增的来源入口设在项目的“版本与发布 → 版本发布”页，由项目人员手动申请。

### 完结项目投稿单（二期设计）

**申请入口与权限。** 在“版本与发布 → 版本发布”页顶部操作行，将领域知识操作紧接在“申请为应用模板”（已有模板时为“查看模板信息”）之后。入口沿用模板申请的按钮样式、忙时禁用、资格提示和提交后刷新。首次申请、申请更新及同轮补交均先打开申请对话框。只有选择「整理项目领域知识」才关闭对话框并进入整理页签。服务端从来源应用取得实际租户及项目身份，打开和提交时均核验本项目 `member`、`manager` 或所属租户 `tenantOwner`、`tenantAdmin`。首次申请和更新均要求已配置项目远程 Git，且同一仓库至少有一个已核验的项目发行版本。缺少条件时在发布页提示原因。发布版本本身不触发投稿，模板申请状态也不影响知识申请。[发布页按钮](../../../locode-www/packages/editor-plugins/app-settings/src/VersionWorkbenchView.tsx) · [申请交互与权限](../../template/Description/contracts.md#申请和审核)

| 本项目知识申请状态 | 版本发布页操作 | 点击后的行为 |
| --- | --- | --- |
| 尚未提交 | 申请添加领域知识 | 打开申请表，在右侧核对并选择条目；可进入整理页生成或编辑。 |
| 已提交，审核或发行处理中 | 查看领域知识申请 | 打开本轮申请，查看当前决定和已确认的发行结果。需要补交时，从详情继续与 ShenBi 整理。 |
| 已有通过且办结的申请，当前无在办单 | 查看领域知识申请、申请更新 | 查看原结果，或打开更新申请，载入本项目关联的当前公开知识。确认后提交新单，重新逐条审核。 |
| 已办结，历次申请均无实际发布项 | 查看领域知识申请 | 查看复用的已有条目或不采纳理由。若有需补证项，可在申请详情按原流程补证再提交。 |

**通过的判定。** 一张投稿单办结后，至少有一项新增或修订取得已确认的发行回执，才算该单通过。仅核准、待发行，或整单办结但只含复用和不采纳，均不算通过。沿用现有单状态、逐项决定与发行回执判定，无需新增状态字段。

**一轮审核一张单。** 申请状态接口为新单提供待用单号，首次确认提交成功时持久化该单，记录创建人和创建时间。本轮来回修改、补证、重新提交或换人审核，都沿用这个单号，用修订号更新同一行。任何有来源项目申请权限的人都能接手修改。首次提交时，创建人和编辑人员均为提交者。同轮补交成功时更新编辑人员和最后更新时间，本轮申请时间始终取首次确认提交时的创建时间。任何有领域审核权限的人都能接续审核，表头只保留本轮最近一次审核的人员、时间和意见。查看或重试已成功的相同操作不改变经办人。原轮已通过并办结后，点击“申请更新”开始整理，确认提交时生成新单号，旧轮次的记录及发行回执保留。

这里的按钮状态按来源项目计算。项目有一张办理中的申请时，所有有申请权限的成员都看到“查看领域知识申请”。更新单办结后，以最近一张实际发布过的已通过申请为基准。即使本次更新没有实际发布项，仍可查看并基于先前已通过的结果申请更新。更新单在私有清单记录所依据的已通过单号；新单的审核结果和批次回执独立保存。首次申请和开启新轮次时，在提交事务内锁定来源应用并复核当前申请，防止并发创建两张在办单。同轮补交按原单号和修订号更新；已在途的发行先对账，已发行项及回执保持原结果。仅打开详情不会启动 ShenBi 或再次发起查重。

**申请和整理分开。** 版本发布页打开申请弹窗。左侧为来源发行版本、申请说明等表单，右侧逐条勾选本次移交的知识，点击标题可看详情。列表下方「整理项目领域知识」关闭弹窗，打开 IDE 页签。申请人在版本页重新打开弹窗时重新读取草稿。底部按状态提供提交、重新提交和关闭。在办、已办申请保留审核意见、历史和联系审核人入口。

**项目领域知识页。** 左栏为已整理条目，中央显示所选条目详情，右侧使用框架的 ShenBi 助手。左栏底部「添加领域知识素材」打开文件树，按 workspace 的实际目录和文件名筛选需求、本体及表结构文件。点击「添加」会在助手输入框中追加可编辑的整理请求和标准 `@文件路径` 引用。开发人员也可以直接写出整理要求，引用工作区文件、上传或粘贴附件。Max 和 Mini 根据发出的消息选择 [领域知识整理 Skill](../../../locode-www/skills/locode-domain-knowledge-curation/SKILL.md)，按成条标准比对公开知识，用稳定的项编号将建议写入当前项目的草稿。在新会话中继续修订某条建议时，可从详情点击「引用到对话」。完成判断且确无可成条内容时，返回具体原因。读取失败或中断时提示未完成。开发人员可核对、修改和移除草稿项。

**共享草稿与收件。** 现有 `F_APPLICATION_DOCUMENT` 保存参与工作区版本管理的项目工件，`F_SPECIALTY_SUBMISSION` 一行对应一次正式审核。首次打开可编辑的申请时初始化草稿。整理页和申请弹窗都用 `applicationId` 在当前浏览器的 IndexedDB 中读写同一份记录，包含条目、勾选状态、申请说明和所选来源版本。同一浏览器中，有项目权限的人员换账号接手或改选来源版本，仍可继续编辑这些内容。未提交的内容只在该浏览器配置中可用。正式提交时，服务端复核项目权限、申请单、来源版本和修订号，仅接收勾选的条目。服务器确认收件后清理该项目的本地草稿，失败可继续修改或重试。同轮补交以原单冻结清单和原来源版本为起点。通过后的更新从历次已建立的项目关联读取当前仍公开的知识，按稳定条目 ID 去重并载入最新版。用户未选或移除某项只影响本次移交。需要说明过时、失效时，编辑正文并送审。

**证据与公开范围。** 提交冻结所选各项的私有来源定位、锚点、许可、原文摘录、拟公开文字与对照基线。工作区路径及随消息上传的附件由提交人确认摘录，供审核人判定。服务端校验项目和发行资格，材料路径只作为私有引用保存。来源发行版本标明申请所属的项目版本。审核通过才发布获准的文字和公开来源卡，原文件、会话及私有摘录留在私有侧。

**管理员删除知识。** 领域中心维护工作台提供具名确认操作，仅开放给 system 的三类维护角色。删除物理移除当前数据库条目、关联候选、ES 文档及 Git 主分支上的知识文件。Git 历史提交和发行、操作回执继续用于审计。项目端取消勾选、删除草稿、补交均无权触发此操作。

**领域中心逐条审核。** 维护工作台提供独立的「项目投稿」列表。审核人打开一张单，逐条对照来源证据、拟公开文字和全局条目的当前内容。`system` 租户的 `tenantOwner`、`tenantAdmin`、`resourceAdmin` 任一角色均可在具名网页会话完成审核及发布，一人即可办理。项目申请权限用于提交和查看本项目申请，审核权由领域中心单独校验。外部 MCP 的候选编修、直接发布接口均不得读取或发行待审投稿项。

二期项目侧在「查看领域知识申请」中沿用「查看模板信息」的联系审核人操作。有审核人且对方与登录者不同时，姓名旁显示聊天图标，点击在「消息」中选中审核人。侧栏的「工作组」列出本人参与的所有开发项目，「组织/机构」使用来源应用所属租户。

领域中心的审核详情在“编辑人员”姓名旁提供“联系编辑人员”。点击后沿用模板审核的「IM 即时通讯」窗口，以投稿单当前的 `lastUpdator` 定位或添加最近会话，在会话列表与标题中显示编辑人员姓名。编辑人员是当前登录者时只显示姓名。查看、私聊、保存审核意见及后台发行都保留项目侧联系人。聊天内容由 IM 保存，正式审核意见由审核人单独保存在投稿单。[模板审核私聊](../../../locode-www/apps/locode-shell/src/TemplateCenterPage.tsx) · [IM 接口](../../im/Description/contracts.md#rest)

| 逐项决定 | 审核人确认的内容 | 投稿项的结果 |
| --- | --- | --- |
| 新增 | 当前库缺少该知识，确认新条目的完整公开文字和来源卡 | 纳入采纳清单，发行时使用新的全局条目 ID |
| 修订已有条目 | 选定目标，对照差异确认合并后的全文、来源卡和目标基线 | 纳入采纳清单，在原全局 ID 上发行后继版本 |
| 复用已有条目 | 现行知识已覆盖建议，选定对应条目 | 向贡献者返回已有条目的引用，无发行写入 |
| 不采纳 | 记录证据不足、许可受限或超出范围等具体原因 | 向贡献者返回理由。如可补证，可在本轮申请中修订再提交 |

**批量发布采纳项。** 项目人员一次提交一张含多项建议的申请。审核人逐条确认后点击一次“发布采纳项”，所有获准新增、修订的条目一起发行。全部为复用或不采纳时，直接办结。

一张投稿单的采纳项共用一个操作号、一次 Git 提交和一份发行回执。投稿与发行均无固定条数上限。服务使用原有发行校验，确认每个目标、公开内容和引用；失败时返回原因，审核人可在原单修正后再次发布。SQL 确认后对外供读，Elasticsearch 按发行进度更新当前知识。基础服务中断时沿用原操作号核对结果。[批量发行合同](catalog-persistence-design.md#三种更新入口与批次边界)

**项目回执。** 项目人员打开“查看领域知识申请”，可见本次发行的操作号。新增、修订项显示各自的全局条目引用；复用显示已有引用，不采纳的原因记录在审核意见中。

#### 投稿单表结构与索引

二期在现有五张领域表之外增加一张 `F_SPECIALTY_SUBMISSION`。每个审核轮次一行，同轮多次提交只更新原行，已通过后的更新申请另起一行。同一来源项目同时只允许一张在办单。服务在事务中锁住来源应用记录后检查现有轮次，防止两人同时首次提交建出两张单；同一请求重试可回读原结果，补交按修订号更新。共 14 列，审核人、审核时间及审核意见可空，其余必填。下表描述跨库逻辑类型，具体 DDL 由目标数据库方言给出。

| 数据库字段 | Java 字段 | 逻辑类型 | 写入规则 |
| --- | --- | --- | --- |
| `SUBMISSION_ID` | `String submissionId` | 22 位 UUID22 字符串 | 主键，区分大小写。新轮次由状态接口提供备选单号，草稿保留首次使用的编号，本轮补交沿用。同一身份重试同一请求时按原单号、预期修订和清单摘要识别，返回当前已保存的相应结果；陈旧预览须刷新。 |
| `TOP_UNIT`、`APPLICATION_ID` | `String topUnit`、`String applicationId` | 各 32 位以内字符串 | 服务端从有效来源应用取得。按应用实际租户验权，按租户与应用 ID 查本项目历次投稿。 |
| `CREATOR`、`CREATE_TIME` | `String creator`、`Date createTime` | 32 位以内字符串、毫秒精度时间戳 | 本轮首次确认提交的用户及服务端时间。创建时间即本轮申请时间，两列仅在插入时写入。 |
| `LAST_UPDATOR` | `String lastUpdator` | 32 位以内字符串 | 最近一次确认提交材料的项目人员。首次取创建人，换人补交成功后更新为本次提交者。审核 IM 使用该用户代码。 |
| `REVIEWER`、`REVIEW_TIME` | `String reviewer`、`Date reviewTime` | 32 位以内字符串、毫秒精度时间戳 | 最近一次保存审核决定的认证用户和服务端时间，新轮次初始为空。 |
| `REVIEW_COMMENTS` | `String reviewComments` | 可空文本，最多 2,000 字符 | 本轮最新整单审核意见，供项目方查看。审核人可带入并修改当前意见，保存时整体替换。需补证或不采纳时，在意见中注明对应项和原因。 |
| `STATUS_CODE` | `String statusCode` | 16 位以内字符串 | `reviewing` 审核中（含重审），`ready` 决定齐备且有采纳项待发行，`publishing` 正在发行。两种办结结果为 `published`（至少一项已实际发行）和 `no_release`（全单复用或不采纳）。 |
| `REVISION_NO` | `Long revisionNo` | 有符号 64 位整数 | 从 1 开始。保存决定、预留批次或变更状态时，按原修订号作条件更新并递增。 |
| `MANIFEST_REF` | `JSONObject manifestRef` | 字符大文本，JSON 对象 | 冻结清单的私有归档引用，仅含 `kind`、`path`、`sha256`。沿用现有归档器按类型、路径和摘要核验。 |
| `REVIEW_JSON` | `JSONObject reviewJson` | 字符大文本，JSON 对象 | `decisions` 按本轮 `itemId` 保存当前决定、目标或采纳快照。受理发行后在顶层保存一次 `operationId`，供整单回查。 |
| `LAST_UPDATE_TIME` | `Date lastUpdateTime` | 毫秒精度时间戳 | 本行最近变动的服务端时间。提交、保存审核、确认发行和其他实际状态变更时刷新，供维护工作台排序。 |

**字段命名。** `CREATOR/CREATE_TIME` 沿用平台通用创建字段，`TOP_UNIT/APPLICATION_ID` 沿用版本表的应用归属字段，`STATUS_CODE/REVISION_NO` 沿用领域候选表。审核三列与模板表同名。投稿单用 `CREATOR` 保留本轮首次提交者，用平台已有的 `LAST_UPDATOR` 记录最近一次提交材料的人。`LAST_UPDATE_TIME` 表示最近变动，包含审核和发行。[通用创建字段](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/DataCatalog.java) · [版本归属](../../../locode-platform-core/src/main/java/net/locode/platform/application/po/ApplicationVersion.java) · [候选表](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/po/SpecialtyCandidate.java) · [模板申请字段](../../../locode-platform-core/src/main/java/net/locode/platform/template/po/ApplicationTemplate.java)

人员字段存用户代码。沿用平台的 `@DictionaryMap(value = "userCode", fieldName = …)`，为 `creator`、`lastUpdator`、`reviewer` 分别返回展示名 `creatorName`、`lastUpdatorName`、`reviewerName`。申请人一栏使用 `lastUpdator`，记录初次提交者时使用 `creator`。[投稿单 Java 实体](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/po/SpecialtySubmission.java)

**来源身份。** 同一平台库内，`APPLICATION_ID` 是应用表的主键；创建时检查整张表，删除只将 `APP_STATUS` 置为 `F`。正常改名、发布新版、导入工件均沿用原应用，软删除后也不能通过创建接口复用该 ID。因此投稿表和项目列表索引均省去 `SOURCE_PROJECT_IDENTITY`。独立实例可能使用相同应用代码，手工物理清库后也可能重新分配代码。核实归档或 Git 发行来源时，沿用模板已有的应用、租户、`projectIdentity` 和仓库核验，并在冻结清单引用该次已核验发行。项目已软删除时停止其项目端访问。[应用创建、软删除](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationManagerImpl.java) · [按主键查重](../../../locode-platform-core/src/main/java/net/locode/platform/application/dao/ApplicationInfoDao.java) · [模板发行核验](../../../locode-platform-core/src/main/java/net/locode/platform/template/service/impl/TemplateReleaseProof.java)

**大文本映射。** Java 可将两列都表示为 Fastjson2 `JSONObject`。持久化边界负责 JSON 字符串的序列化、解析和对象结构校验，按目标驱动读写字符大文本。条件、分页、排序和索引只使用表头标量字段。平台已有 `ApplicationVersionOperation` 对同类字段采用 Java 对象、MySQL 长文本及 Vastbase PG 文本的先例。[Java 实体](../../../locode-platform-core/src/main/java/net/locode/platform/application/po/ApplicationVersionOperation.java) · [MySQL 基线](../../../locode-background-apis/src/main/resources/db/bootstrap/createTables.sql) · [Vastbase PG 基线](../../../locode-background-apis/src/main/resources/db/bootstrap/createTables-vastbase.sql)

| 目标数据库 | 两个 JSON 对象的建议物理类型 |
| --- | --- |
| MySQL | `LONGTEXT`，字符集使用 `utf8mb4`。多项决定、采纳快照引用和批次定位合计可能超过普通 `TEXT` 的 65,535 字节容量。[MySQL 字符类型](https://dev.mysql.com/doc/refman/8.4/en/string-type-syntax.html) |
| PostgreSQL、海量 Vastbase PG 模式、人大金仓 KingbaseES PG 模式 | `TEXT`。[PostgreSQL 字符类型](https://www.postgresql.org/docs/current/datatype-character.html) · [金仓字符类型](https://help.kingbase.com.cn/v8/development/sql-plsql/sql-quick/datatype.html) |
| Oracle、达梦 DM8 | `CLOB`。[Oracle 字符大对象](https://docs.oracle.com/en/database/oracle/oracle-database/19/adlob/data-interface-for-persistent-LOBs.html) · [达梦数据类型](https://eco.dameng.com/document/dm/zh-cn/sql-dev/dmpl-sql-datatype.html) |

修订号须覆盖 Java `long` 的正值范围，时间精确至毫秒，UUID22 的排序及主键比较须区分大小写。建表、字符绑定、分页与加锁须按目标版本、兼容模式和 JDBC 驱动验证。整条链路还依赖一期五表及其 DAO，目前有 MySQL 原生 JSON 约束、`JSON_EXTRACT` 和 `ON DUPLICATE KEY UPDATE` 等依赖。目标库上线前需一并适配及验证批量发行与回执恢复。投稿表提供三套建表脚本，目标数据库的实测范围见二期实施计划。[一期建表脚本](../../../locode-background-apis/src/main/resources/db/bootstrap/specialty-mysql.sql) · [领域数据访问](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/dao/SpecialtyCatalogDao.java)

| 键 | 索引列（按顺序） | 查询 |
| --- | --- | --- |
| `PRIMARY KEY` | `SUBMISSION_ID` | 项目人员查看本项目申请，领域审核人打开指定单。单号仅用于定位，服务另行验权。 |
| `idx_sp_submission_queue` | `STATUS_CODE, LAST_UPDATE_TIME DESC, SUBMISSION_ID ASC` | 工作台默认查看待审核状态，可按状态和最近更新时间区间分页。 |
| `idx_sp_submission_project` | `TOP_UNIT, APPLICATION_ID, CREATE_TIME DESC, SUBMISSION_ID ASC` | 按来源项目查询历次申请，最新创建的轮次排在最前。服务端从当前应用解析查询范围。 |

领域工作台按最后更新时间倒序，项目页按本轮申请时间（`CREATE_TIME`）倒序，同一时刻均按单号升序，列表只取表头字段。发布页按表头状态判断在办申请和最近已通过申请。只有整单办结且至少一项有已确认的发行回执时才写入 `published`；无实际发行的更新单不会覆盖此前已通过单。打开详情时才读审核 JSON 和清单。公开知识搜索继续查询现有 Elasticsearch 索引。

#### 逐项决定、私有归档和批次回执

**提交时冻结材料。** 原件由项目保管。每次确认补交冻结该次预览，并在原行按修订号替换当前清单引用和编辑人员，刷新最后更新时间。该行的创建人及创建时间保留。公开许可和补充说明未变时保留未变项的决定，变更整单公开范围后全部重新审核。发生实质变化的待发项重新审核，移除补交时已删的项。发行过程中锁定已核准清单。服务将每项来源路径或附件名、锚点和摘录、公开许可、拟公开文字及查重基线写入现有私有卷，清单以 `itemId` 引用这些对象。对象沿用 `objects/<hh>/<hh>/<sha256>.json`，先写入并校验，再把清单引用存入 SQL。审核修订后的拟公开全文另存获准快照。保存审核决定时同时刷新表头审核信息，内容未变的材料复用原归档。[私有卷目录](domain-knowledge-storage.md#2-部署位置与目录约定)

**审核时保存决定。** 参照模板表，最近审核人、时间和意见保存在表头。每次具名保存审核，原子更新本次处理的项和整单最新审核信息；再次提交材料只更新申请信息。下一位审核人可以接手，沿用或修订本轮当前意见，保存后取代前一份。项目详情展示各项当前决定和最近一份整单意见。需要项目方补证时，在当前意见中标明项号和缺少的依据，该项保持待审。项目方按原单号补交后继续审核。不采纳的项在整单当前意见中说明原因。各项只保存业务决定；发行操作者、时间和结果仍由原批次回执记录。

逐项审核决定写入 `REVIEW_JSON`。决定必须对应冻结清单中的项号，尚无决定表示待审。全部决定齐备后才可发布。各决定另存以下数据。

| `decision` | 逐项保存的数据 |
| --- | --- |
| `add` 新增 | `approvedRef` 指向审核确认的私有快照，内含分配的全局 ID、公开内容、业务摘要和许可依据。 |
| `revise` 修订 | 同样使用 `approvedRef`，快照另含目标版本引用及基线摘要，可核对获准修改的差异。 |
| `reuse` 复用 | `targetRef` 和 `baseHash` 记录审核时确认的现行条目版本及其内容摘要。 |
| `reject` 不采纳 | 记录本项不采纳的决定；具体理由写入整单当前审核意见并指明项号。 |

以下示例中，审核人决定复用第 3 项，清单中的其余项仍待审核。

```json
{
  "decisions": {
    "item-003": {
      "decision": "reuse",
      "targetRef": "approval.amount-boundary@1.0.0",
      "baseHash": "8af671846a38ac45b9f891831528a6986a9827f510d8d693d667cc3b6d1e5c21"
    }
  }
}
```

单内决定与整单状态在同一事务中更新。修订号冲突时重新读取原单后保存。全部决定齐备且零采纳时直接办结。

**发行时连接已有回执。** 后端从本单全部获准快照构造一次发行请求。操作号和候选清单由既有发行机制保存，审核信息保留在投稿单。一次发行中每个全局 ID 只写一次。

按 `operationId` 查 `F_SPECIALTY_OPERATION` 可获得该次发行的操作状态和完整回执定位。对应的 `F_SPECIALTY_RELEASE` 记录确认状态、变更清单和 Git 提交。服务中断后按原操作号核对并续办。项目页校验来源项目权限后展示本单的发行结果。[批量发行与恢复](catalog-persistence-design.md#批量清单与逐条候选的成本比较) · [回执权限](operations.md#回查写入结果)

容量按审核轮次估算。同一轮补交三次、换两人审核，投稿表仍只有一行。该轮通过后申请更新并确认提交，才增加第二行。首轮投稿 20 项，若 5 项新增、3 项修订可合成一批，其余复用或不采纳，投稿表增加 1 行，发行表增加 1 行，批量发布产生 1 份操作回执。现有 `F_SPECIALTY_CANDIDATE` 只衔接采纳项，`F_SPECIALTY_ENTRY` 新增 5 个头、更新 3 个头，`F_SPECIALTY_CONTROL` 沿用现有发行和索引进度。公开 Git 和 ES 只接收获准发布的知识及相应公开信息。投稿单正文、审核理由和原始回执留在各自的私有存储中。

## 4. AI 辅助整编、发行和项目申请

一期由维护者选定材料、关联条目和候选基线。外部 Agent 通过 MCP 读取获准由该环境处理的证据和候选。AI 对每条建议给出“新增、合并、修订、建立关联或保持分开”、目标条目及版本、逐段差异、对应原文、建议标签和可疑冲突。编辑可接受部分、修改、驳回或拆出多个候选。不同辖区、生效日或来源层级的规定如有差异，保留并列适用条件，由维护者核对。未核实的内容保留待决标识，不能作为已生效制度发布。

```mermaid
flowchart LR
  A["网页或维护 MCP 编修候选"] -->|直接发布| E["公开发行"]
  M["发送整理请求、文件引用或附件"] --> S["ShenBi 按消息选用整理 Skill"]
  S --> B["项目草稿（浏览器）"]
  B -->|勾选并确认提交| P["正式投稿单与私有清单"]
  P --> D["system 维护者逐条审核"]
  D -->|新增、修订| R["整单采纳项批量发行"]
  R --> E
  D -->|复用、不采纳| Q["项目可查看各项结果"]
  R -->|发行回执| Q
  E --> F["公开检索与精读"]
  F -->|用户要求或同意查阅| G["ShenBi 为项目工件提供依据"]
```

一期现行版本支持维护者从网页或获委托的 MCP 创建候选。维护者核对公开许可后选择删除或直接发布。发布校验当前修订、内容摘要、来源和目标基线，再安装可公开的条目、标签及来源卡。二期由前述任一 `system` 维护角色具名审核项目投稿。相同 ID 与相同版本的不同内容拒绝覆盖。纠错形成新版本，撤回即时停止新检索及直接回读，不能由重放原发布或恢复旧索引重新上线。二期在用户已要求或同意本次检索的任务中，ShenBi 采用先前引用的知识前按 ID 重新读取。若版本或摘要变化，重新核对适用条件和依据。项目文档可保留当时的采用记录。曾经公开分发的副本依其既有范围处理。高度紧急的来源撤回允许维护人员先停供，再确认并发行新版本。

## 5. 前后端与持久化安排

| 代码位置 | 职责 |
| --- | --- |
| [门户功能包](../../../locode-www/specialty/src/main.tsx) | `locode-www/specialty/` 包含公共页面 `catalog.tsx`、维护工作台 `maintenance.tsx` 和候选编辑器 `candidate-editor.tsx`。 |
| [门户适配](../../../locode-www/apps/documents/homepage/specialty-host.ts) · [Shell 入口](../../../locode-www/apps/locode-shell/src/entry.ts) · [Preview 入口](../../../locode-www/apps/preview/src/entry.ts) | 两个 Web 宿主按相同路由加载功能包，注入已有登录和同源 Java 请求客户端。 |
| [Java 控制器](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/controller/SpecialtyController.java) · [治理服务](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/SpecialtyManagerImpl.java) | `locode-platform-core` 的 `net.locode.platform.specialty` 由现有 8080 服务装配，以单一治理流程处理人工来源、标签、候选编修与删除、直接发布和撤回。 |
| [关系模式](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/SpecialtyRelationalManagerImpl.java) · [Git 发行](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/store/SpecialtyCatalogGit.java) · [检索服务](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/search/SpecialtySearchManagerImpl.java) | SQL 控制发行与当前目录，私有归档保存候选修订、证据和结果快照。Git 在一个稳定文件上保留变更历史，ES 为每个当前公开 ID 建立一份检索文档。 |
| [外部工具](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/specialtyTools.ts) · [公开 MCP 包](../../../locode-www/packages/locode-mcp/README.md) | 既有 Locode stdio MCP 按服务端授权提供领域工具，调用同一 Java Manager。 |
| [输入与工作台](../../../locode-www/packages/editor-plugins/app-settings/src/KnowledgeSubmissionWorkbench.tsx) · [整理 Skill](../../../locode-www/skills/locode-domain-knowledge-curation/SKILL.md) | 页面向通用输入框添加任务说明和文件引用，助手按用户发送的要求选用 Skill，整理结果按项目写回浏览器草稿。 |
| [项目申请](../../../locode-www/packages/editor-plugins/app-settings/src/ProjectKnowledgeSubmission.tsx) · [投稿与审核服务](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/SpecialtySubmissionManagerImpl.java) | 项目确认提交后保存一轮审核及其私有清单，领域维护者逐项确认，采纳项复用批量发行与回执。 |

Java 以五表和独立归档处理网页、MCP 的写入与回执。发行记录固定目标 Git 提交，服务核对该提交已进入知识仓主分支，SQL 确认后对外生效，后台追平搜索水位。本机按当前结构切换的结果见[试点切换记录](../process/current-catalog-cutover-20261126.md)，目标机尚待完成[放行验收](../process/domain-knowledge-roadmap.md#一期遗留与放行条件)。[详细设计](catalog-persistence-design.md) · [存储方案](domain-knowledge-storage.md)

## 6. HTTP 与 MCP 合同

一期控制器通过 `GET /specialty/capabilities` 读取可用操作，其余动作使用 `POST /specialty/{action}`。本地门户请求 `/apis/locode/specialty/{action}`，经现有代理到 8080 的 `/apis/specialty/{action}`。响应沿用平台的 `{code,message,data}`。Web 从 `capabilities` 获取当前会话的可用操作。外部客户端通过既有 Locode stdio MCP 的 `tools/list` 查看获授权工具。下表列出当前实现的动作后缀，网页操作范围见前文三种入口。外部工具的完整名称以 `mcp__locode_domain_knowledge__` 开头。[HTTP 入口](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/controller/SpecialtyController.java) · [MCP 工具合同](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/specialtyTools.ts)

| 动作 | 调用方和效果 |
| --- | --- |
| `facets`、`search`、`read` | 门户和外部客户端获取当前公开分类和检索结果，调用 `read({entryId})` 读取当前发布的条目及其来源卡。响应含当次版本、内容摘要及可用的 GitLab 文件历史地址 `historyUrl`。 |
| `source_register`、`candidate_create`、`candidate_update` | 领域编辑登记已获准的资料，创建或更新带证据的候选。逐条建议记录修改字段、来源卡和锚点、改动及理由。标签名称和别名可作为候选的 `tagDefinitions` 一并发行。 |
| `candidate_list` | 分页查询获准查看的知识维护记录摘要，支持状态与最近更新时间筛选。 |
| `candidate_read`、`merge_preview` | 按 `candidateId` 读取候选快照、证据与修订。只有草稿可用 `merge_preview` 核对相对当前发布基线的差异。基线已更新时返回冲突，维护者可调整或删除草稿。已发布候选的 `isCurrent` 表示它是否为本条目的当前公开版本。MCP 只可获取已明确允许外部 Agent 处理的材料。 |
| `candidate_delete` | 具名 Web 维护者或获得 `editor` 委托的 MCP 删除未发布候选。按 `candidateId` 和 `expectedRevision` 核对目标，同时提供 `operationId`。 |
| `release_publish` | 具名 Web 维护者或获得 `publisher` 委托的 MCP 直接发布。两者提交 `candidateId`、`expectedRevision` 和 `contentHash`，并提供 `operationId`。Java 统一校验当前修订、内容和发布基线。 |
| `entry_metadata_publish` | 具名 Web 维护者从最新详情快速编辑分类。请求提交版本引用 `ref`、原摘要 `expectedHash`、`tags`、可清空的 `customerContext` 和 `sourceRegion`、可选的新标签定义及 `operationId`。Java 复用已有证据及同一发行流程，生成后继版本。 |
| `release_publish_batch` | 获得发布权限的领域 MCP 提交一个操作号及有序候选列表。逐项核对修订、摘要、外部许可和基线，任一冲突时整批保留草稿。成功后每项可独立读取，整批共用一个提交和一份回执。 |
| `entry_source_region_publish` | 具备编辑与发布权限的维护者按 `entries[{ref,expectedHash}]`、`sourceRegion` 和 `operationId` 批量补录同一地区，每批最多 100 条。整批核对基准版本后，以一次发行提交后继版本，回执包含各版本的引用和摘要。 |
| `operation_read` | 原操作者仍有相应动作权限时可传 `operationId` 回查已完成写入的结果。待确认发行和 `release_publish_batch` 的全部回执只供原渠道查询。外部 Agent 还须满足材料许可。[回查写入结果](operations.md#回查写入结果) |
| `release_withdraw` | 网页专属。维护者指定当前发布版本的 `ref`、预期摘要、撤回理由和操作标识。成功后该条目离开公开目录。 |
| `entry_delete` | 网页维护工作台按 `ref`、`expectedHash` 和 `operationId` 删除当前或最后撤回的知识及关联候选。同号重试返回原结果。 |

`candidate_list` 的参数均可选。省略 `status` 查全部，传 `draft`、`published` 或 `withdrawn` 分别查未发布、已发布或已撤回的记录。网页默认查 `draft`。项目贡献申请进入独立的“项目投稿”审核列表。

`updatedFrom`、`updatedBefore` 接受 Unix 毫秒时间戳，包含起点，截止点除外。网页按浏览器本地时区将所选开始日和结束日的次日换算为零点。Java 先限定可见记录，再筛选、排序和分页。默认 `offset=0`、`limit=30`，每次最多取 200 条。响应包含 `items`、`total`、`offset`、`limit`。每项提供 `candidateId`、`revision`、`status`、`updatedAt` 和 `entry` 的标识、版本、标题。按最近更新在前、同一时间按 `candidateId` 升序排列。无法确认更新时刻的历史记录返回 `updatedAt: null`，仍可通过无日期条件的列表查阅。详情和差异按需另取。

领域中心向导通过同一个 `@locode2/mcp` 包建立 `locode-specialty` 连接，使用领域专用 `locode:specialty` PAT。Java 每次核对持有人在 `system` 的当前角色，编修受限资料还须满足外部 Agent 处理许可。运维也可给 `locode:mcp` 项目 PAT 按 `tokenId` 显式委托 `editor` 或 `publisher`。[外部 Agent 配置](operations.md#外部-agent-使用)

二期项目材料通过私有投稿单审核，只有采纳项可由服务端交给批量发行流程。ShenBi 在项目中消费已发布的知识。[全局授权实现](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/SpecialtyAccessPolicy.java) · [令牌路由控制](../../../locode-platform-core/src/main/java/net/locode/platform/framework/filter/McpAccessTokenAuthenticationFilter.java)

## 7. 第二期 ShenBi 如何生成三类项目产物

Max 与 Mini 默认使用项目已有资料。只有用户明确要求检索领域中心，或接受了针对本次任务的提示，才调用公开 `search`、`read({entryId})`。生成需求文档、本体模型或逻辑表设计时，可提示“是否检索领域中心的知识作为参考？”。用户已明确要求时直接检索；拒绝或未回应时继续按项目资料生成。一次同意仅用于当前任务，先前会话中的引用不会自动触发下一次检索。

用户选择在本次任务中使用领域知识后，按任务的业务主题查询，可用行业、生成目标、业务日期缩小范围；来源地区只说明从哪里取得材料，实际辖区以正文及依据为准。核对所读版本的条件、例外和公开来源锚点，在已有需求或设计说明中留下条目引用、内容摘要和采用理由。已发布的领域知识允许任何人匿名检索、按稳定 ID 阅读正文和公开来源。ShenBi 询问用户是否希望在本次任务中使用领域知识。写入项目工件时，项目工具按目标应用的编辑权限保存草稿。对目标应用的读取、写文件、发布和物理建表仍按原生项目和数据库权限执行。找不到匹配、证据相冲突或规则参数缺失时，在生成前提出具体待决问题。条目中的示例、流程 ID、测试单价和阈值均须按目标场景重新确认。

| 目标产物 | ShenBi 的操作与验收结果 |
| --- | --- |
| 需求文档 | 从“按金额分级审批”条目提出金额口径、币种、边界比较符、审批角色等问题。形成包含业务规则、反例、待决项和固定引用的需求章节，沿 workspace 原生修订保存和回读。 |
| 本体模型 | 将目标项目需求中已确认的申请、明细、办理角色、状态和条件映射到 `.ontology.json`。先读真实项目本体，再提议复用或新增对象及关系，`requirementRef` 指向目标项目真实需求章节及其校验值。 |
| 数据库表结构 | 金额边界方法提示核对币种、最小金额单位、精度及比较符。申请头与明细的主从关系、字段和索引须另有项目需求或本体依据。核对目标项目已有表与实际数据库方言，生成 `tableDesign` 草稿并走原生校验和差异预览。创建或迁移物理表仍须另行讨论用途、必要性、替代并取得用户决定。一期领域知识库不涉及项目物理建表。 |

二期接入应支持不同项目各自采用同一公开知识版本，按项目实际规则生成三类可回读草稿。比较符、阈值或审批人未经项目确认时应保留为待决项。[本体引用 Schema](../../../locode-www/packages/schema/contracts/ontology/ontology-schema-v1.json) · [研发工件合同](../../shenbi/Description/artifact-lifecycle.md) · [ER 与表设计指南](../../app-development/database.md)
