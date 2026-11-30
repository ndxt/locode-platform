# 全局领域知识的数据结构

一条领域知识回答一个可以独立引用的问题。比如“金额分级审批怎样验收”可以形成公开条目，具体单位的金额阈值由采用该条目的项目决定。网页、MCP 和 ShenBi 使用稳定的 `entryId` 读取当前公开知识。每次采用可在项目工件中记录返回的版本、内容摘要与依据。变更原因可查 Git 文件历史。[领域知识成条标准](authoring-standard.md) · [存储方案](domain-knowledge-storage.md)

## 1. 对象、身份与可见范围

| 对象和身份 | 内容与关系 | 可访问者 |
| --- | --- | --- |
| 私有来源（`sourceId`） | 维护端按出处定位、使用许可、可供外部 Agent 使用的标记和可选摘录计算稳定标识。 | 维护者按材料许可读取，外部 Agent 仅能读取明确获准由其处理的证据。 |
| 候选及修订（`candidateId`、`revision`） | 一个候选保存一条拟公开知识及其版本，关联一份私有来源记录和一张或多张公开来源卡。一份来源记录可支持多个候选。保留基线、拟公开差异和修改建议。 | 受权维护人员。已获准用于相应模型的摘录才可交给 AI。 |
| 发行操作回执 | 具名 Web 或已委托 MCP 发行绑定确切候选修订、目标基线和公开对象摘要。操作号可用于回查该次发行的结果。 | 具备相应操作权限的原调用身份，依材料外部处理许可回读。 |
| 公开来源卡（`sourceId@version`） | 给读者看“这条知识有什么依据”。一个卡版本可供多个条目引用，至少有一个可核验的公开定位。内部资料可由获准发布的案例摘要提供定位。卡的公开定位与用于审核的私有摘录分别存放。 | 已发布卡面向所有读者。项目侧材料沿原有权限读取。 |
| 知识条目及版本（`entryId@version`） | 一个全局稳定 ID 对应多版内容，每个发布版本至少引用一张固定版本的来源卡。一个版本可指向其他条目版本，可用于多类项目工件。 | 公开接口只供应每个条目的当前发布版。ShenBi 与匿名读者使用同一公开接口。 |
| 标签词表及发行清单（`releaseId`） | 标签定义由多条知识共享。Git 根目录的 `release.json` 只记本批发布或撤回的顺序、动作、条目版本引用及业务摘要。来源卡与词表可从该次发行提交读取。 | 公开界面提供获准的分类与知识信息。控制状态和具名操作回执由维护服务保管。 |
| 项目整理草稿（`applicationId`） | 同一浏览器内每个项目使用一份 IndexedDB 草稿，保存草稿项、勾选状态、申请信息及无成条说明。草稿项以 `itemId` 标识。 | 项目整理页和申请对话框共用该项目草稿。 |
| 项目投稿单（`submissionId`） | `F_SPECIALTY_SUBMISSION` 每个审核轮次一行，`MANIFEST_REF` 指向私有投稿清单，`REVIEW_JSON` 记录逐项审核决定和发行操作号。同轮补交更新原单，已发行后的更新申请另建一单。 | 有权限的项目成员查看本项目申请，`system` 三类维护角色审核。 |
| 项目采用记录 | 目标项目在需求或设计工件中记录采用的引用、摘要、适配决定及项目参数。本体通过原生 `requirementRef` 关联该需求，表设计沿项目工件流程生成。 | 目标项目的文档与工件权限。 |

公开条目和来源卡分别分配全局稳定 ID，改标题、重分类、增加别名都沿用原 ID。内容变更使用新的三段数字版本，例如 `1.1.0`。公开引用不编码租户、项目、私有文件 ID、目录路径或项目工件名。拆分一个问题为两个问题时，为新的独立条目分配 ID，记录与原条目的版本关系。

## 2. 公开条目的字段

MCP 和 Web 以 `read({entryId})` 读取当前条目，返回 `ref`、`contentHash`、`entry` 和随发行提供的公开来源卡。配置 GitLab 时，`historyUrl` 指向该条目文件的变更记录。`ref` 由正文中的 ID 与版本拼成，`contentHash` 是规范公开对象的 SHA-256。下表描述首版 `entry`。保存候选时校验必填字段。[数据校验实现](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/SpecialtyContent.java)

| 字段 | 类型、要求 | 含义 |
| --- | --- | --- |
| `schemaVersion`、`entryId`、`version` | 必填字符串 | 结构版本、全局条目标识和该条目的内容版本。首版结构值为 `"1"`。 |
| `kind`、`title`、`summary`、`bodyMarkdown` | 必填非空字符串 | 表达类型、读者标题、检索摘要和核准正文。正文可分段，供精读时呈现业务条件、结论和例外。 |
| `aliases`、`tags` | 字符串数组与对象，必填 | 别名可空。`tags.industry[]` 与 `tags.business[]` 各至少一个稳定词表 ID，每个维度可多选。条目保存 ID，界面据词表显示“政务”“物资领用”等名称。 |
| `customerContext` | 可选对象 | 案例客户的组织类型、企业所有制和企业规模。维护人员按可核实依据填写。 |
| `sourceRegion` | 可选字符串 | 来源的省级行政区或省／市，例如 `江苏省` 或 `江苏省/南京市`。合成示例或来源地区不明时可省略。 |
| `applicability` | 必填对象 | `conditions[]`、`exceptions[]` 表示核对过的业务条件与例外，`validity` 表达适用期。 |
| `details` | 必填对象，随 `kind` 校验 | 保存可供机器使用的核心内容，见下表。示例和参数必须能从正文及来源解释。 |
| `generationTargets`、`generationGuidance` | 必填非空枚举数组与对象 | 目标可为 `requirement`、`ontology`、`table-design`。每个选定目标在 `generationGuidance` 中有同名的非空说明，写清能从本条目推导什么、哪些值要由项目补充。 |
| `sourceRefs[]` | 必填非空对象数组 | 输入提供公开卡的 `ref` 和 `anchor`，可附 `contentHash`。服务在规范化时计算卡摘要，校验输入中已有的摘要，并将其写入条目。锚点在该版卡内唯一。新建和修订时，每处引用还需有 `role`、`claim`、`subjects[]`、`validity`、`supports[]`。同一来源锚点可以针对不同结论或对象分别记录。 |
| `relations[]`、`openQuestions[]` | 必填数组，可空 | 关系元素为 `{type,ref}`，记录建立关系时的目标版本。详情页按目标条目的稳定 ID 打开其当前正文。未决问题以字符串列出，供采用项目澄清。 |

`kind` 描述条目表达的知识。证据出自法律法规、政策、标准、项目经验或合成示例，由来源卡的 `sourceKind` 单独表达。一条业务规则可能同时有正式制度与项目样本支撑，适用范围及其证据要逐项核对。

| `kind` | `details` 的必要结构 | 使用举例 |
| --- | --- | --- |
| `term` 术语 | `definition` 定义，`distinctions[]` 近义或易混概念，可空 | 区分申请人与领用人。 |
| `business-rule` 业务规则 | `when` 触发条件与 `consequence` 业务结果。引用数量或金额时明确单位与比较边界。 | 金额越过已确认阈值时进入二级审批。 |
| `business-pattern` 业务模式 | `steps[]` 有序业务步骤，分别说明参与角色、动作与结果 | 描述申请、受理、复核过程。 |
| `ontology-fragment` 参考本体 | `elements[]` 定义局部语义键、名称、类型，`links[]` 用局部键表达关系与基数 | 推荐“申请、办理人、审批动作”及其关系，目标项目再做真实绑定。 |
| `table-pattern` 逻辑表模式 | `entities[]` 定义实体、逻辑键、列及约束，`relationships[]` 引用本片段的实体键和关联列 | 表达金额和币种的字段组合、精度来源及可空条件。 |
| `acceptance-method` 验收方法 | `cases[]` 至少一项。每项含 `given` 输入或前置条件、`expect` 应核对的现象 | 在阈值两侧与边界分别验证审批路径。 |

标签检索在同一维度内取并集，各维度间取交集。跨行业条目可使用经确认的“通用”标签。保存候选时校验行业与业务标签。区域与时效可作为筛选项和读者标签显示，机器按 `applicability` 内的结构判定。

- 客户背景的 `organizationType` 可取 `government`（政府机关）、`public-institution`（事业单位）、`enterprise`（企业）或 `other`（其他）。只有企业可以选填 `ownership` 和 `size`。`ownership` 可取 `state-owned`（国有）、`private`（民营）和 `other`（其他），`size` 可取 `large`（大型企业）和 `sme`（中小企业）。资料不足时省略对应信息。客户背景支持筛选，条目的业务适用性仍由 `applicability` 表达。
- 来源地区按项目或资料的实际地区填写。省级筛选同时命中省级和该省的城市条目，城市筛选命中对应的省／市组合。来源地区用于查找依据，业务人员结合原文判断采用条件。
- `validity.mode=period` 时，`from` 必填、`until` 可省略。按业务当地日历的 `YYYY-MM-DD` 判断，起日含、止日不含，原文写明包含最后一日时在录入时转换。仅在已核实当前依据未规定终止日时省略 `until`。应有起止日期而尚未核实的记 `unknown`。经验方法没有法定起止日记 `reference`。已知将来生效、已失效、有效等显示值根据查询日期计算。
- `relations[].type` 可取 `uses`、`refines`、`exception-to`、`supersedes`、`conflicts-with`。新建关系或变更类型、目标时，保存候选和发布都核对目标当前公开的完整引用。修订条目时，原样继承的 `{type,ref}` 可保留建立关系时的版本。详情仍按目标 ID 打开当前正文。目标已撤回时，后继修订须移除该关系或改为有效目标。
- 词表保存 `dimension`、`tagId`、`label`和别名。改名保留原 ID。当前词表可解析新旧检索词，复核历史发行的显示名使用当时的词表快照。

### 按项目设计问题采用一处引用

`claim` 写该处能证明的具体结论，`supports` 用非空 JSON Pointer 数组定位条目内的字段，如 `/details/consequence`、`/applicability/validity`。空字符串指向整个条目，仅在该依据支持全条时使用。`subjects` 至少列一项原文能够确认的业务对象。`validity` 使用上文的区间、参考或日期待核三种语义。某份标准的公布日、整份文件的实施日、一个对象开始执行某条款的日期，应按原文分别核定。

| 引用用途 | 设计材料怎样采用 |
| --- | --- |
| `primary` | 此处原文直接证明所写结论。例如按对象、业务日期和条款核准后，作为需求约束或本体关系的依据。 |
| `transition` | 此处据以确认换版、延期或分期节点。可用于设计生效条件，提取实体属性或校验规则时再查对应主依据。 |
| `context` | 此处提供解释或案例背景。项目须自行确认的字段、阈值或接口配置保留在采用说明中。 |

发现模式（默认）优先展示同时满足指定来源、对象和日期等条件的依据，并提供同一标准其他年份或待核引用供项目选择。严格模式（`sourceMatchMode:"strict"`）按编号或卡版本加日期查询时，默认要求直接依据。检索返回的 `matchedSourceRefs` 标出命中的具体引用，采用前按稳定 ID 精读并核对锚点。已发行的旧版保留原有字段与摘要。旧引用缺少时效标注时，只能引用其已知版次及条目级时间说明。

## 3. 公开来源卡与条目样例

下列两份 JSON 是可以分别验证摘要的示意。公开来源卡只展示获准的匿名案例说明。公开卡的必填字段为结构版本、卡 ID、版本、来源类别、公开标题和至少一个带唯一锚点的定位。`sourceKind` 可取 `legislation`（法律法规）、`policy`（政策）、`standard`（标准）、`project-experience`（项目经验）、`synthetic-example`（合成示例）。法规、政策或标准的卡还应给出发行机关、文号或正式版本标识、公布日期以及可公开的官方出处和具体条款。正式无文号的法规或政策在核对发布原件后填写 `documentNumberStatus:"unnumbered"`，省略 `documentNumber`，仍须填写 `issuer`、`title`、`publishedOn`、`officialUrl` 和至少一个锚点。有编号的文件填写真实编号，标准须有标准号。经验卡以已获准公开的摘要和锚点说明样本范围。

```json
{
  "schemaVersion": "1",
  "sourceId": "case.approval-boundary",
  "version": "1.0.0",
  "sourceKind": "project-experience",
  "title": "经授权整理的办公领用审批案例",
  "anchors": [
    {
      "id": "boundary-tests",
      "locator": "公开案例摘要，第1段",
      "text": "一组审批规则变更样本验证了阈值下方、恰等阈值和阈值上方三种情形，并在超额单继续审批时核对中间状态。"
    }
  ]
}
```

下例按精读响应的结构列出示例条目及其摘要。案例只支持核对边界的验收方法，目标项目自行确定金额阈值、比较符和办理人。

```json
{
  "ref": "approval.amount-boundary@1.0.0",
  "contentHash": "2eb3af6628e6d5e9a827fc3d75d1601b605ce489d2e411417263c6a2e2bb1772",
  "entry": {
    "schemaVersion": "1",
    "entryId": "approval.amount-boundary",
    "version": "1.0.0",
    "kind": "acceptance-method",
    "title": "按金额分级审批的验收方法",
    "aliases": ["金额审批边界"],
    "summary": "在金额阈值两侧与等值处各验证一笔业务，并核对办理中的状态。",
    "bodyMarkdown": "确认计价单位、阈值 T 和比较符。按系统支持的最小金额单位 δ，分别办理 T−δ、T、T+δ 三笔测试单。有后续审批时，再按同一单据标识核验中间状态与终态。",
    "tags": {
      "industry": ["government", "office"],
      "business": ["graded-approval", "material-requisition", "rule-change"]
    },
    "applicability": {
      "conditions": ["目标业务已确认按金额分级审批"],
      "exceptions": ["按数量分级的规则需另行核对"],
      "validity": {"mode": "reference"}
    },
    "details": {
      "cases": [
        {"given": "金额为 T−δ", "expect": "核对是否进入约定审批路径"},
        {"given": "金额为 T", "expect": "按已确认比较符核对等值归属"},
        {"given": "金额为 T+δ", "expect": "核对超额路径，发生后续审批时分别核验中间状态与终态"}
      ]
    },
    "generationTargets": ["ontology", "requirement", "table-design"],
    "generationGuidance": {
      "requirement": "记录比较符、金额单位与三笔边界用例。",
      "ontology": "将已确认的金额口径及审批条件映射到目标模型的属性和规则。",
      "table-design": "核对金额精度、币种与项目既有字段。表间主从关系需另有依据。"
    },
    "sourceRefs": [{
      "ref": "case.approval-boundary@1.0.0",
      "contentHash": "e7acd3df4df66f695d3ec9f664a76c2fd71db399bd2899b802e7ec553ac72613",
      "anchor": "boundary-tests",
      "supports": ["/details/cases"],
      "claim": "按已确认的金额口径验证阈值两侧和等值，并核对超额单的中间状态与终态。",
      "role": "primary",
      "subjects": ["按金额分级的审批单"],
      "validity": {"mode": "reference"}
    }],
    "relations": [],
    "openQuestions": ["本项目采用什么阈值和比较符，等于阈值时由谁办理？"]
  }
}
```

**摘要边界。** 发行的 Markdown 文件先用两行 `---` 围住单行 JSON 元数据，再写正文。元数据含 `entry` 中除 `bodyMarkdown` 外的字段，读取时将正文还原为该字段。Java 将正文换行统一为 LF，将 `tags` 各维度及 `generationTargets` 去重排序。平台的 `PublicationDigest` 递归排序对象键、保留数组顺序、对数值去掉末尾零，使用保留空值的 Fastjson2 将结果序列化，再对 UTF-8 字节取 SHA-256。条目摘要计算包含所引用来源卡的版本、摘要和锚点。发行记录、动态显示标签和 HTTP 包装位于条目外。相同条目始终写入同一个分桶文件，Git 提交保存逐次内容。SQL 发行行记录该批清单的字节摘要。[平台摘要实现](../../../locode-platform-core/src/main/java/net/locode/platform/framework/common/PublicationDigest.java) · [发行文件生成](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/store/SpecialtyCatalogFiles.java)

## 4. 如何从项目投稿核对出处

申请对话框只提交用户勾选的草稿项。后端冻结该轮所属的应用发行版本、提交 ID 和发行摘要，以及每个送审项的准确内容。工作区文件经普通 `@文件路径` 引用，上传附件使用助手的附件入口。服务端保存申请人提交的定位和摘录，不会按附件名或路径去读取或复制原件。[投稿清单和证据实现](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/SpecialtySubmissionItems.java)

| 从哪里看 | 保存并核对什么 |
| --- | --- |
| 项目侧或维护工作台的投稿详情 | `itemId` 是本申请内的稳定标识。私有 `artifactRef` 为材料路径或附件名，`anchor` 定位到条款、字段、行或段落，`excerpt` 留存支持判断的原文，`permission` 说明处理范围，`rationale` 说明检索结果与建议理由。原始文件由提交一方或原系统保存。 |
| 待审核的拟公开正文和来源 | `proposal` 为 `add`、`revise` 或 `reuse`。修订和复用同时提供 `targetRef` 与 `baseHash`。审核人逐项核对拟公开的 `entry` 与 `sources`，可以选择新增、修订、复用或不采纳，也可附意见留待补充。 |
| 公开条目详情与发行回执 | 发行时仅写入采纳的新增或修订。读者沿 `entry.sourceRefs[].ref`、`contentHash`、`anchor` 核对一张具体版本的公开来源卡，例如 `case.approval-boundary@1.0.0#boundary-tests`。本轮实际发行的条目共用一份批量回执。 |

**公开可用性与业务适用性分别判断。** 维护工作台使用草稿、已发布、已撤回三种状态。维护人员可以编辑、删除或直接发布草稿。撤回当前条目后，公开检索和精读随之停止供应。当前公开的正文可能描述特定辖区或过去一段业务期间的规则。精确判定某日的来源时，条目与同一处引用的适用期必须同时覆盖该日。发现模式也可以提供其他时段的条目作参考。来源卡改版时，当前正文继续使用其引用的证据版次。若原卡失去公开许可，须撤回受影响的当前条目，再按获准的替代证据整理并发行修订版。

Java 从 ES 检索当前条目，精读时按 SQL 当前记录读取经确认的 Git 正文及其来源卡。若条目已撤回，即使此前取得过搜索结果，精读也无法取得正文。ShenBi 采用条目时，可将引用、依据和适配决定记入目标项目工件，沿原生本体与表设计合同核对草稿。[本体合同](../../ontology/Description/contracts.md) · [表设计合同](../../resource/Description/contracts.md)

**精读验证。** 从匿名门户和外部 MCP 按同一 ID 精读，比较实际返回的版本与条目、来源卡摘要。来源卡修改后形成新版本，当前正文仍按其固定来源引用核对证据。词表当前显示名的变化不会改变已发布条目的摘要。项目成员按资料来源检索，使用已核验的适用期与业务条件。缺少当地制度依据时提出澄清，版本撤回后停止供应。
