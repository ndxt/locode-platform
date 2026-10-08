# S01 领域、身份与引用核对矩阵

本文件冻结项目版本包的领域边界与 ReferenceAdapter 核对依据，配合 [总体方案](project-version-and-release-design.md)、[实施计划](../process/project-version-and-release-plan.md) 和 [OA 测试准备](leave-approval-test-fixture.md) 使用。日期为 2026-10-02，已按 S03 原生采集与 S07 引用实现定向更新。本矩阵不是实际 OA 对象创建、导入事务、DDL 或远端 Git 验收证据。

文中“已确认”表示当前源码直接表达的实体字段或读写规则；“合同”表示本期约定的行为；“待实测”表示现有源码不足以证明全部真实数据形态，后续必须补样例和断言。源码定位以文末 E 编号为准，不能把 ReferenceAdapter 建议名称理解为已经实现的生产类。

## 身份与定义的统一合同

包内 typed objectKey 为 `{kind, portableKey}`，跨包来源查找再加入 `sourceProjectIdentity`。同一稳定对象在 `objects` 中只有一项，`definitions[]` 容纳它的 `DRAFT`、`PUBLISHED`、`CURRENT`、`FORMAL_BASELINE` 及必要精确版本；每个定义的 `locations[]` 通过 `path`、可选 `pointer` 和 `role` 定位。正文状态不是另造对象身份的理由。资源引用必须另带类型、真实租户和授权绑定信息，不能共用一个无类型的旧 ID 字典。

以下 kind 为本矩阵的具体建议，最终以 S01 包 schema 的枚举为准；新增名称不表示已有同名类。`sourceKey` 保留真实完整来源主键字段及原值；不拼路径、名称或定义版本作为稳定身份。标量真实稳定主键不超过128字符且不以保留前缀 `sha256:` 开头时，portableKey 使用原值。复合键、合法长度超过128的标量，以及原值以 `sha256:` 开头的标量，统一对紧凑、递归键排序、UTF-8 的规范JSON `{kind,sourceKey}` 计算SHA256，portableKey 为 `sha256:<64位小写hex>`，共71字符。复合tuple不直接串接或截断；读取器重算摘要，映射命中仍须比对完整sourceKey原tuple。

128只是portableKey映射容器上界，不能缩小真实领域ID合同。实际流程模块上下文及i18n复合键可能超过128；workspace标量标识的现有合法上界为160（E35），合法长值仍完整保留在sourceKey。目标真实主键字段完整保存在同一映射记录的 `targetKeyJson`，来源完整字段保存为sourceKey对应JSON，供命中核对；摘要不能被当作目标原生主键，局部业务代码也不因长得像UUID就替换。

| 身份层 | 合同 | 已确认依据 |
| --- | --- | --- |
| 来源对象身份 | 持久 `sourceProjectIdentity + kind + portableKey`；不同来源恰好具有相同原主键仍保留各自 typed 身份，真实同 SOURCE_ID 可另证明共同 lineage | S01审计的旧family/sourceId算法已随v1入口移除；本次原生sourceId定位与typed映射共同核对，不恢复旧格式查询 |
| 项目数据库键 | 同项目 Git 恢复保留合法原 ID；跨项目适用对象先按目标租户/项目内 sourceId 唯一匹配复用，否则原 ID 全库空闲时保留、占用时新分配 | 原生module/page/api/flow保留来源sourceId；可信映射、目标归属、完整tuple与摘要CAS仍必需，不以来源文件或路径猜配对 |
| 文件节点键 | workspace `id` 与领域 `remoteId` 分别建立映射；路径/名称不作身份 | E02、E03 |
| 通用模块 | 源通用模块固定映射到目标应用唯一 `MODULE_TYPE='C'` 记录的真实 moduleId；缺失或多条时阻断，不随机分配、不删除 | E06 的新应用初始化生成确定性 32 字符 ID；读取使用已存 C 身份，不以新生成公式校验或替换它 |
| 本体存储键 | 按目标 topUnit/applicationId/moduleId/semantic slug 调用 `OntologyIdentity.storageId` 重算 | E20；JSON 中 `ontologyId` 是 scope 局部 semantic slug，不能与正式表中的存储哈希混用 |
| 表身份 | 只有明确的领域关联证据才合并草稿/正式表为同一 objectKey 的不同 definitions；独立 ID 不按表名猜配对 | E13、E14；`sources.draft`/`sources.metadata` 提供显式来源引用，但是否匹配同一逻辑表仍需校验 |
| 复合/局部键 | sourceKey保留如 `{moduleId,roleCode}`、`{moduleId,stageCode}`、`{moduleId,varName}`、`{tableId,columnName}`、`{applicationId,msgKey}`、`{applicationId,resourceId}` 的真实完整tuple；portableKey按上述规则取摘要。目标对应tuple放targetKeyJson；列名、字典dataCode/parentCode、流程nodeCode/varName/stageCode及msgKey仍保留局部语义 | E12、E14、E17、E19、E24、E25 |

## 1 至 4 类采集与写入矩阵

所有开发采集采用一致的项目revision，并记录实际依赖的资源摘要；下表领域来源规则对Git FULL和CURRENT开发交换相同，后者可裁剪为PARTIAL。Git及原生归档读写只忠实保存数据库正文，不据业务字段值、配置类型、依赖闭包或coverage诊断判断保存、下载、上传、同项目恢复或正式版本标记是否合法。归档边界保留格式、路径、文件与包摘要、原生正文位置和来源身份检查；FULL/PARTIAL只声明范围，不表示可以跨项目应用。RELEASE必须取固定的正式定义且不含DRAFT，普通文档和没有独立发布态的配置标为CURRENT。跨项目模板导入一律开发态追加；Git恢复是同项目FULL开发态替换，两者不能共用删除语义。

默认引用采集仅识别可静态定位的原生引用，动态wrapper、未知扩展、缺少业务参数及表达式原文都由编辑器负责，不生成参数语法错误。跨项目模板导入另调用`extractForImport`：只有无法确定实际重写位置时记录`import.reference.path_unresolved`迁移事实，并由导入计划/执行证明目标绑定、精确版本、资源权限和兼容性。已验证归档可以包含缺失引用及历史ERROR诊断；这些数据不能在通用上传、选择或下载入口被提前解释为模板转换失败。

当前唯一归档格式是数据库原生 JSON：每个 definition 只有一个 BODY，序列化真实 `@Column` 字段，保留页面定义、源码/modules、真实主键及文档属性，不经过页面、Gateway 或 Flow 文件 codec，不建立 artifact-index 或源码拆分副本。plan/requirement 的 docContent 保持 Markdown 原字符串；其它 docType 的 docContent 在归档封套中从数据库 JSON 字符串展开为 JSON 值，导入/恢复写回数据库前再序列化字符串。归档JSON正文采用 `JSON.toJSONString(obj, JSONWriter.Feature.PrettyFormat, JSONWriter.Feature.WriteMapNullValue)` 便于逐行diff；显式null保留，结构中的普通字符串与源码不再解析或重新排版，不保证被展开 JSON 的原外层空白及键顺序。身份及manifest摘要的canonical JSON独立保持紧凑排序。流程 nodeList/transList、表 columns、字典条目和本体依赖按真实子定义附入。目录使用 IDE 原相对名，已有 `.json` 保持，其余追加 `.json`（如 `.page.tsx.json`、`.md.json`）；路径不推断正文类型。采集保留真实审计/发布字段作来源历史证据，目标写入另清除并按目标领域生成。`OptApiDraft/OptApiInfo.lastRunTime/nextRunTime` 是已证实运行回执，明确排除并记录 INFO；FlowInfo 没有这两列，不能按名称推断其他对象也要删字段。应用与服务秘密仍按已确认白名单排除。

SOURCE_ID 的导出补值只适用于已有该原生字段的模块、页面、接口、流程和 TableStruct 草稿：null 在导出 BODY 内存中补为自身标量主键，非空值保留，不修改源数据库，不改 sourceKey/objectKey/portableKey。导入项目对象在真实目标租户/项目内核 sourceId 唯一匹配和原 ID 全库占用，冻结这些事实并在执行锁内复核；允许新建的 TableStruct 保存来源 sourceId，但该字段不授予全局草稿或正式资源写权限。其他对象不虚构 SOURCE_ID，复合键、角色/scope、文档和节点继续按现有 typed 领域规则处理。内容差异仍须显式确认更新；FULL Git/Restore 保留原键，共享服务/正式表/关系/字典/规则/表达式继续显式授权 REUSE。

| 领域 / 建议 kind | 实体与关键键、字段 | DRAFT / CURRENT 来源 | RELEASE 来源 | 导入与恢复允许写入 |
| --- | --- | --- | --- | --- |
| 应用容器 / application | `ApplicationInfo.applicationId/topUnit/appName/appStatus/appType/applicationDesc/appSetUp`，另有 gitConfig、imGroupId、logoFileId、审计字段，E05、E36 | Git FULL及原生归档保存项目说明和原始appSetUp JSONObject，未知扩展/旧类型不删改。PARTIAL应用上下文仅描述，不携带全局设置。应用配置属于第4类，不因运行时使用而全部排除 | 无独立发布态的完整appSetUp冻结为CURRENT，不重复编辑器字段值或类型校验 | 追加导入保留目标 ApplicationInfo、全局设置、Git 配置与 IM 关系；同项目 Git 恢复完整替换历史 appSetUp JSONObject（含 null、旧类型和扩展），不做运行配置白名单或字段值检查；顶层 Git 凭据、IM 运行身份与项目计数器保持目标现状，追加导入仍保留目标配置 |
| 模块 / module | `ModuleInfo.moduleId/applicationId/preModuleId/pageCode/moduleConfig/sourceId` 及显示/排序字段，E06 | 全部项目模块含通用模块 | 当前模块配置 | 导入绑定目标已有模块，或追加实际所选模块及必要祖先；不按目录创建模块。恢复研发模块配置，通用模块受保护 |
| 页面 / page | `PageDraft` 与 `PageDefine` 的 pageId/moduleId/applicationId/topUnit/pageDefinition/appPageDefinition/dataStructure/pageTag/deleted/sourceId，E07 | 活动草稿；全部未删除、没有草稿的最新有效正式对象补归档；不以“是否被引用”作为收集门槛 | 正式 PageDefine，不取未发布草稿 | 写 PageDraft 和 workspace 增量；不调用页面发布。同项目恢复草稿，不能覆盖正式 PageDefine |
| React 页面 / page | 同一页面身份；实际`pageDefinition`或`appPageDefinition`的config.source和可选modules源码，fileType=react-page，E08 | 原生页面行及真实定义字段，source/modules保留原位置，无额外元数据字段 | 对应正式页面原生行的源码与定义 | 保留source/modules原字符串，不对子串做ID替换；结构化绑定由page adapter处理。默认采集只提取静态路径，动态表达式原文保留；跨项目导入仅记录无法自动重写的路径事实 |
| 接口 / api | `OptApiDraft` / `OptApiInfo` 的 optApiId/moduleId/applicationId/topUnit/dataOptDescJson/schemaProps/extProps/routeUrl/taskType/taskCron/deleted/sourceId，E09 | 当前草稿；无草稿的全部有效正式接口补归档 | 正式 OptApiInfo | 写 OptApiDraft，不立即发布/运行接口；保留设计调度配置，不复制 lastRunTime/nextRunTime 等运行进度 |
| 流程 / flow | `FlowInfo(flowCode,flowVersion)`、flowState/flowJsonDesc/moduleId/topUnit/applicationId/firstNodeId/expireCallApi；`NodeInfo`、`FlowTransition`，E10、E11 | 版本0草稿；无草稿对象补有效正式版本，另补必要精确版本 | 复用运行领域有效定义校验；正版本且状态B、未删、firstNode有效是已确认底线，E11；不能仅取最大正版本 | 写版本0和开发图；不写流程实例，不把源正式 node/trans 关系直接伪装目标正式关系；发布时由既有领域机制重建。恢复也只改草稿 |
| 流程模块上下文 / flow-role、flow-organize、flow-stage、flow-variable | `FlowRoleDefine(moduleId,roleCode,formulaCode)`；`FlowOrganizeDefine(moduleId,roleCode)`；`FlowStageDefine(moduleId,stageCode,expireCallApi)`；`FlowVariableDefine(moduleId,varName,defaultValue)`，E12 | 全部项目及通用模块定义 | 当前配置 CURRENT | 仅增量写所选条目；复合键重建、局部代码保留；模块绑定后同局部代码不同定义冲突。追加禁止调用旧 `importFlowContextDefines` 的 delete-all，E04 |
| 表设计 / table | `TableStruct.tableId/serviceId/metadataJson/tableName/tableType/viewSql/publishStatus/sourceId`；实体没有 applicationId/topUnit，属于全局服务共享草稿，E13 | 与项目引用相关的草稿及可获得正式基线；需证明归属/授权，不能扫租户全部表 | MetaTable/Column/Relation 是正式来源，不用 TableStruct 代替 | 一期仅真正NEW的来源TableStruct新key CREATE/CREATED，以及既有可信CREATED映射对应的显式UPDATE；复用正常 `assertDataServicePower`、实际service W及全局草稿行锁/摘要CAS。BOUND共享表不CREATE/UPDATE，不自动生成缺失全局草稿；项目ER文档仍按所选内容追加。不执行DDL，不把 source baseline 写回 MetaTable |
| 表正式定义 / table | `MetaTable.tableId/serviceId/tableName/columns/relations/parents`；`MetaColumn(tableId,columnName)`，E14 | 分层 FORMAL_BASELINE，不制造真实业务库事实 | 已有正式元数据及依赖 | 源正式定义作 provenance，或绑定经校验的目标真实 metadata；默认不能写目标 MetaTable/Column，亦不能随机造“正式 tableId”满足接口引用 |
| 关系 / relation | `MetaRelation.relationId/parentTableId/childTableId/relationDetail`，E15 | 表草稿/ER明确关系，必要基线分层保存 | 正式 MetaRelation | 项目ER文档内所选关系随正常文档追加；全局formal relation仅绑定REUSE，不写MetaRelation或制造未来正式关系。relationDetail 是字段名对应，不改成字段UUID |
| 普通文档 / document | `ApplicationDocument.docId/applicationId/moduleId/docType/docName/docContent/deleted`；plan、requirement、tableDesign、ontology及合法扩展，E16 | 完整正文与允许扩展，包含无文件节点对象 | 无独立发布态的正文 CURRENT；ontology正式定义另见下行 | 保留类型；JSON按其声明结构转换，Markdown普通正文保留。普通文档用稳定docId，不按类型/名称吞并 |
| workspace / document（容器定义） | 同一ApplicationDocument的workspace singleton；数据库docContent字符串中的outer.fileTree含nodes、id/parentId/type/fileType/docType/remoteId/sortOrder及研发tombstones，归档docContent展开为JSON值，E02、E16 | FULL保存Document封套及结构化docContent，包括原控制字段作为历史正文；真实单例缺失仅WARN、不合成PO、仍采无节点对象。PARTIAL不携workspace Document/全文树，只`.locode/workspace-nodes.json`所选节点及必要祖先原生数组 | FULL原生Document仅组织上下文；未发布设计对象及节点在manifest排除，不据原树发布它们。RELEASE PARTIAL同样不带完整Document | 导入提交“目标现状＋节点增量”，保留未选节点/目标回收站/目标映射；恢复研发结构但受共享/运行保护。apply清理并重建目标workspaceSync/receipt/outbox/nodeRevision/contentRevision，不运行或迁入源archiveSources。来源映射只使用新持久表 |
| 派生统计singleton / document（排除） | testStats 为唯一其他已确认singleton；确定性docId取 applicationId/docType 的MD5，E16 | 已确认是派生测试运行统计缓存，正文不入包；coverage明确 DERIVED_TEST_STATISTICS_CACHE + INFO，不ERROR。页面/API测试设计与正常测试文档保留 | 同样排除，不能伪称发布内容 | 不导入、不覆盖目标缓存；测试设计不能因名称带test而被泛删 |
| 本体 / ontology | 草稿为docType=ontology的 ApplicationDocument；正式 `OntologyDefine(ontologyId,version)` 含scope、definitionJson、dependencyHash、sourceDraftId，E18、E20 | 草稿及必要正式基线；文档ID与本体逻辑身份分开记录 | 当前有效不可变正式定义＋必要精确版本；不是草稿文档冒充正式本体 | 写真实关联文档对应的目标scope草稿，清源修订/审核/发布回执，由正常文档guard生成目标修订。RELEASE通过实际sourceDraftId选中关联文档，并核类型/模块/应用范围一致，以formal.definitionJson(B0)作导入候选shadow正文；开发源仍D1。sourceDraftId仅正式合并定义的主文档，RELEASE所选分组文档若没有真实正式关联证据则精准ERROR，须改从CURRENT导入或调整选择，不能混B0/D1或静默丢节点。无真实/未选来源文档同样ERROR，不伪造来源文档身份，不写正式OntologyDefine或未来formal mapping。归档字节不因shadow改动 |
| 本体依赖索引 / ontology定义的派生证据 | `OntologyDependency` 的 ontologyId/version/fromType/fromId/toType/toId/dependencyKind/requiredVersion/verificationState，E18、E21 | 来自已验证正式定义或从定义解析；说明来源 | 同正式定义冻结的真实依赖，不假定DB保存历史索引 | 不直接写目标正式依赖索引；正常领域发布后重建。E21确认索引仅保留最新版本检索，历史依赖须从不可变definitionJson恢复 |
| 项目角色 / role | `RoleInfo.roleCode/roleType/topUnit/applicationId`，E22 | 项目 S 角色完整定义；RolePower或流程RO节点明确引用的D/F等租户/内置角色，只按ID读取并核对实际归属，作为外部绑定；不枚举租户角色或成员 | CURRENT | 追加选中项目角色，映射roleCode；恢复若移除角色仍被UserRole引用则阻断，不调用级联删除用户分配的方法 |
| 角色权限 / role（权限配置） | `RolePower(roleCode,optApiId)`＋powerType=A/M＋optScopeCodes，E23 | 与本项目API/模块相关的权限；不能仅从草稿API列表收集 | 当前权限，不丢仅有正式API的授权 | A 的optApiId映射api；M映射module且scope必须null；复合键重建。仅处理选中关联；绑定已有角色不能授权整角色权限覆盖 |
| 接口数据范围 / data-scope | `OptDataScope.optScopeCode/moduleId/filterCondition`，E23 | 项目模块范围定义 | CURRENT | scope主键分配/复用、moduleId映射；RolePower逗号列表逐项转换，null/空与all保留语义。filterCondition是SQL where片段，`[表名.字段]`为列引用、`{currentUser\|userUnits\|…}`为上下文占位符；不任意替换，扩展动态引用待分类 |
| 应用资源关系 / resource-binding | `ApplicationResources(applicationId,resourceId)`、topUnit/resourceType/associationType/asDefault，E25 | 项目引用关系；类型1服务、2字典、3规则、4表达式 | CURRENT及相关非敏感定义 | APPEND作为KEEP_TARGET来源上下文，不生成来源mapping、不写目标ApplicationResources或改变默认关系。所选设计的实际资源引用仍逐项绑定已授权兼容目标，并由实际目标关联证明R/W；缺资源使用正常UI准备，源关系不能授予目标权限 |
| 数据与服务 / service | `DataService.serviceId/topUnit/serviceType/serviceUrl/username/password/extProps`，E26 | 仅项目实际引用的允许定义摘要；秘密排除 | 同样非敏感定义与引用 | 一期只绑定已有授权服务；不复制连接、不修改共享定义。serviceUrl/extProps可能内嵌秘密，须白名单而非只删password |
| 字典 / catalog | `DataCatalog.catalogCode/topUnit/fieldDesc/sourceId`；`DataDictionary(catalogCode,dataCode)`含parentCode等，E17 | 相关类别与条目非敏感定义，不是业务表数据 | CURRENT | 绑定已有且兼容的类别；保留类别作用域内dataCode/parentCode树，不把条目业务代码随机重编；一期不创建/覆盖共享字典 |
| 规则 / rule | `DataCheckRule.ruleId/topUnit/ruleType/ruleFormula/ruleParamDesc/faultMessage/sourceId`，E26 | 实际引用的非敏感定义 | CURRENT | 绑定已有授权且兼容规则；规则脚本/表达式普通文本不做全文替换，必要动态引用不明则阻断 |
| 权限表达式 / formula | `RoleFormula.formulaCode/topUnit/roleType/roleFormula/sourceId`，E26 | 实际引用的非敏感定义 | CURRENT | 绑定已有授权兼容表达式；不因同名而更新全局定义，FlowRoleDefine.formulaCode显式转换 |
| 语言资源 / i18n | `I18nMessage(applicationId,msgKey)`、msgValue，E24 | 全量项目条目；部分交换仅必要或显式选择条目 | CURRENT | applicationId改目标，msgKey保留局部语义；相同键不同内容冲突，不能随机改键或批量清空。msgValue编码/语种拆分目前未由实体证明，按原字符串保留并待真实样例核对 |

## ReferenceAdapter 的明确路径

以下路径以数据库原生实体JSON为主体；其中嵌入的编辑器图也保持原属性，不在Git读写时转换文件格式。`[*]` 是数组匹配，`{key}` 是字典键匹配，仅指已声明结构，不能变成“在任意JSON递归寻找同名字段”。adapter必须共享 extract/rewrite/validate 规则；主键转换仅在导入，目标写入前检查必要引用闭合。定义中的来源主键、provenance与审计用户不是自动执行目标授权。

| 建议adapter / 路径 | 类型与转换规则 | 确认程度 / 证据 |
| --- | --- | --- |
| ApplicationReferenceAdapter：`$.applicationId`、`$.topUnit` | 执行上下文固定为真实目标，不相信包归属；应用主体导入不更新 | 已确认字段E05，处理为合同 |
| ApplicationReferenceAdapter：`$.appSetUp.pageCode`、`$.appSetUp.loginPage.id`、`$.appSetUp.frameworkPage.id` | 当前配置中的page引用；loginPage/frameworkPage使用`{source:'builtin'或'platform',id}`对象，仅source=platform的静态id提取和映射，builtin稳定ID不产生页面依赖。缺失/null/空字符串表示未配置，运行端采用内置默认；旧字符串原样保存和同项目恢复，默认提取不发字段值诊断。PARTIAL描述容器不携带appSetUp；追加导入保留目标运行配置，即使来源为FULL也不覆写目标登录页、框架页或业务入口 | E36的应用入口与settings实际生产/消费；共享提取器只处理明确路径及来源类别 |
| ApplicationReferenceAdapter：`$.logoFileId` | EXTERNAL_FILE typed引用；保留来源描述字段，不读取文件记录/附件字节，跨项目绑定须由实际文件权限证明 | E05及S03应用白名单；S07实际proof，不能用包内声明代替目标证据 |
| ModuleReferenceAdapter：`$.preModuleId`、`$.pageCode` | preModuleId等于同一原生行applicationId时表示应用根，导出不构造实体module依赖，导入固定为目标applicationId；其它值仍绑定实际module。pageCode绑定page；moduleConfig只能按已声明形态细分 | 字段已确认E06；菜单创建实际以applicationId表示根，不要求存在同ID的ModuleInfo |
| DocumentReferenceAdapter：`$.moduleId` | 值等于同一原生文档applicationId时表示应用根上下文，导出不构造实体module依赖，导入固定为目标applicationId；其它非空值仍绑定真实module，COMMON仍映射目标唯一通用模块。实际文档根归属由applicationId证明，显式外应用/租户仍拒绝；不按显示名、字符串子串或运行变量猜根 | ApplicationDocument归属字段及应用级文档实际保存；应用根识别只用于明确声明的持久模块上下文路径，不递归猜任意同名字段 |
| PageReferenceAdapter：`$.moduleId`、`$.applicationId`、`$.topUnit`、`$.pageDefinition.moduleId`、`$.appPageDefinition.moduleId`、`$.dataStructure.moduleId` | 顶层及页面定义/数据结构顶层moduleId绑定真实module；等于原生行applicationId的模块上下文视作应用根，固定为目标applicationId，不构造假module依赖。applicationId/topUnit使用真实目标；嵌套普通组件配置同名字段不推断为模块 | 已确认E07及实际原生页面定义 |
| PageReferenceAdapter：`pageDefinition/appPageDefinition/dataStructure`中的导航、action、fetch、绑定 | 必须由页面schema/组件contract提供准确路径与discriminator；不能因为字段叫pageId/apiId就通改 | **待实测/冻结路径**；E01仅是现有全局字段名实现，不能作为完整page契约 |
| PageReferenceAdapter：菜单对象`refId`＋`type`；`sourceKey`的`file/schema/action/fetch:<fileId>[:suffix]` | type=file→文件、application→应用、menu→模块；sourceKey仅映射对应file段 | E01:43～55确认旧实现语法；真实页面所在位置及文件段究竟nodeId/remoteId须T01/现有fixtures确认，未确认前不扩大匹配 |
| GatewayReferenceAdapter：`$.schemaProps.gatewayEditorDocument.id`、`$.schemaProps.gatewayEditorDocument.meta.moduleId` | 文档id声明为自身optApiId，复用自身api绑定；meta.moduleId绑定真实module。顶层api.moduleId及该meta路径等于原生applicationId时视作应用根，固定为目标applicationId。节点局部id、普通config.id、SQL/脚本/表达式不按文本替换 | E03:241～243、E27:35～42、126～129及GatewayDocumentSchema实际持久形态 |
| GatewayReferenceAdapter：`$.dataOptDescJson.nodes[*].callParams.optApiId`，仅调用API节点；编辑器`$.nodes[kind=call-module].config.optApiId` | api；循环调用允许先分配全部ID后转换 | E27:79～93确认config→callParams；E28:call-module第5～6行确认字段，后端type由contract映射，不能只凭字符串label |
| GatewayReferenceAdapter：query/update等数据库节点`callParams.tableId`；编辑器`nodes[kind=query/update].config.tableId` | 模板导入将声明的tableId映射到已证明归属和服务权限的目标表；包内有DRAFT时可创建或再次导入表草稿，来源FORMAL_BASELINE仅为溯源，不要求目标已发布，不写正式元数据或执行DDL。包外未知表不得通过NEW绑定；只有正式定义的来源仍须绑定真实目标正式表及列合同 | E28:query第19～25行、update第25行；ER文档的`sources.metadata.id`及`metadataRelationId`仍只绑定真实目标正式元数据 |
| GatewayReferenceAdapter：dictionary节点`callParams.catalog` / `nodes[kind=dictionary].config.catalog` | catalog；静态字符串可绑定转换，运行包装保留原文，导入对无法自动重写的引用路径给迁移诊断；不解包constant/function/expression | E28:dictionary第5～10行及共享OptNodeParamUtil运行包装判定 |
| GatewayReferenceAdapter：create-flow节点`callParams.flowCode` / `nodes[kind=create-flow].config.flowCode` | flow；workTeam/flowOrganize键是模块上下文局部roleCode，值中的用户/机构为运行表达式，不能导入用户行 | E28:create-flow第11～49行；动态值解析规则待后续适配 |
| GatewayReferenceAdapter：`task-list` / `flow-query` 的 `queryParams.flowCode`，后端对应 `taskList` / `flowQuery` | flow；仅此可选过滤字段形成引用，无flowVersion定义版本依赖。普通map与list-as-map可提取实际生效的静态字符串；同key取最后项且template优先。缺省/null/空过滤、运行整map包装和动态flowCode原文保留。默认采集不发参数诊断，导入独立标记不能自动重写的路径；其余查询值、表达式和图内局部ID不推断为引用 | 真实TaskListOperation/FlowQueryOperation、OptNodeParamUtil与查询DTO/DAO的FLOW_CODE过滤合同；共享静态判定不解释表达式合法性，variable-template/json-string-template等真实运行包装不解包，constant/function/expression不作为运行包装 |
| GatewayReferenceAdapter：check规则列表ruleId、user/unit-filter的formulaCode、job.upstreamDeps | rule/formula/api；按对应contract路径和值类型处理 | 字段存在可定向核对E28目录；每种实际形态列入S07，不能当已完整实测 |
| FlowReferenceAdapter：`$.moduleId`、`$.expireCallApi`；`$.flowJsonDesc.nodeList[*].expireCallApi`、`subFlowCode` | module/api/flow；明确子流程精确版本依赖须同时保留版本选择证据 | E10；subFlow精确version字段形态未由实体确认，待真实图与引擎规则 |
| FlowReferenceAdapter：C节点`nodeList[*].optCode`、`nodeList[*].optParam.viewPageId` | page；办理页唯一来源是optCode，不能误造optParam.pageId | **已确认**E29:12～27、57～65；现E01缺optCode/viewPageId |
| FlowReferenceAdapter：D(C)节点`optCode` | api，必须按nodeType=D且optType=C判别 | NodeInfo及共享原生提取器E10/E30支持这一形态；真实调用节点断言仍须S07，不对所有optCode作page映射 |
| FlowReferenceAdapter：nodeId/firstNodeId、transId/startNodeId/endNodeId | 原生图内拓扑一致；正式node/trans是发布生成的存储键，目标草稿另生成原生关系，不改变nodeCode语义 | E11:17～66、E30；Git保留原生字段，不能用全局UUID文本替换 |
| FlowContextReferenceAdapter：`flowRoles[*].moduleId/formulaCode`、其他三个数组moduleId、`flowStages[*].expireCallApi` | module/formula/api；roleCode/stageCode/varName按模块局部scope保留 | E12、E04；流程NodeInfo.roleCode按roleType判定上下文或外部角色，**具体枚举待实测** |
| TableReferenceAdapter：`$.serviceId`、`$.metadataJson.columns[*].checkRuleId`、`referenceType/referenceData` | service/rule；referenceData须由referenceType判别，不能总当catalog | E13/E14；枚举和动态形态待真实样例，E01的referenceData→catalog不是完整合同 |
| TableReferenceAdapter：ER `tables[*].sources.draft.id`、`sources.metadata.id`、`sources.physical`；relations的parentTableId/childTableId/metadataRelationId | draft/formal来源分层，formal不可伪造；关系两端表定义闭合，physical只作来源说明 | E14、E15；ER文档顶层tables形态与所有关系字段需用现有TableDesignJsonUtils及fixtures核对 |
| TableReferenceAdapter：`relationDetail.{parentColumn}`及值childColumn | 两边是物理/字段业务名称，不重编ID；物理表重命名不在一期 | E15、E14的TableDesignJsonUtils关系转换 |
| RoleReferenceAdapter：`$.roleCode`、RolePower`$.optApiId/$.powerType/$.optScopeCodes` | role；A→api、M→module；scope逗号列表逐项data-scope，null/空/all保留；M必须null | **已确认**E22/E23，不能复用E01中optApiId总映射api的规则 |
| DataScopeReferenceAdapter：`$.moduleId`、filterCondition | module；filterCondition按SQL片段及已声明上下文占位符处理，表/字段名和普通业务常量保留 | E23的OptDataScope:35～36确认基本语法；扩展机构/权限表达式内动态平台引用待实测 |
| OntologyReferenceAdapter：`$.scope.topUnit/applicationId/moduleId`、存储ontologyId、sourceDraftId | scope固定目标；存储ID重算，slug及对象/属性/关系局部id保留；docId映射 | E18/E20 |
| OntologyReferenceAdapter：`objects[*].key.source`、`objects[*].properties[*].source`、`links[*].source`、`actions[*].implementation` | 按source.kind，显式tableId/relationId/optApiId/flowCode/pageId转换或绑定；只有flow的正整数version用于选择精确流程定义。表/关系原生摘要、API/page原生发布时间或摘要等version是来源绑定receipt，正文及依赖version保留，但不能拿它匹配包definitions.version或据此制造历史定义；目标原生receipt验证未覆盖则导入阻断。column.version是列摘要，只保留列证据，不当table定义版本。checkRuleId单独rule引用 | E21:338～365、392～420保存kind:id@version；S03采集与S04闭合按kind区分，S07须证明真实目标原生版本。更多lifecycles/projections逐项补齐，不宣称已有统一adapter |
| OntologyReferenceAdapter：`provenance.{category}.{elementId}.requirementRef` | requirement文档ID按真实字段转换，hash是来源版本证据；局部elementId不改 | E21:370～385、636～669；实际requirementRef字段需与schema/fixture核对 |
| OntologyReferenceAdapter：`x-design-review`、`x-publish-review`、`x-draft-revisions`、version.state | 导入清源审核/发布和源草稿修订证据，按目标领域生成待审核状态；不能仅改一个state就保留批准回执 | E21:231、E31；新审核必须经既有领域流程 |
| DocumentReferenceAdapter：`$.moduleId`、`$.applicationId`、docContent | plan/requirement保留Markdown字符串；其它docContent归档为JSON值，导入按ontology/tableDesign专门adapter处理并序列化写回数据库；Markdown代码/URL不盲替换 | E08/E16 |
| WorkspaceReferenceAdapter：`.locode/workspace-nodes.json[*].id/parentId/remoteId`、FULL原Document的tombstones | 节点与领域ID分别映射；PARTIAL只保留所需节点和结构祖先，导入不执行来源tombstone删除；FULL历史正文允许原archiveSources存在，apply不执行或迁入该旧映射 | E02/E03；可信作用域归新来源映射合同 |
| ResourceBindingReferenceAdapter：resourceId＋resourceType、associationType/asDefault | 类型1/2/3/4分别service/catalog/rule/formula，真实目标授权；R/W不提升 | **已确认**E25；E01把resourceId总映射service不能直接复用 |
| DictionaryReferenceAdapter：catalogCode、dataCode、parentCode | 映射类别，保留条目局部代码和树；一期目标共享资源只读绑定 | E17 |
| I18nReferenceAdapter：applicationId、msgKey/msgValue | applicationId固定目标；msgKey/msgValue保持，不把消息文案内UUID当引用；必要消息键按声明页面绑定收集 | E24；页面实际消息键路径待实测 |

默认`extract`只记录已声明静态引用，供交换包形成正向依赖闭包：选择类别页面时纳入它使用的API/表/资源，不因申请页面也使用该API就反向纳入申请页面。不发dynamic/unknown/required/value语法诊断，不执行或校验表达式。Git保存/恢复/正式版本标记不以引用完整性判断是否合法。跨项目导入独立使用`extractForImport`，仅对无法自动重写的引用路径记录`import.reference.path_unresolved`迁移事实；普通正文中出现旧ID是合法负例。没有绑定的必要正式表或外部资源不能仅改ID后显示成功。

## 第 5/6 类负面断言

| 排除对象 / 字段 | 包与写入断言 | 核对依据/验证准备 |
| --- | --- | --- |
| 用户、机构、成员、UserRole | 不作为包objects/definitions或附件写入；恢复删角色遇UserRole引用阻断，既有分配主键和值不变 | UserRole实体E32；旧RolePowerManagerImpl.deleteRole会删UserRole，E22，禁止直接调用 |
| FlowInstance、NodeInstance、FlowWorkTeam及运行变量/阶段/机构 | 不导出实例ID、任务状态、人员分配及运行行；恢复/导入不改既有行；definitions中的Flow*Define是设计，不能以类名前缀混淆 | E33区分Define与运行PO |
| FileFolderInfo、文件记录与附件字节 | 不打进ZIP、不复制到目标文件服务；设计中外部file引用保留诊断/绑定。workspace文件节点不是附件FileInfo行 | E34、旧ApplicationVersionManagerImpl:300～329已有附件通道，必须移除本期入口 |
| 业务服务中的类别/申请等业务行 | 包只有结构/允许定义，不含SELECT导出的业务行；版本操作前后业务主键、类别、状态、实例关联和值不变 | OA准备B0后先完成业务提交/审批，再建立基线；正常业务增量单列 |
| 真实物理表/索引/约束 | Git恢复/包导入期间DDL调用次数为0，schema指纹不变；源formal baseline不写成目标MetaTable事实 | E13/E14；正常T01领域表发布所需DDL属于fixture准备，须与本断言分开 |
| API运行进度、调度执行记录、缓存、outbox | API真实lastRunTime/nextRunTime、JobRun/流程实例回执和testStats缓存不归档；设计taskType/taskCron保留。FULL原workspace正文中控制字段仅作历史冻结，apply不执行或复制来源保存队列/回执 | E09；版本操作持久记录/来源映射属于控制数据，不递归入项目包 |
| secret、运行身份 | Token、密码、带凭据URL/extProps、Git本地路径不得入包；审计用户仅作来源说明，不创建用户；imGroupId/logo附件不据包重建运行关系 | E05/E26；允许字段白名单与真实配置样例需S02/S03核对 |

不变断言同时比对行数和关键字段，不能仅统计行数。正常登录、审计及本次操作回执可有预期增量，不能将其当成“版本内容全部属于第5类而禁止记录”。本期没有运行态完整回滚承诺。

## 当前 S01 fixture 与 S03/S07 扩充验收目标

当前已落盘的是 [project-version-v2测试资源](../../../locode-platform-core/src/test/resources/project-version-v2/README.md) 中FULL/PARTIAL两份规范化最小fixture及命令/预期向量，它们不是TestDB对象，也不是完整实际数据库采集证据。当前schema/契约脚本实际检查范围以该README及根代理记录的真实结果为准，不能从下面清单推断每条已创建或已校验。

下表明确是 **S03/S07扩充领域验收目标**，供实际原生采集器和ReferenceAdapter实现时补齐。它不表示S01已覆盖adapter、领域发布、DB事务、性能或远端Git。真实OA仍按T01执行，恰好三页面、六组接口、两表、一步人工审批；特殊工件由文件fixtures补充。

扩充时复用一份可重复生成的FULL DRAFT基础包，从同一身份集合派生RELEASE和“类别目录”PARTIAL；再补B/C目标映射与少量单因素非法变体，避免维护互不相关的大批正文。源tuple变体同时覆盖复合字段超过128、合法长标量及原值以sha256:开头的场景，断言完整sourceKey/targetKeyJson和命中比对，不靠截短字段通过校验。

| S03/S07建议扩充对象清单 | 后续必须补齐的内容与断言，非当前完成清单 |
| --- | --- |
| application一个；common和普通业务module各一个 | 不含真实tenant/secret；业务module的preModuleId/pageCode可选明确引用；common目标公式可验证，目录与module ID明显不同 |
| 普通page一个、react-page一个、仅正式且无草稿page一个 | 普通page的DRAFT/PUBLISHED使用同一objectKey且正文故意不同；React source/modules含普通旧ID文本负例；formal-only页面未被任何配置引用也必须被FULL采集 |
| api两个 | 正常API引用类别表和外目录公共API；两API相互调用形成最小循环，验证身份可预分配；dictionary节点用真实字段catalog，附静态字符串和不能自动迁移的运行包装变体 |
| flow一个 | 同objectKey含版本0草稿与一个有效正式定义；三个结构节点、一个人工步骤；C.optCode、optParam.viewPageId以及节点/流转拓扑明确，普通nodeCode不被重编 |
| 四种Flow*Define各一个 | 模块局部roleCode/organize角色/stageCode/varName包含重复局部字符串以证明类型隔离；formulaCode与expireCallApi有明确绑定 |
| document：requirement、tableDesign、testStats负例各一个；workspace结构一份 | requirement含普通旧ID/URL负例；ER文档明确sources；testStats明确排除+INFO，测试设计文档保留；FULL workspace保留空目录、原控制字段、一个tombstone且未带对应活动正文；PARTIAL不带完整树 |
| table两个、relation一个 | 显式证据配对同逻辑表DRAFT/FORMAL_BASELINE；列columnName/checkRuleId、两表关系及局部字段名；另做“同名但不同来源ID且无配对证据”诊断变体，不把错误数据放成功fixture |
| ontology一个及其草稿文档身份 | DRAFT/PUBLISHED定义、scope/slugs、table/page/api/requirement精确来源与审核回执；按目标storageId可预期，清源回执；派生依赖不写目标正式索引 |
| S项目role一个、A/M RolePower各一项、data-scope两个 | A逗号scope列表逐项映射；M.optApiId故意与API旧ID形似但映射module；另有null/空/all变体，M带scope为拒绝变体 |
| service/catalog/rule/formula各一个、各自必要resource-binding | 只放非敏感定义；catalog含两条parentCode树；目标已有兼容绑定，R/W不提升；缺资源/错误类型/越权为非法变体 |
| i18n条目两个 | 相同语义msgKey在不同应用不会串；msgValue保留旧ID文本；目标已有同键不同内容冲突，不靠改键解决 |
| B、C映射与目标保留哨兵 | 同包各自targetId不同但typed引用闭合；B既有无关page/上下文/权限不在更新集合；分批PARTIAL复用共同依赖；源A/D相同旧ID不串对象 |

S03/S07扩充的最少拒绝变体覆盖：重复objectKey、同一对象重复定义身份/版本、未声明path/pointer、缺必要精确定义、PARTIAL企图Git全量恢复、空SELECTED、悬空引用、错误resourceType、M权限带scope、目录父子循环、包内秘密字段、来源不同但旧ID相同的错误复用、摘要命中但完整来源tuple不匹配。每个变体只改一个因素并断言明确诊断，不为了当前实现能读而保留旧格式回退。

## 尚未闭合的字段与后续交接

| 待核对项 | 必须取得的证据 | 对当前S01的影响 |
| --- | --- | --- |
| page/React内部导航、action、fetch、消息键、sourceKey真实位置 | 现有页面contracts＋现有fixtures＋T01实际保存正文；记录精确JSON路径/discriminator和值类型 | 不能写“全部页面引用已支持”；S03收集、S07适配前补齐 |
| moduleConfig与appSetUp分类 | appSetUp的14个运行键已由ApplicationConfigurationFields/活动调用者确认，含loginPage、frameworkPage及pageCode，见E36；moduleConfig、mobile/optAgent其他扩展仍需producer/consumer证据 | Git FULL appSetUp完整JSONObject直接序列化，未知扩展、旧类型、空对象和null原样保留；顶层IM运行身份不进入包。内容交换/导入采用独立迁移合同；正式版本标记不重复字段值/类型校验。同项目Git恢复完整替换历史appSetUp，PARTIAL仅应用描述；追加导入保留目标配置 |
| 草稿表/正式表身份配对及共享影响 | ER sources、TableStruct发布/恢复接口与真实服务metadata映射；共享项目权限 | 同名无证据不配对；formal目标只能真实绑定/待发布诊断 |
| 流程精确子版本、roleType/局部角色、D(C)调用 | 实际最小流程图、发布输出和运行选择规则 | 不能把所有roleCode作为系统角色，不能仅正版本最大值选发布 |
| referenceType/referenceData、规则/表达式动态引用 | 真实列定义、规则contract和目标资源兼容证据 | 未能判定必需引用则阻断；不采用全文replaceAll |
| ontology全部projection/lifecycle/requirement来源路径 | 已有schema/validation/正式definitionJson与依赖构建函数逐项对照 | 历史索引非历史正文，不直接导入OntologyDependency行 |
| i18n msgValue编码 | I18nMessage API真实记录与页面消息键使用 | 没有语言字段就不臆造language复合主键，保留msgValue原值 |
| scope实际字段长度 | OptDataScope:22/31标length=16，但:24使用UUID22生成；需核对现有平台SQL及真实DB列长度 | 不臆测现库已截断/已兼容；分配ID前核对，不能为绕过约束临时截短UUID |

S01规范化fixture可冻结上述已确认实体边界与诊断规则，不能提前宣称S03全量采集、S07引用覆盖或S11追加事务完成。新增adapter的实现以最终schema枚举和路径注册表为唯一规则源，旧WorkspaceReferences只是替换对象之一。

## 源码证据定位

路径均相对仓库根。定位是本次核对时的行号，后续改代码需同步维护。Java路径统一前缀 `locode-platform-core/src/main/java/net/locode/platform/`；下面链接直达真实文件。

| 编号 | 文件与定位 |
| --- | --- |
| E01 | [application/utils/WorkspaceReferences.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/WorkspaceReferences.java)：12～27字段表，31～84递归转换；资源/RolePower/NodeInfo场景不能照此泛化 |
| E02 | [application/utils/WorkspaceFilePaths.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/WorkspaceFilePaths.java)：paths按实际父子树校验；[application/service/impl/ProjectSnapshotManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotManagerImpl.java)：原生BODY、nodes索引、PARTIAL单例排除。原WorkspaceArchive v1已在S03/S04移除 |
| E03 | [application/service/impl/ProjectSnapshotDatabaseLoader.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotDatabaseLoader.java)：load只读平台库；[ProjectSnapshotManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotManagerImpl.java)：assemble选择与正向闭包。原WorkspaceVersionArtifacts v1已移除，不作为新合同依赖 |
| E04 | S01审计的旧ExchangeManagerImpl包含整体应用写入、共享资源写入和流程上下文delete-all；定向检索已确认无活动controller调用，S08前已移除旧接口、实现与专用死测试，不作为新导入合同 |
| E05 | [application/po/ApplicationInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/po/ApplicationInfo.java)：21～85 |
| E06 | [application/po/ModuleInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/po/ModuleInfo.java)：19～21通用模块，25～90字段 |
| E07 | [page/po/PageDraft.java](../../../locode-platform-core/src/main/java/net/locode/platform/page/po/PageDraft.java)：20～84；[PageDefine.java](../../../locode-platform-core/src/main/java/net/locode/platform/page/po/PageDefine.java)：21～85 |
| E08 | [page/po/PageDraft.java](../../../locode-platform-core/src/main/java/net/locode/platform/page/po/PageDraft.java)、[PageDefine.java](../../../locode-platform-core/src/main/java/net/locode/platform/page/po/PageDefine.java)：pageDefinition/appPageDefinition/dataStructure为原生JSONObject，数据库仍存JSON文本；[ProjectSnapshotManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotManagerImpl.java)：原生序列化按对象展开后PrettyFormat，不拆React源码或modules，源码字符串原样保留。旧WorkspaceArtifactCodec不属于当前归档链 |
| E09 | [dde/po/OptApiDraft.java](../../../locode-platform-core/src/main/java/net/locode/platform/dde/po/OptApiDraft.java)：25～159；[OptApiInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/dde/po/OptApiInfo.java)：29～164 |
| E10 | [workflow/po/FlowInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowInfo.java)：23～118；[NodeInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/NodeInfo.java)：16～36、111～155、263～265；[FlowTransition.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowTransition.java)：16～44 |
| E11 | [workflow/service/FlowPublicationDigest.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowPublicationDigest.java)：17～66；[service/impl/FlowDefineImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowDefineImpl.java)：263～296发布生成正式定义并标正常 |
| E12 | [workflow/po/FlowRoleDefine.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowRoleDefine.java)：18～34；[FlowOrganizeDefine.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowOrganizeDefine.java)：18～26；[FlowStageDefine.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowStageDefine.java)：18～46；[FlowVariableDefine.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowVariableDefine.java)：19～39 |
| E13 | [resource/po/TableStruct.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/TableStruct.java)：39～88、126～137、296～302、320～354 |
| E14 | [resource/po/MetaTable.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/MetaTable.java)：31～109、324～327确定性ID；[MetaColumn.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/MetaColumn.java)：23～31、89～119；[application/utils/TableDesignJsonUtils.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/TableDesignJsonUtils.java)：83～87 sources、226～236字段关系、256～303 metadata关系 |
| E15 | [resource/po/MetaRelation.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/MetaRelation.java)：30～50 |
| E16 | [application/po/ApplicationDocument.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/po/ApplicationDocument.java)：29～91、97～111 singleton；只有workspace/testStats是singleton |
| E17 | [resource/po/DataCatalog.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/DataCatalog.java)：20～80；[DataDictionary.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/DataDictionary.java)：17～61 |
| E18 | [ontology/po/OntologyDefine.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/po/OntologyDefine.java)：26～73；[OntologyDependency.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/po/OntologyDependency.java)：24～65 |
| E19 | 复合局部键证据见E12、E14、E17、E24；没有统一“所有ID都UUID22”的事实 |
| E20 | [ontology/utils/OntologyIdentity.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/utils/OntologyIdentity.java)：8～16；[service/impl/OntologyManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/service/impl/OntologyManagerImpl.java)：211～260目标scope/正式定义保存 |
| E21 | [ontology/service/impl/OntologyManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/service/impl/OntologyManagerImpl.java)：231、338～420来源，442～456最新索引，459～669各依赖构建 |
| E22 | [system/po/RoleInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/system/po/RoleInfo.java)：20～45；[system/dao/RoleInfoDao.java](../../../locode-platform-core/src/main/java/net/locode/platform/system/dao/RoleInfoDao.java)：43～45项目S角色；[system/service/impl/RolePowerManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/system/service/impl/RolePowerManagerImpl.java)：82删UserRole |
| E23 | [dde/po/RolePower.java](../../../locode-platform-core/src/main/java/net/locode/platform/dde/po/RolePower.java)：18～41；[OptDataScope.java](../../../locode-platform-core/src/main/java/net/locode/platform/dde/po/OptDataScope.java)：21～41；[system/service/impl/RolePowerManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/system/service/impl/RolePowerManagerImpl.java)：320～351类型/scope校验；[dde/dao/RolePowerDao.java](../../../locode-platform-core/src/main/java/net/locode/platform/dde/dao/RolePowerDao.java)：20～29跨草稿/正式API及模块归属 |
| E24 | [resource/po/I18nMessage.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/I18nMessage.java)：18～38；[resource/service/impl/I18nMessageManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/I18nMessageManagerImpl.java)：28～49项目查询 |
| E25 | [application/po/ApplicationResources.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/po/ApplicationResources.java)：22～54类型及R/W |
| E26 | [resource/po/DataService.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/DataService.java)：32～76；[DataCheckRule.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/DataCheckRule.java)：23～71；[RoleFormula.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/RoleFormula.java)：21～57 |
| E27 | [application/service/impl/ProjectSnapshotReferences.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotReferences.java)：api分支同时按原生dataOptDescJson及schemaProps.gatewayEditorDocument真实路径提取；[workspace/gateway-codec-contracts.json](../../../locode-platform-core/src/main/resources/workspace/gateway-codec-contracts.json)：声明节点kind/backendType与具体字段合同。旧WorkspaceGatewayCodec不属于Git读写链 |
| E28 | [schema/contracts/gateway/nodes/call-module.ts](../../../locode-www/packages/schema/contracts/gateway/nodes/call-module.ts)：5～6；[query.ts](../../../locode-www/packages/schema/contracts/gateway/nodes/query.ts)：19～25；[update.ts](../../../locode-www/packages/schema/contracts/gateway/nodes/update.ts)：25；[dictionary.ts](../../../locode-www/packages/schema/contracts/gateway/nodes/dictionary.ts)：5～10；[create-flow.ts](../../../locode-www/packages/schema/contracts/gateway/nodes/create-flow.ts)：11～49；同目录check.ts、user-filter.ts、unit-filter.ts须在S07逐项冻结 |
| E29 | [workflow/service/utils/PageBindingSupport.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/utils/PageBindingSupport.java)：12～27、57～65 |
| E30 | [application/service/impl/ProjectSnapshotReferences.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotReferences.java)：原生flowJsonDesc及nodeList/transList的已声明路径；[workflow/service/impl/FlowDefineImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowDefineImpl.java)：既有领域发布生成正式关系。旧WorkspaceFlowCodec不属于Git读写链 |
| E31 | [ontology/utils/OntologyDesignReview.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/utils/OntologyDesignReview.java)：14～22、37～61；[OntologyPublication.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/utils/OntologyPublication.java)：19～53 |
| E32 | [system/po/UserRole.java](../../../locode-platform-core/src/main/java/net/locode/platform/system/po/UserRole.java)：16～45 |
| E33 | [workflow/po/FlowInstance.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowInstance.java)、[NodeInstance.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/NodeInstance.java)、[FlowWorkTeam.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowWorkTeam.java)、FlowVariable/FlowStage/FlowOrganize，与E12的Define实体区分 |
| E34 | [file/po/FileFolderInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/file/po/FileFolderInfo.java)：17；原ApplicationVersionManagerImpl附件导出和正式表转草稿是S01审计对象，旧v1入口已移除。新loader不注入File/运行实例DAO，也不读业务数据库 |
| E35 | [application/service/impl/WorkspaceSyncManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/WorkspaceSyncManagerImpl.java)：613～614 validateIdentifier拒绝长度超过160的标识；634对nodeId调用该校验 |
| E36 | [application/utils/ApplicationConfigurationFields.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ApplicationConfigurationFields.java)：RUNTIME_FIELDS为logLevel/loginPage/frameworkPage/pageCode/powerLimit/heartbeat/i18n/useCss/cssCode/useJs/jsCode/useRoute/routeCode/publicApiDoc共14键，PAGE_REF_FIELDS为loginPage/frameworkPage；appSetUp.i18n为应用语言选择字符串（zh_CN／zh_TW／en_US），不是启用国际化的Boolean；当前applications运行端继续使用用户全局locale，本次不新增应用语言消费行为；[applications/App.tsx](../../../locode-www/apps/applications/src/App.tsx)按显式路由、appSetUp.pageCode、可访问菜单确定业务页；[application-runtime.ts](../../../locode-www/packages/schema/types/application-runtime.ts)定义source/id对象及login-default/framework-default内置目录；[SettingsWorkbenchView.tsx](../../../locode-www/packages/editor-plugins/app-settings/src/SettingsWorkbenchView.tsx)按来源分组，平台页面使用真实运行资源ID并独立保存pageCode。mobile/optAgent应用扩展仍需活动producer/consumer证据，不添加兼容别名 |

本文件的核对结果是合同与后续验证清单。不存在“因文档列出了路径，所以全部领域adapter已经覆盖”的验收结论。
