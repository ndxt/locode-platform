# 模块导入阻塞全路径评审清单

> 角色说明：本文保留2026-10-28评审现场的角色名称；现行manager/member角色及成员维护策略以[平台权限合同](../../platform/Description/permission-model.md#项目与工作组角色)为准。

> 过程记录：本文完整保留 65 项评审的现场基线、用户决定、源码证据与阶段结论。表内“当前阻塞原因”“建议”“尚未实现”等内容反映评审时点，不作为现行行为或已通过验收的独立证明。现行概念与边界见[项目版本与内容交换](../Description/workspace-exchange.md)，身份与引用规则见[引用映射合同](../Description/reference-mapping.md)，会话、处理出口和执行规则见[操作合同](../Description/operation-contract.md)。

评审日期：2026-10-28。状态：**已确认、整改已部署，本次全量验收通过**。用户明确调整 B09、B11、C03、C04、C11，其余项目按建议实施；原暂停要求已解除。专项回归和TestOnt02 → TestImport01实际FULL结果见[验证记录](version-validation-records.md)，不把一次实测扩成所有组合均已实测。

本清单的“当前阻塞原因”列保留评审时的源码与现场基线，“处理出口”列记录已批准的目标行为，不代表每项均已完成测试和部署。相同根因产生的连带诊断合并说明，不把每条红色提示都算成独立问题。代码、接口、文档和测试一并整改，不保留旧版本兼容分支。后续新增应用/控制数据库表必须先讨论用途、必要性和替代方案，由用户确定后实施；本轮复用现有表。

## 1. 评审时现场与已经明确的边界

评审时验收来源为TestOnt02，目标为TestImport01，FULL包有112个对象、71个文件、1个数据库。旧会话`R40g1ZYOSYSG13CoRyOvvg`当时到达METADATA_VERIFIED且未执行内容导入。整改后使用新导出和新会话`BDgvf6pFSE6HGbg75VG0Fg`完成全量验收，未重放旧会话或DDL。

现场主要有两个根因：

1. 旧 ER 文档和对应文件树节点已回收，现实现要求另选 ER 文件并分别确认重新绑定。这与用户最新明确的“文件按来源文件身份映射导入，只有内部数据库重新映射”冲突，对应 B01、B02。
2. 内置 `public` 角色被当成 NEW 项目角色，导致一项绑定失败，并连带造成 12 条 RolePower 授权的引用/转换诊断，对应 B03、B04。实际 ROLE_CODE 列可容纳生成的 ID，不能把这次错误解释成字段容量不足或操作者没有权限。

以下已由用户明确，不再作为待确认的新限制：

- ER 文件按可信文件身份映射导入/替换，文档和其工作区节点是一个文件动作；不要求人为各选一次目标。每个来源数据库仍分别指定目标，允许多个来源库使用同一目标库。
- 表结构交换只带元数据；目标通过表设计、正常 DDL 发布、正式元数据同步与核验建立绑定。已有实际结构完全符合时无需重复执行 DDL。
- 页面和接口统一导入草稿，流程导入 0。显式 `optParams.flowVersion` 原样保留并提示；本层不核验指定运行版本是否存在，不因此阻断导入。空值由运行时取最新版本。
- 本体是结构化需求和辅助记账资料，业务完整性、角色、实现引用、评审状态不能成为导入门禁。
- 不保留 `testStats` 特殊逻辑。源数据库遗留记录由用户清理。
- 不因未启用 Git 远程仓库而阻断模块导入。Git 保存/发布/恢复另有自己的操作边界。

表中“现场”表示本轮已有实际证据；“历史”表示前序独立窗口曾触发；“代码”表示存在可阻断的代码路径，本次未证明触发。“建议”中尚无实现的出口不能当作当前已有按钮。

## 2. 归档、身份与基础设施

| ID | 当前阻塞原因、影响范围 | 建议及明确处理出口 | 证据 |
| --- | --- | --- | --- |
| A01 | 未登录、目标应用停用/不存在，或当前人不是该项目 developer/manager、租户管理员。影响所有导入入口。代码；本次登录与项目权限正常。 | 保留实际授权。后台重启后先刷新以恢复 token；仍失效再登录。缺权限通过正常成员管理处理，不把包内业务角色当成操作者角色。 | SEC:190–207；EX:170–175 |
| A02 | 目标 projectIdentity、revision/generation 未初始化，或同应用代码删除重建后身份变化。代码。 | 保留项目身份隔离；补齐平台初始化/控制表迁移，或进入正确项目。不得让新同名项目接管旧会话。错误应明确“初始化/项目已重建”。 | EX:174；S:754–761；P:65 |
| A03 | 空文件、超过容量、文件/目录条目过多。ZIP 默认 64 MiB、单文件 32 MiB、解压总量 256 MiB、最多 10,000 条目；HTTP multipart 上限并不能替代这些更小的业务上限。代码。 | 保留有界读取，显示实际值与上限。超限可调整受控容量或明确改为部分导入；不能悄悄把 FULL 变 PARTIAL。合法大包应先评估容量实现，而非默认要求用户删内容。 | AR:34、96–98、161、249、449；API:145；application.yaml:14–16 |
| A04 | ZIP 损坏、CRC/目录头不一致、加密、多卷、ZIP64 或特殊条目不受支持。代码。 | 保留包读取阻断；重新下载/导出受支持 ZIP。不可忽略坏文件后假称原包完整。 | AR:248–271、499–530 |
| A05 | 绝对路径、盘符、`..`、`.git`、非法名称、符号链接、大小写重复、文件与父路径冲突。代码。 | 保留路径安全与跨平台约束；正常修正源文件名或重新导出。不能“强制覆盖”越界路径。 | AR:407–445、525–526 |
| A06 | manifest 登记文件缺失/多出、长度或 SHA 不符、整体 contentDigest 不符。代码。 | 保留完整性阻断；恢复原始文件或重新导出。错误列出具体文件、预期/实际摘要；不得编辑冻结 ZIP 绕过校验。 | AR:105–114、158–160 |
| A07 | 清单版本/schema 不支持、UTF-8/JSON 无效、重复 JSON 键、嵌套过深、BODY/JSON pointer 不存在，文档文本与 JSON 存储形状不符。代码。 | 保留可解释性校验；指出具体文件/字段并修正源定义，使用现行导出重新生成。不添加旧格式兼容转换；schema 资源缺失属于平台部署错误。 | AR:90–95、139–148、365–395；AS:25–48；DOC:15–44 |
| A08 | 对象主键与 BODY 不一致、重复对象/状态版本、非法 kind/scope、项目/工作区上下文缺失、coverage/selection/引用清单自身矛盾。代码。 | 保留归档结构校验，修导出器或源结构。这里校验“包对自身的描述一致”，不是检查业务是否完备；coverage 中旧业务 ERROR 不应自动变门禁。 | AR:119–160、309–359 |
| A09 | 上传/导出暂存过期、进程重启、缓存淘汰，或当前用户/项目与暂存归属不同。暂存 30 分钟，最多 16 个、512 MiB。代码。 | 在创建持久会话前重新上传/读取；显示具体失效原因。持久会话建立后应依赖其冻结文件，不能要求旧内存 uploadId 永久存在。 | EX:32、104–125；S:70–95 |
| A10 | repo-dir 无效/不可写、空间或 IO 失败、内部路径含链接、原子移动不支持、已有同键冻结文件与原证据冲突。代码。 | 修复受控存储后按原操作核对重试；冻结文件不可覆盖成另一个包。缺失持久来源及已落库操作如何续办见 D08、D09。 | ART:32–72、92–111 |

## 3. 文件、对象、资源与引用

| ID | 当前阻塞原因、影响范围 | 建议及明确处理出口 | 证据 |
| --- | --- | --- | --- |
| B01 | **现场：ER 按目标数据库选择/合并目标文档，后续再要求文档和 file-node 改绑。** 多库分配还可能要求同一设计文档。 | **按用户已明确要求重构。** 保留每个来源 ER 文件；按来源文件映射导入/替换，仅改写内部数据库/表引用。删除额外 `designTargets` 选择与文档拆分门禁，不能把多个来源文件因同库而合成一个。 | S:120–154、430–444、540–589；UI:400 |
| B02 | **现场：旧来源映射的目标 ER 文档和节点已回收。** 普通文档写入口拒绝 deleted，workspace 导入拒绝墓碑；硬缺失也会导致原映射不可用。 | 已回收：生成同映射 ID 的“恢复并替换”文件动作，文档/节点一起执行正常恢复链。硬缺失时保持可信映射身份并在确认该身份未被占用后重建，预检显示影响；不按名称另绑其他对象。真实外项目对象不能当作缺失。不得原地清墓碑绕过领域规则。 | P:112–120；DM:142；AP:194–203；WS:249–301 |
| B03 | **现场：系统/租户角色 F/D 被当成 NEW 项目角色。** 当前 public 失败属于这个根因。 | 修规划分类：合法 F/D 绑定真实现有角色，S 作为项目角色正常创建/映射；保留原生 isAssignableToApplication 授权。不能新建伪 public，也不能把缺失业务角色都改成 public。修复已有源码，尚未完成测试/部署。 | DS:63；BV:207–214；ROLE:65–72；DW:143–146 |
| B04 | 角色授权 RolePower 的角色、API/模块未证明，powerType 或复合 `roleCode + optApiId` 不符，模块授权携带不合法 scope。**当前 12 条是 B03 连带，不是 12 个独立权限问题。** | 先解决上游身份；独立坏授权再逐条显示角色→API/模块。建议允许明确“跳过这条授权”并报告权限未迁移，不能静默扩大授权或把角色替换为公共角色；该跳过能力需要实现。 | NT:317–328；RF:196–200 |
| B05 | 通用模块 C 不存在/不唯一、错误尝试 NEW/覆盖 C，其他模块 O/A 类型不兼容。代码。 | 保留目标真实通用模块绑定。正常维护目标模块或选择正确模块；不按名称猜 ID，不从源应用复制通用模块身份。 | P:105、186–189；BV:201–205；RF:159–161 |
| B06 | 真实目标列容量/字符集不支持 ID，大小写或重音排序规则造成键别名，一键命中多行。代码；**不是本次 public 错误。** | 保留身份唯一性；显示具体列、容量和冲突对象。选择合法未占用身份或修复实际平台 schema；不截断 ID、不随意改名后丢失关联。 | NK:47–78、125–169；BV:169–181 |
| B07 | EXISTING 目标缺失/回收、NEW 键已占用，实际 tenant/app/module 不符，资源未关联或无权访问。代码；ER 回收特例按 B02。 | 保留实际归属和授权检查；选合法目标、正常恢复对象或修正真实授权。包内 scope、名称、sourceId 不能替代授权。展开失败字段，不统一报“容量、兼容性、权限均未证明”。 | RF:68–75；NT:163–184、303–339；BV:60–68 |
| B08 | 数据服务未绑定，R/W 能力不足，接口算子要求的数据库/Redis/ES 等 serviceType 与目标不符。代码。 | 保留真实能力和权限核验；逐来源选服务、正常补资源关联/授权，或明确跳过使用该资源的范围。导入 resource-binding 不得给用户额外权限。数据库的具体分配见 C01、C02。 | P:78–87、150；BV:179–183、355–376；RF:136–143 |
| B09 | 字典、规则、公式的类型、字段/条目、参数或表达式与目标不一致，当前实质合同要求较强相等。代码。 | **用户确认：以导入源直接覆盖目标字典、规则、公式。** 保留实际租户、资源修改权限、身份及并发核验；报告共享资源影响。数据库连接和其他资源不套用此覆盖规则。 | BV:365–390 |
| B10 | 附件或文件库目标不存在/回收/不可下载，tenant、folder/library、成员权限不符。代码。 | 保留真实附件访问检查；正常上传/恢复/授权后绑定。建议允许对非必需附件明确保留引用并报告或跳过附件字段，但必须区分附件内容是否真正可用。 | EF:43–65、78–89 |
| B11 | 所选对象声明的 required 引用没有实际目标证明，必要依赖未选/不在包中，或未显式绑定。代码。 | **用户确认：无效引用写入报告/日志，不一律阻断导入。** 运行时解析的引用保留原值并报告文件、对象、字段和影响；原生身份、所属模块、数据库、权限主体仍须真实成立。跳过对象时列出影响范围，不把部分导入标为 FULL。 | RF:133–143；P:74–84、145 |
| B12 | 动态原生 ID、表达式引用、未知/不透明配置、流程角色表达式或固定运行实例 ID 无法自动重写，产生 `path_unresolved`。代码。 | **已按建议确认。** 能定位且仅用于运行的引用保留原值并报告；属于原生归属/权限键的不能靠忽略放行。提供人工映射或补解析能力；不执行表达式来“猜”目标，也不全文替换 UUID。 | SR:68、190–198、264–278、300–319、392–406 |
| B13 | 已声明路径与值不吻合、未知算子缺引用合同、原生 JSON/PO 适配失败，转换覆盖不全。当前角色连带也曾落入这种泛化错误。 | 保留真正无法生成合法目标正文的失败；显示底层字段/适配器原因。补平台适配或修原生文件后重检。无法识别的运行扩展能否原样保留按 B12 决定，不能把平台能力不足归咎于用户。 | RF:145–175、255–279；SR:190–198；DW:156、173 |
| B14 | 相同 kind/sourceId 多个来源或目标命中、谱系目标与已有 mapping 不同、命中回收/外作用域对象。代码。 | 保留身份歧义检查；展示所有候选和原映射，明确选择/恢复正确对象。修真正重复谱系；不能删 mapping 表来制造“首次导入”。 | NT:109–140；P:107–130 |
| B15 | 映射索引与完整来源键/目标键不符、项目身份不符，多个来源争用同一独立目标或反向已占用。代码。 | 保留完整键/唯一性；独立页面/API/流程/文件分别对应目标；只有真正允许共享的资源或有证据的同谱系可多对一。数据库多对一仍允许，不与独立工件 ID 混淆。 | MP:80–100、126–165、201–229 |
| B16 | 源正文、转换正文或目标人工修改后，需要更新但未确认；已绑定共享目标又发生变化。代码。 | 保留可审阅覆盖确认。普通文件一次展示旧/新差异及“覆盖草稿/保留目标/跳过”；文档和节点不重复问。共享数据库/元数据不通过普通内容覆盖，回到资源准备阶段核验。 | P:194–217、248–254；MP:110–121 |
| B17 | 实际 file-node 的 fileType/remoteId 与所绑定工件不成对。代码。 | 保留配对保护，作为一个文件动作的内部核验；修复正常文件入口或重建正确节点，不让用户分别猜两个 ID。 | BV:234–251；RF:203–218 |
| B18 | 目标目录缺失/回收、父节点非目录、环、同级大小写重名、重复 id/remoteId/path、活动节点和墓碑冲突。**历史 ER 同级重名曾在执行时失败。** | 将完整拟写目录树校验前移至预检；明确“同 ID 替换/改名/换目录/恢复父目录”。新名称显示后才执行，不能预检允许而到提交才报告基本重名。 | P:220–224；AP:165–207、233–236；WS:1930–2051 |
| B19 | 转换后的原生主键/状态/归属非法，如 flow 草稿非 0、子节点属于另一流程、复合本地 code 被改写；尝试直接写正式 metadata/关系而非草稿。代码。 | 保留原生写边界：页面/API 草稿、flow 0；表元数据走 C 类流程。修转换器或明确坏源字段，不创建正式版本、运行实例或假 metadataId 来通过。 | RF:80–115、181–246；AP:141–143；DW:122–146 |

### 3.1 B11–B13、B19 的具体受限分支

这些是上表原因的具体触发器，不是另增加十项业务门禁；当前没有逐项现场失败证据，且不能仅靠“未知适配器”一句话交给用户解决。

| 分支 | 当前实现与应评审的处理 |
| --- | --- |
| Gateway 节点 | kind 不在 `/workspace/gateway-codec-contracts.json` 注册表、backendType 无法反查、nodes 已提供但非数组、node/config 非对象或 opaque，进入 unresolved。合法扩展缺合同应补平台能力；普通运行扩展是否允许原样保存按 B12 确认。SR:189–198、370–378。 |
| 授权种类 | RolePower 仅支持 A/M，M 不接受 optScopeCodes；这是真实授权关系，不能忽略后写入非法授权。SR:86–95；RF:196–200。 |
| 资源关联类别 | resourceType 只映射 1→service、2→catalog、3→rule、4→formula，其他值 unresolved；必须指出具体关联行，补合法领域合同或明确跳过关联，不能自动扩大权限。SR:99–101。 |
| 表列引用类别 | referenceType=1 可映字典；非空 2/3/4 当前缺改写路径而阻断。需区分合法列引用平台未实现与源数据非法，补对应转换；可否仅提示须先确认是否影响真正表/列关联。SR:114–116。 |
| 流程参与者与运行实例 | RO→role、SF→formula 可转换；GW/XZ 的 roleCode、EN 的 powerExp 当前 unresolved。create-flow 的 parentNodeInstId/parentFlowInstId/flowGroupId 固定运行身份也 unresolved；不迁移实例，是否保留草稿参数并报告按 B12 决定。SR:298–301、314–319。 |
| 模块扩展与动态参数 | 非空对象型 moduleConfig 整体 unresolved；list-as-map 模板/opaque 引用无法精确定位也阻断。不能把所有合法业务扩展视为非法，先确认它是不是需要跨应用改写的原生引用。SR:68、264–278。 |
| 原生适配范围 | 适配器支持 module/page/api/flow/document/ontology/table/relation/role/data-scope/flow-role/flow-organize/flow-stage/flow-variable/i18n/resource-binding/directory/file-node；未知 kind 拒绝。application/service/catalog/rule/formula/external-file 在此前按上下文保留，不应误报不支持。RF:255–275。 |
| 实际写入范围 | DraftWriter 支持 module/page/api/flow/document/table/role/data-scope/flow-role/flow-organize/flow-stage/flow-variable/i18n；目录和节点另走 appendNodes；独立 ontology kind 不进入写候选，本体文档仍按 document 完整导入；relation 和 FORMAL_BASELINE table 只 REUSE。DS:28–30；DW:81–156；AP:141–143。 |
| 原生类型白名单 | serviceType 为 D/M/R/E/K/B/H/A，catalogType 为 T/L；NEW 模块仅 O/A、C 绑定真实通用模块；NEW 角色仅 S。新增领域能力需同步适配，不增加盲放行。BV:201–229、376–377。 |
| 工作区文件类型 | page/mobile/react-page/api/flow/md/db/document/ontology；md 对应 plan/requirement、db 对应 tableDesign、ontology 对应 ontology，workspace 单例不能进入普通文件树。未知扩展应明确支持合同，不猜 fileType。WS:1037–1041、2139–2146。 |

B11/B12 已确认的“保留原值并报告”仅针对未发布草稿中延迟解析的字段，例如页面 gatewayFileId、API 调用目标参数、flowJsonDesc 的页面/子流程描述。跨应用后原 ID 可能仍指向来源应用真实对象，必须明确报告这个实际指向，不能说成“原样保留没有影响”。不得给不存在/越权对象创建虚假 EXISTING 证明或持久映射。原生 applicationId/moduleId、RolePower、真实表/资源归属和 file-node 配对始终按实际关联/授权完整性处理；并非所有这些表都存在物理数据库外键，不能把所有 JSON 引用统称为数据库外键。

## 4. 数据库设计、DDL 与元数据准备

| ID | 当前阻塞原因、影响范围 | 建议及明确处理出口 | 证据 |
| --- | --- | --- | --- |
| C01 | 来源数据库映射缺项、来源重复/未知、空目标。当前一库映射正常。 | 按冻结包的完整 N 库清单逐来源指定，目标可重复，不因零表或没有某个文件引用而隐藏来源库；仅数据库需要用户映射，ER 文件本身不另选目标。补齐后重预检。 | S:517–524；BIND:179 |
| C02 | 目标不是合法数据库、未关联应用、资源写权限不足，或共享库所关联其他应用的保护条件不满足。代码。 | 保留真实数据库/共享资源授权；选择或正常关联可用库，由合法资源管理员或满足关联项目权限者执行。不能仅因目标项目 developer 就隐式获得所有共享库写权限。 | S:195–199、748–752；RW:68–115 |
| C03 | 多来源库映射同一目标后同名表碰撞，当前即使用户允许多对一也会拦截同名表。代码。 | **用户确认：明确选择一个来源作为目标库中该表的定义。** 同组所有来源表引用指向该目标表，只有被选来源提供草稿结构；展示其他来源差异，不能按遍历顺序覆盖或自动选第一个。也可重新分配目标数据库。 | S:137–138 |
| C04 | 已有同名共享 TableStruct 草稿，但结构不同，`draft_conflict`。代码；当前三表等价。 | **用户确认：以导入源直接覆盖已有同名共享草稿。** 保持草稿 ID，报告差异及共享影响；预览后发生并发编辑仍须重新预检。此步骤不执行 DDL，DDL 继续正常预览、人工发布和回读。 | S:140–146、886 |
| C05 | 上传的是带表设计草稿/physical 层的 Git 包，不是 metadata-only 交换包。代码。 | 保留来源边界；使用“导出内容”重新导出。不能偷偷删除层次后把修改包当成原冻结包；无需旧格式兼容。 | S:527–534 |
| C06 | ER 外层 app/module/type、JSON/V2、表成员或列形状非法；内部 draft/metadata/physical ID、库、表名、快照/fingerprint 对不上真实对象。代码。 | 保留身份与结构校验，具体到文件和表/列路径。正常读取/刷新设计及元数据；不能伪造 ID 或摘要。删除 B01 错误设计时不能连这些保护一起删除。 | S:630–651；TG:58–74、105–148、185–374 |
| C07 | 设计生成后草稿被编辑、删除或移库，冻结草稿不再相同。代码。 | 保留防漂移；提供同会话重新预览设计与确认变化的出口，或者明确弃用旧意图重新开始。当前 WAITING_PUBLICATION 无直接重新规划设计入口，需改造，不能只提示无限重试。 | S:114、334–336、879–886 |
| C08 | 物理表未创建。当前三表存在且已核验。 | 保留待准备状态；打开具体表设计，预览并正常发布 DDL，再核验。不能“忽略”后把 metadata 声称为已对应物理表。可明确暂不处理这些表及其依赖，结果必须报告未完成范围。 | S:339–342、881 |
| C09 | 连接/驱动/权限失败，无法读取目标库真实结构。代码。 | 显示库名及安全的错误类别/SQL 状态，修连接或权限后重试；可弃用并改选库。连接失败不伪装成“不存在”。 | S:342、884；MD:167–173、331–338 |
| C10 | 正式 metadata 尚未同步，或 metadata/物理表/来源结构不一致。历史 H2 BASE TABLE 分类误差已修，不能把当时误报当真实结构差异。 | 保留真实一致性；物理表存在时同步 metadata，真实结构不符则差异预览→正常 DDL→再同步/核验。区分平台比较器错误与真实差异。 | S:343、669–694；TS:309–321 |
| C11 | JDBC/方言无法证明某些列、键、索引或其他结构，`unsupported_structure`。代码。 | **用户确认：能力不足只提示，不阻断导入。** 使用 centit-database 已有 dbtype/fieldType 转换，按需增强基础包；未能核验的部分明确标记 PARTIALLY_VERIFIED 并报告。实际连接失败、物理表缺失或已证明的结构差异不能伪装为能力不足。 | S:344–355、694、885 |
| C12 | 关系两端未选择/未核验，或映射到不同数据库；原生关系入口也禁止跨库。代码，当前包无关系。 | 保留现有关系能力边界；调整映射让两端同库，或明确跳过关系并报告相关功能未完成。若需要保留跨库逻辑描述，须另定合同，不能假造已建立的关系。 | S:601–605、738；MD:624–630 |
| C13 | 真实 metadata 关系不存在、不唯一，名称/detail 与来源不符。代码。 | 正常创建/修正关联元数据再核验；给出具体两张表及关系名。若明确跳过关系，应与 C12 使用同一范围报告，不伪造 relationId。 | S:738–743；MC:396–427 |
| C14 | 正常 DDL 发布时表/视图、默认值、主键/索引不合法或冲突，SQL/权限执行失败。代码；当前三表曾正常发布。 | 保留数据库实际约束；逐表展示 SQL 与具体失败，修设计/权限后重新预览发布；不可把平台事务回滚等同 DDL 已回滚。 | TS:449–482；TB:183–235；TI:20–85 |
| C15 | DDL 部分成功、回读失败或平台事务回滚，真实结构结果未知。代码。 | 必须先读取实际库，再生成差异及剩余动作；明确继续、接受现状调整设计、停止后续。不自动重放原 SQL，也不把未知标成失败未执行。 | TS:418–430、473–511 |
| C16 | **潜在无出口：发布尝试遗留 running，同 fingerprint 永久拒绝再次发布。** | 补正式核实/结束入口：核实执行者是否仍活跃、真实物理状态及回执，再决定补回执或重新差异发布。不能 raw SQL 清 running 或无限“稍后重试”。 | TS:377–404 |
| C17 | 核验完成后 metadata/物理结构或共享资源关联集合又变化，最终内容计划拒绝旧证明。代码。 | 保留最终重核；重新核验、预览并确认变化。新事实不能直接套用旧 fingerprint，不能用旧证据绕过共享资源变化。 | S:375–378、485–504；RW:68–115 |

## 5. 会话、幂等、提交与恢复

| ID | 当前阻塞原因、影响范围 | 建议及明确处理出口 | 证据 |
| --- | --- | --- | --- |
| D01 | 请求字段/类型、完整绑定键、选择范围、revision 十进制字符串、幂等键不符合合同。代码。 | 保留输入校验；精确报字段。前后端合同同时修，不把无效请求混为权限错误，不加旧字段兼容。 | S:70–76、795–798、871–875；BIND:152 |
| D02 | 同幂等键对应不同输入，operation 类型/阶段、来源摘要、选中动作与冻结输入不一致。代码。 | 保留“一键一意图”；查询原操作。只有真正新意图才能新建 key；未知结果不能通过换 key 重放。 | S:76、95、469–474；AP:80–84、242–248 |
| D03 | 阶段不符、计划过期/缓存淘汰、planId/fingerprint 不匹配。代码。 | 保留阶段保护，明确下一步是读会话、重新预检或补上一步；显示有效期。设计调整无当前阶段出口的问题按 C07 重构，不能让 nextActions 指向必然失败的入口。 | S:114、330、370、399、507–512；P:259–273 |
| D04 | project/session/workspace revision、generation、目标对象/目录/映射摘要在预检后变化，或回执已 fenced/历史过期。代码。 | 保留 CAS/防旧写覆盖；保存本地修改、重新读事实并预检。已接受操作继续核对原结果，不能给旧请求换新 generation。 | S:296–311、510–512、835–837；AP:61–77、125–169；WS:740–786、881–914、1153–1218 |
| D05 | 已有非终态导入操作阻止新写入，原 FAILED/未知操作尚未核对。历史有失败设计会话，已正常弃用。 | 保留防重复执行；原操作安全重试。当前只有 FAILED、处于 PREPARED/ARTIFACT_READY 且 dbApplied=false，或已成功的设计阶段等符合条件时可弃用；RUNNING/NEEDS_REVIEW 不可直接弃用。停止只结束后续，不撤销已经生成的设计、DDL 或成功内容。 | S:411–426、451–482、865–868；I:56–84 |
| D06 | **潜在无出口：进程中断后原 IMPORT 留在 RUNNING；retry 拒绝，session abandon 也拒绝。** | 必须补服务端核实/终结机制，证明执行者状态、数据库提交标记和冻结证据；可补完成、确认未提交后结束/续办、记录需人工核实。不能把查询按钮当成能够改变死状态的出口。 | S:227、422、865–868；I:64–69 |
| D07 | 持久会话/未完成操作属于另一创建人，原人离开或不可用。代码。 | **已按建议确认管理员接管核实机制。** 保留原创建人，记录实际接管人、理由及原事实；有接管人后仅接管人可续办，原用户的延迟写入须拒绝。仅项目管理员/租户管理员可执行，不能跨项目身份接管或删操作表。 | S:451–460、754–761、895–899 |
| D08 | 数据库提交已确认（dbApplied=true），但最终 operation 成功回执/前端收讫失败。代码；其他历史恢复曾有此类问题，不能算本次 IMPORT 成功。 | 原操作只补回执、不再写内容。成功回执缺失时先核实事务标记/结果；事实不足则进入明确人工核实。建议显示“已提交，待刷新”；当前初始收讫失败仍需刷新/核对原操作，再结束跟踪并干净重载，尚不是完整的一键恢复能力。 | I:70–84、99–121；S:262–269；HOST:651–715；VFS:9086–9157 |
| D09 | 持久来源 ZIP 丢失/损坏/摘要不符；当前历史会话能隔离显示，不再拖垮整个会话列表。 | 未提交部分可恢复相同冻结文件，或安全弃用重新上传；已 DB_APPLIED 应按 D08 补回执。需提供受控同摘要恢复入口，而非只写一句“恢复文件”让用户手工猜目录。 | S:764–792、819–829；I:70–83 |
| D10 | 计划/对象数/原生标识/批次等有界容量；**设计结果把完整 plan.tables 放进回执，而回执仅允许 256 KiB，输入却可到 8 MiB。** 当前 42 列未超限。 | 保留容量防护但修不一致：回执存有界 ID、数量、摘要，正文存持久产物。合法大 ER 不应只能反复失败；显式显示所有预算，必要时内部受控分批，不能静默删对象。 | S:323；OP:75、138、178；P:267–274；RF:62；WS:1189–1218 |

## 6. 前端状态、提示与等待

| ID | 当前阻塞原因、影响范围 | 建议及明确处理出口 | 证据 |
| --- | --- | --- | --- |
| E01 | 工作区有未保存文件、生成/保存中、outbox、同步冲突、本地恢复问题，无法冻结安全写入。代码。 | 保留编辑保护；列出具体文件和任务，提供保存、解决同步冲突、显式放弃本地修改、退出。不能只说“工作区不干净”。 | WH:2868、3019；VFS:9064 |
| E02 | **潜在无出口：发 POST 前已存 pending，服务端在创建 operation 前拒绝；之后查询 null 被记为 UNKNOWN。** | 保留未知结果保护，但补原幂等键“未接受/已停止”的服务端确认与迟到请求防护；证实未接受后结束跟踪。单次查询 null 不能直接推断没执行。 | HOST:166–172、190–196、315–318 |
| E03 | **潜在无出口：本地 pending JSON 损坏或 kind 非法，readPending 直接抛错，连刷新/继续也失败。** | 显示原记录损坏，提供保存/隔离证据及从服务器核对恢复；有效操作未核对前不能仅删 localStorage 当作未执行。 | HOST:100–111 |
| E04 | 新浏览器/本地记录丢失，服务端会话已有 operation，正常来源分支不展示它，重试又必须有本地 pending。代码。 | 补经当前身份核验的“恢复跟踪原操作”；展示持久阶段和动作。不能创建新 operation 或伪造本地字段来重放。 | UI:138–165、375–387；HOST:641–648 |
| E05 | 正常来源会话的“放弃”按钮未按服务端 nextActions 检查，未知/运行中也可点，实际只回 review_required。代码。 | 所有阶段用同一能力合同显示按钮和不可用原因；真正核实/结束能力见 D06，不做“看似有出口”的按钮。 | UI:358–368 |
| E06 | 当前作用域内 pending 被服务端明确判定 operation_unavailable，无法核对原操作；或 pending 连只读 ZIP 上传/浏览也禁用。历史有相关提示。现实现按五维作用域隔离，不会自动读取其他用户/项目/环境的 pending。 | 明确 operation_unavailable 只允许结束**当前本地跟踪**：先归档原始跟踪证据，再移除当前作用域活动记录，不修改服务端操作事实，也不表示失败/未提交。建议放开独立只读上传/预览，仍阻止冲突写入；不得把连接异常当成身份不可用。 | HOST:180–209、684；UI:275、304；WB:313 |
| E07 | 缺 Web Locks/安全维护宿主，或跨标签文件维护锁、Java/数据库锁等待。代码。 | 保留并发保护；显示等待对象，提供取消尚未接受请求和有界等待，超时后核对已接受操作。使用受支持浏览器。不能通过强删锁/结束未知操作实现“不卡住”；锁顺序及超时专项见第 8 节。 | MAINT:246–279；WH:3021；ART:36–55 |
| E08 | **现场：只显示泛化诊断和 `$`、file-node ID，根因/级别/来源不清；并把多个派生错误并排展示。** 这不额外产生后端门禁，但用户无法解决门禁。 | 每条至少显示阶段、文件/对象名称、类型、角色→接口/模块、具体字段、根因、是否阻断、可选动作。`$` 显示“对象定义”，原始键放详情；合并同根因的连带报错。已有部分源码，尚未格式化/测试/构建。 | UI、WB；VersionDiagnostics.tsx |
| E09 | 登录恢复 refreshSession 中 currentUser/loginInfo/autoLogin 的异常最终统一标成未登录。普通业务接口网络失败不会普遍清 token 或跳登录；客户端只在 HTTP 401、包装 401/302 等授权响应时发认证事件。代码。 | 登录恢复应区分凭据失效与连接故障；写请求超时仍先查原 key，不能把连接异常当成未提交。重启后先刷新 token 恢复，不要求用户反复重新登录。 | AUTH:579–663；CLIENT:678–687、720–729；HOST:166–172 |

## 7. 不应新增或恢复的阻塞

| 条件 | 当前边界与处理 |
| --- | --- |
| 显式 `optParams.flowVersion=1` | 保留值 1，仅非阻断运行提示；本层不查询版本 1 是否存在，也不要求目标先有版本 1。当前 FULL 中显式设置引发的提示为 WARN；它不是“已检查并证明目标缺版本”的报告。 |
| 本体缺角色、缺实现、未评审、业务模型不完整 | 不作应用或交换门禁；原生 JSON 与真实存储身份仍校验。 |
| 无工作区节点的数据库对象/文档被放入 `.locode/orphans/...` | 本身是收集覆盖提示，需显示原对象名称；不等于“数据库表结构文件不存在”，也不应单因补充目录阻断。若真实正文/映射另有错误，按对应项独立处理。 |
| 应用配置、resource-binding、单例文档、外部角色 KEEP_TARGET/INFO | 保留目标上下文不等于失败，不导入源项目配置或借机扩大资源权限。F/D 角色仍要修复 B03。 |
| 多个来源库映射同一个目标库 | 允许；只在实际同名表/结构或关系冲突时进入 C03 等处理。 |
| Git 远程仓库关闭/不可用 | 不作为模块导入依赖；历史未完成写操作若占用工作区按 D/E 类核对，不能混称“必须启用远程”。 |
| 用户明确跳过部分内容 | 允许作为待实现的显式处理选项，但结果必须写“部分导入/跳过 X 项”，列出相关依赖和未完成工作；不得记为 FULL 全部通过。 |

## 8. “不能死锁”的验收含义

本次明确发现的是**业务状态可能没有操作出口**：C16、D06、D07、E02、E03、E04；不是已证明发生 Java 线程或数据库死锁。不能用“保留安全校验”掩盖这些缺口，也不能通过删除原操作记录解决未知提交。

锁的只读检查发现：多应用锁按应用 ID 排序，映射和共享资源也有局部排序；但 NativeTargetLoader 的 Relation→MetaTable→MetaColumn→TableStruct 与资源写路径的 TableStruct→MetaTable→MetaColumn→Relation 存在局部反序。外层应用锁通常会串行化相交项目，**尚未证明可形成实际等待环**，需统一锁序并补并发测试。导入路径没有显式专用 transaction/query/lock timeout，表发布还在平台事务持锁期间访问外部 DDL/回读；Hikari 30 秒 connection-timeout 只限制获取连接，不证明行锁/DDL 有界。数据库及驱动默认等待上限本次未取证。证据：ProjectWriteGateManagerImpl:67、87–91；NT:239–251；RW:159–162；TS:342–351、473–490；ApplicationImportMappingDao:44–47。

整改应同时满足：

1. 每一条诊断至少有可执行处理：修正/重新映射、覆盖草稿、保留并报告、跳过明确范围、核对原操作、结束后续，或带证据的管理员处理。仅返回同一句错误或要求重新创建同样会话不算出口。
2. 忽略只忽略明确可接受的运行风险；跳过改变选中范围并生成报告；覆盖只覆盖明确确认的目标草稿。越权、损坏包、无法确定原生身份、未知 DDL/事务提交不能被“忽略”变成成功。
3. 服务端核实未知状态时要先防止仍在运行的旧执行者继续写，再核对提交事实；不能仅凭超时把 RUNNING 改 FAILED。
4. Java/数据库/Web Locks 的等候需有可观察状态、合理超时和取消边界；跨资源锁需一致排序，超时后按原 key 核对，不另起重复写入。
5. 通过故障注入覆盖：接受前拒绝、接受后断线、设计事务前/后崩溃、DDL 部分成功、完成回执失败、缓存/冻结文件丢失、浏览器跟踪损坏、原用户不可用、并发改草稿与结构漂移。当前只读审计不能替代这些测试。

## 9. 评审决定与实施范围

全部 65 项已获实施授权；B09、B11、C03、C04、C11 按表内用户明确决定，其余按建议处理。B01/B02/B03 仍属于既有要求的纠错。等待发布期间可重新规划；运行引用与原生身份分层；操作结果核对、管理员接管、损坏跟踪恢复、原包恢复、回执容量和可读诊断一并实现。验证结果单独记录，不能把授权等同于已通过测试。

当前旧会话已经按旧 ER 设计生成过草稿，不能在确认新方案后静默更改其冻结含义。实施时应展示其已完成事实，选择安全结束旧会话并按新方案新建，或设计显式迁移步骤；不需要旧版本兼容，但仍不得误称既有操作未执行。

## 10. 代码证据索引

表内行号是本次审计时工作区位置，后续重构可能变化。以下链接为源码真源。

| 缩写 | 文件 |
| --- | --- |
| AR | [ProjectArchiveIO.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ProjectArchiveIO.java) |
| AS | [ProjectArchiveSchema.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ProjectArchiveSchema.java) |
| DOC | [ProjectDocumentArchiveFormat.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ProjectDocumentArchiveFormat.java) |
| EX | [ProjectExchangeManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectExchangeManagerImpl.java) |
| ART | [ProjectVersionArtifactManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectVersionArtifactManagerImpl.java) |
| API | [ApplicationVersionController.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/controller/ApplicationVersionController.java) |
| SEC | [SecurityMetadata.java](../../../locode-platform-core/src/main/java/net/locode/platform/framework/certification/SecurityMetadata.java) |
| S | [ProjectImportSessionManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportSessionManagerImpl.java) |
| I | [ProjectImportManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportManagerImpl.java) |
| OP | [ApplicationVersionOperationManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationVersionOperationManagerImpl.java) |
| P | [ProjectImportPlanManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportPlanManagerImpl.java) |
| AP | [ProjectImportApplyManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportApplyManagerImpl.java) |
| RF | [ProjectImportReferenceManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportReferenceManagerImpl.java) |
| SR | [ProjectSnapshotReferences.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotReferences.java) |
| BV | [ProjectImportBindingVerifierImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportBindingVerifierImpl.java) |
| NT | [ProjectImportNativeTargetLoader.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportNativeTargetLoader.java) |
| NK | [ProjectImportNativeKeys.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportNativeKeys.java) |
| MP | [ProjectImportMappingManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportMappingManagerImpl.java) |
| EF | [ProjectImportExternalFileVerifier.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportExternalFileVerifier.java) |
| DS | [ProjectImportDraftSource.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportDraftSource.java) |
| DW | [ProjectImportDraftWriter.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportDraftWriter.java) |
| DM | [ApplicationDocumentManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationDocumentManagerImpl.java) |
| WS | [WorkspaceSyncManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/WorkspaceSyncManagerImpl.java) |
| ROLE | [RoleInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/system/po/RoleInfo.java) |
| TG | [TableDesignDocumentWriteGuard.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/service/TableDesignDocumentWriteGuard.java) |
| TS | [TableStructManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/TableStructManagerImpl.java) |
| RW | [ProjectResourceWriteManager.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/service/ProjectResourceWriteManager.java) |
| MD | [MetaDataManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/MetaDataManagerImpl.java) |
| MC | [MetaDataController.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/controller/MetaDataController.java) |
| TB | [TableBatchManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/TableBatchManagerImpl.java) |
| TI | [TableIndexPlanner.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/utils/TableIndexPlanner.java) |
| UI | [VersionImportSessionPanel.tsx](../../../locode-www/packages/editor-plugins/app-settings/src/VersionImportSessionPanel.tsx) |
| BIND | [VersionImportBindings.tsx](../../../locode-www/packages/editor-plugins/app-settings/src/VersionImportBindings.tsx) |
| WB | [VersionWorkbenchView.tsx](../../../locode-www/packages/editor-plugins/app-settings/src/VersionWorkbenchView.tsx) |
| 诊断展示 | [VersionDiagnostics.tsx](../../../locode-www/packages/editor-plugins/app-settings/src/VersionDiagnostics.tsx) |
| HOST | [project-version-bindings.ts](../../../locode-www/apps/locode-shell/src/locode/project-version-bindings.ts) |
| WH | [useWorkspaceHost.ts](../../../locode-www/packages/editor-ui/src/hooks/useWorkspaceHost.ts) |
| VFS | [synced-vfs.ts](../../../locode-www/apps/locode-shell/src/locode/synced-vfs.ts) |
| MAINT | [workspace-maintenance.ts](../../../locode-www/packages/editor-core/src/workspace-maintenance.ts) |
| AUTH | [auth.ts](../../../locode-www/apps/locode-shell/src/locode/auth.ts) |
| CLIENT | [client.ts](../../../locode-www/apps/locode-shell/src/locode/client.ts) |

评审基线阶段仅整理材料，随后用户批准继续整改和 TestOnt02 → TestImport01 全量验收。既有重绑定版本的 85 项后台/43 项前端结果不覆盖本轮新代码；本轮测试、部署与实际导入需独立记录。locode-timed-task-agent 始终不启动。
