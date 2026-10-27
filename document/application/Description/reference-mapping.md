# 工件领域与引用映射

所属领域：application。现行合同；历史实施批次名称仅说明来源，未通过范围见本领域backlog。

本文件冻结项目版本包的领域边界与 ReferenceAdapter 核对依据，配合 [整改方案](version-exchange-remediation-plan.md)、[归档格式](archive-format.md) 和 [测试合同](testing.md) 使用。2026-10-27 按来源采集、分阶段模块导入和发布版本恢复更新。本矩阵不是实际 OA 对象创建、导入事务、DDL 或远端 Git 验收证据。

文中“已确认”表示当前源码直接表达的实体字段或读写规则；“合同”表示本期约定的行为；“待实测”表示现有源码不足以证明全部真实数据形态，后续必须补样例和断言。源码定位以文末 E 编号为准，不能把 ReferenceAdapter 建议名称理解为已经实现的生产类。

## 身份与定义的统一合同

包内 typed objectKey 为 `{kind, portableKey}`，跨包来源查找再加入 `sourceProjectIdentity`。同一稳定对象在 `objects` 中只有一项，`definitions[]` 表达归档实际具有的 `DRAFT`、`PUBLISHED`、`CURRENT`、`FORMAL_BASELINE`；存储格式可以表达多定义，不能据此为一次来源采集混入其它状态或精确历史版本；每个定义的 `locations[]` 通过 `path`、可选 `pointer` 和 `role` 定位。正文状态不是另造对象身份的理由。资源引用必须另带类型、真实租户和授权绑定信息，不能共用一个无类型的旧 ID 字典。

以下 kind 为本矩阵的具体建议，最终以 S01 包 schema 的枚举为准；新增名称不表示已有同名类。`sourceKey` 保留真实完整来源主键字段及原值；不拼路径、名称或定义版本作为稳定身份。标量真实稳定主键不超过128字符且不以保留前缀 `sha256:` 开头时，portableKey 使用原值。复合键、合法长度超过128的标量，以及原值以 `sha256:` 开头的标量，统一对紧凑、递归键排序、UTF-8 的规范JSON `{kind,sourceKey}` 计算SHA256，portableKey 为 `sha256:<64位小写hex>`，共71字符。复合tuple不直接串接或截断；读取器重算摘要，映射命中仍须比对完整sourceKey原tuple。

128只是portableKey映射容器上界，不能缩小真实领域ID合同。实际流程模块上下文及i18n复合键可能超过128；workspace标量标识的现有合法上界为160（E35），合法长值仍完整保留在sourceKey。目标真实主键字段完整保存在同一映射记录的 `targetKeyJson`，来源完整字段保存为sourceKey对应JSON，供命中核对；摘要不能被当作目标原生主键，局部业务代码也不因长得像UUID就替换。

| 身份层 | 合同 | 已确认依据 |
| --- | --- | --- |
| 来源对象身份 | 持久 `sourceProjectIdentity + kind + portableKey`；不同来源恰好具有相同原主键仍保留各自 typed 身份，真实同 SOURCE_ID 可另证明共同 lineage | S01审计的旧family/sourceId算法已随v1入口移除；本次原生sourceId定位与typed映射共同核对，不恢复旧格式查询 |
| 项目数据库键 | 同项目 Git 恢复保留合法原 ID；跨项目适用对象先按目标租户/项目内 sourceId 唯一匹配复用，否则原 ID 全库空闲时保留、占用时新分配 | 原生module/page/api/flow保留来源sourceId；可信映射、目标归属、完整tuple与摘要CAS仍必需，不以来源文件或路径猜配对 |
| 文件节点键 | workspace `id` 与领域 `remoteId` 分别建立映射；路径/名称不作身份 | E02、E03 |
| 通用模块 | 源通用模块固定映射到目标应用唯一 `MODULE_TYPE='C'` 记录的真实 moduleId；缺失或多条时阻断，不随机分配、不删除 | E06 的新应用初始化生成确定性 32 字符 ID；读取使用已存 C 身份，不以新生成公式校验或替换它 |
| 本体存储键 | 按目标 topUnit/applicationId/moduleId/semantic slug 调用 `OntologyIdentity.storageId` 重算 | E20；JSON 中 `ontologyId` 是 scope 局部 semantic slug，不能与正式表中的存储哈希混用 |
| 表身份 | 来源 metadataId、TableStruct draftId、ER 画布节点 ID 分别保留各自 typed 身份，不按同名合并；导入在目标真实 design/draft 与最终 metadata 间保存分阶段证据 | E13、E14、E38；draftId 不得冒充 metadataId，跨应用目标 ID 只由实际保存/读回证明 |
| 复合/局部键 | sourceKey保留如 `{moduleId,roleCode}`、`{moduleId,stageCode}`、`{moduleId,varName}`、`{tableId,columnName}`、`{applicationId,msgKey}`、`{applicationId,resourceId}` 的真实完整tuple；portableKey按上述规则取摘要。目标对应tuple放targetKeyJson；列名、字典dataCode/parentCode、流程nodeCode/varName/stageCode及msgKey仍保留局部语义 | E12、E14、E17、E19、E24、E25 |

## 1 至 4 类采集与写入矩阵

来源采集冻结一致的项目 revision、实际读取的非秘密资源和内容摘要。Git 开发保存使用 `DRAFT` purpose，保存页面/API 草稿、流程 0、原 ER 文档和所引用的 TableStruct 草稿；正式表/关系仅可作为只读保护事实，不能替代开发主体。独立 CURRENT 内容交换使用 `CURRENT` purpose，只取页面/API 草稿和流程 0，表结构只取元数据，并将 ER 投影为元数据结构与展示布局。CURRENT 不要求 Git 配置。两者的存储 manifest 均使用 `snapshotType=DRAFT`，用途由入口及采集请求确定，不依赖正式定义回退。E03、E37。

Git 版本发布从数据库采集 `RELEASE`：页面/API 只取正式表定义，流程取每个 flowCode 最大的未删除版本；只有版本 0 时仍取真实 `DRAFT/0`，不伪装成已发布正版本，不检查停用状态、firstNode 或运行就绪性。归档只对这一个流程 0 情形允许 RELEASE 内有 DRAFT；页面/API 及表设计草稿不能混入。普通文档和没有独立发布态的配置标为 CURRENT。发布分支快照提交/tag 固定后，已发布内容导出读取选定 ApplicationVersion 的固定 Git 内容，不重采当前数据库。开发分支与发布分支不互相 merge。

Git/归档边界验证格式、路径、文件与包摘要、BODY 位置、来源身份和结构；FULL/PARTIAL 声明范围，不证明跨应用导入就绪。默认引用采集只记录静态原生声明，保留缺失对象或精确版本引用，不为满足引用扩大页面/API/流程来源，也不生成 `dependency_missing`、`dependency_version_missing`、`external_role_invalid` 作为来源读取失败。操作者开发权限、资源真实授权仍独立执行，业务角色缺失不能解释为操作者无开发权限。

跨应用“导入模块”使用持久会话，先冻结完整来源及选择，再逐库映射、生成表设计、等待用户正常发布/同步、核验真实元数据绑定，最后导入依赖草稿。`extractForImport`、BindingVerifier 和执行锁内复核继续严格证明真实目标、精确版本、权限、路径及兼容性；缺失 required 绑定不能自动略过。Git 研发原包含 TableStruct/ER 草稿时，不作为 metadata-only 交换来源通过此入口，应从“导出内容”生成交换包。Git 恢复是同应用 FULL 研发态替换，模块导入是追加，不能共用删除语义。E38。

FULL 与 PARTIAL 均保留来源应用关联的全部 N 个数据库 service descriptor，包括未使用和零表库；预览 `databases/databaseCount` 仅从固定包内投影。每个来源库各有一条显式目标映射，允许多来源映到同一目标库；同目标库同名表、索引和关系冲突需独立预检，不自动合表。完整库清单不意味着导出全库表：表/列/关系只在应用 ER/API/本体明确引用范围内采集，不扫共享库其他应用的表。平台元数据未记录的视图 SQL、表达式索引、物理约束等不能宣称已完整导出，未知项在目标结构核验阶段明确处理。E37、E39。

当前唯一归档格式是数据库原生 JSON：每个 definition 只有一个 BODY，按用途保留真实 `@Column` 字段或明确的 metadata-only ER 投影，保留页面定义、源码/modules、真实主键及文档属性，不经过页面、Gateway 或 Flow 文件 codec，不建立 artifact-index 或源码拆分副本。plan/requirement 的 docContent 保持 Markdown 原字符串；其它 docType 的 docContent 在归档封套中从数据库 JSON 字符串展开为 JSON 值，导入/恢复写回数据库前再序列化字符串。归档JSON正文采用 `JSON.toJSONString(obj, JSONWriter.Feature.PrettyFormat, JSONWriter.Feature.WriteMapNullValue)` 便于逐行diff；显式null保留，结构中的普通字符串与源码不再解析或重新排版，不保证被展开 JSON 的原外层空白及键顺序。身份及manifest摘要的canonical JSON独立保持紧凑排序。流程 nodeList/transList、表 columns、字典条目和本体依赖按真实子定义附入。目录使用 IDE 原相对名，已有 `.json` 保持，其余追加 `.json`（如 `.page.tsx.json`、`.md.json`）；路径不推断正文类型。采集保留真实审计/发布字段作来源历史证据，目标写入另清除并按目标领域生成。`OptApiDraft/OptApiInfo.lastRunTime/nextRunTime` 是已证实运行回执，明确排除并记录 INFO；FlowInfo 没有这两列，不能按名称推断其他对象也要删字段。应用与服务秘密仍按已确认白名单排除。

SOURCE_ID 的导出补值只适用于已有该原生字段的模块、页面、接口、流程和 TableStruct 草稿：null 在导出 BODY 内存中补为自身标量主键，非空值保留，不修改源数据库，不改 sourceKey/objectKey/portableKey。导入项目对象在真实目标租户/项目内核 sourceId 唯一匹配和原 ID 全库占用，冻结这些事实并在执行锁内复核；允许新建的 TableStruct 保存来源 sourceId，但该字段不授予全局草稿或正式资源写权限。其他对象不虚构 SOURCE_ID，复合键、角色/scope、文档和节点继续按现有 typed 领域规则处理。内容差异仍须显式确认更新；FULL Git/Restore 保留原键，共享服务/正式表/关系/字典/规则/表达式继续显式授权 REUSE。

| 领域 / 建议 kind | 实体与关键键、字段 | DRAFT / CURRENT 来源 | RELEASE 来源 | 导入与恢复允许写入 |
| --- | --- | --- | --- | --- |
| 应用容器 / application | `ApplicationInfo.applicationId/topUnit/appName/appStatus/appType/applicationDesc/appSetUp`，另有 gitConfig、imGroupId、logoFileId、审计字段，E05、E36 | Git FULL及原生归档保存项目说明和原始appSetUp JSONObject，未知扩展/旧类型不删改。PARTIAL应用上下文仅描述，不携带全局设置。应用配置属于第4类，不因运行时使用而全部排除 | 无独立发布态的完整appSetUp冻结为CURRENT，不重复编辑器字段值或类型校验 | 追加导入保留目标 ApplicationInfo、全局设置、Git 配置与 IM 关系；同项目 Git 恢复完整替换历史 appSetUp JSONObject（含 null、旧类型和扩展），不做运行配置白名单或字段值检查；顶层 Git 凭据、IM 运行身份与项目计数器保持目标现状，追加导入仍保留目标配置 |
| 模块 / module | `ModuleInfo.moduleId/applicationId/preModuleId/pageCode/moduleConfig/sourceId` 及显示/排序字段，E06 | 全部项目模块含通用模块 | 当前模块配置 | 导入绑定目标已有模块，或追加实际所选模块及必要祖先；不按目录创建模块。恢复研发模块配置，通用模块受保护 |
| 页面 / page | `PageDraft` 与 `PageDefine` 的 pageId/moduleId/applicationId/topUnit/pageDefinition/appPageDefinition/dataStructure/pageTag/deleted/sourceId，E07 | Git DRAFT 和 CURRENT 都只取未删除草稿；无草稿不回退正式定义，单对象 Git 当前读取同规则 | 只取正式 PageDefine；未发布项明确排除，不回取草稿 | 两类模块来源均写 PageDraft 和 workspace 增量，不调用发布；同应用恢复只改草稿，不覆盖正式 PageDefine |
| React 页面 / page | 同一页面身份；实际`pageDefinition`或`appPageDefinition`的config.source和可选modules源码，fileType=react-page，E08 | 原生页面行及真实定义字段，source/modules保留原位置，无额外元数据字段 | 对应正式页面原生行的源码与定义 | 保留source/modules原字符串，不对子串做ID替换；结构化绑定由page adapter处理。默认采集只提取静态路径，动态表达式原文保留；跨项目导入仅记录无法自动重写的路径事实 |
| 接口 / api | `OptApiDraft` / `OptApiInfo` 的 optApiId/moduleId/applicationId/topUnit/dataOptDescJson/schemaProps/extProps/routeUrl/taskType/taskCron/deleted/sourceId，E09 | Git DRAFT 和 CURRENT 都只取未删除草稿；无草稿不回退正式接口 | 只取正式 OptApiInfo，不回取草稿 | 两类来源均写 OptApiDraft，不发布/运行接口；设计调度配置保留，lastRunTime/nextRunTime 运行回执排除 |
| 流程 / flow | `FlowInfo(flowCode,flowVersion)`、flowState/flowJsonDesc/moduleId/topUnit/applicationId/firstNodeId/expireCallApi；`NodeInfo`、`FlowTransition`，E10、E11 | Git DRAFT 和 CURRENT 只取未删除版本 0；无 0 不回退正版本，不为其它工件引用补历史版本 | 每个 flowCode 最大未删除版本，包括仅有的 0；保留原 flowState/firstNode，0 保持真实 DRAFT 身份，不重复领域运行就绪校验 | 两类来源均写版本 0 和开发图；不自动发布、不写实例。精确运行版本须真实绑定，不能以导入的 0 假定未来发布版本 |
| 流程模块上下文 / flow-role、flow-organize、flow-stage、flow-variable | `FlowRoleDefine(moduleId,roleCode,formulaCode)`；`FlowOrganizeDefine(moduleId,roleCode)`；`FlowStageDefine(moduleId,stageCode,expireCallApi)`；`FlowVariableDefine(moduleId,varName,defaultValue)`，E12 | 全部项目及通用模块定义 | 当前配置 CURRENT | 仅增量写所选条目；复合键重建、局部代码保留；模块绑定后同局部代码不同定义冲突。追加禁止调用旧 `importFlowContextDefines` 的 delete-all，E04 |
| 表设计 / table | `TableStruct.tableId/serviceId/metadataJson/tableName/tableType/viewSql/publishStatus/sourceId`，全局服务共享草稿，无 applicationId/topUnit，E13 | Git DRAFT 保存项目明确引用的原草稿和原 ER，资源授权/共享保护保留；CURRENT 不导出 TableStruct 或 ER 中有结构权威的草稿快照 | 不取 TableStruct，只取明确范围元数据 | 模块会话将来源元数据转换为真实目标共享 TableStruct 与 tableDesign；保存设计不写正式 metadata、不执行 DDL。用户正常 Diff/SQL/发布后再核验绑定。Git 恢复仍保留共享服务和原键保护，不能绕过授权 |
| 表正式定义 / table | `MetaTable.tableId/serviceId/tableName/columns/relations/parents`；`MetaColumn(tableId,columnName)`，E14 | Git DRAFT 可保留只读 FORMAL_BASELINE；CURRENT 结构只取显式 ER/API/本体引用的元数据 | 同一明确范围的 FORMAL_BASELINE，不扫描关联数据库全表 | 来源元数据先转设计，正常发布后重读物理结构并同步/核对目标元数据，最终绑定真实目标 metadataId；不能随机分配正式 ID 或用 draftId 代替，不在模块导入写 MetaTable/Column |
| 关系 / relation | `MetaRelation.relationId/parentTableId/childTableId/relationDetail`，E15 | Git 保留原 ER；CURRENT 仅采明确关系元数据，ER 投影为规范 graph.relations[].data 的展示/结构声明 | 明确范围正式 MetaRelation | 关系明细进入可编辑设计，不预填目标 metadataRelationId；正常领域发布后核验真实关系再 REUSE。跨目标库不能假造外键，需改映射或明确排除其依赖范围；relationDetail 的字段名不随机重编 |
| 普通文档 / document | `ApplicationDocument.docId/applicationId/moduleId/docType/docName/docContent/deleted`；plan、requirement、tableDesign、ontology及合法扩展，E16 | Git 保留原正文；CURRENT 其余文档保留，tableDesign 由真实元数据重建结构并只保留布局/分组/视口，移除草稿/旧物理结构快照 | 其余无发布态正文为 CURRENT；tableDesign 同样只带元数据；ontology 正式定义见下行 | 保留类型与稳定 docId；设计文档进入专门阶段，Markdown 普通正文不改。JSON 仅按声明路径转换，不按名称吞并文档 |
| workspace / document（容器定义） | 同一ApplicationDocument的workspace singleton；数据库docContent字符串中的outer.fileTree含nodes、id/parentId/type/fileType/docType/remoteId/sortOrder及研发tombstones，归档docContent展开为JSON值，E02、E16 | FULL保存Document封套及结构化docContent，包括原控制字段作为历史正文；真实单例缺失仅WARN、不合成PO、仍采无节点对象。PARTIAL不携workspace Document/全文树，只`.locode/workspace-nodes.json`所选节点及必要祖先原生数组 | FULL原生Document仅组织上下文；未发布设计对象及节点在manifest排除，不据原树发布它们。RELEASE PARTIAL同样不带完整Document | 导入提交“目标现状＋节点增量”，保留未选节点/目标回收站/目标映射；恢复研发结构但受共享/运行保护。apply清理并重建目标workspaceSync/receipt/outbox/nodeRevision/contentRevision，不运行或迁入源archiveSources。来源映射只使用新持久表 |
| 本体 / ontology | 草稿为docType=ontology的 ApplicationDocument；正式 `OntologyDefine(ontologyId,version)` 含scope、definitionJson、dependencyHash、sourceDraftId，E18、E20 | 草稿文档及最新正式基线证据，文档 ID 与本体逻辑身份分开 | 最新已存不可变正式定义，不为引用补其它版本；不是草稿文档冒充正式本体 | 写真实关联文档对应的目标scope草稿，清源修订/审核/发布回执，由正常文档guard生成目标修订。RELEASE通过实际sourceDraftId选中关联文档，并核类型/模块/应用范围一致，以formal.definitionJson(B0)作导入候选shadow正文；开发源仍D1。sourceDraftId仅正式合并定义的主文档，RELEASE所选分组文档若没有真实正式关联证据则精准ERROR，须改从CURRENT导入或调整选择，不能混B0/D1或静默丢节点。无真实/未选来源文档同样ERROR，不伪造来源文档身份，不写正式OntologyDefine或未来formal mapping。归档字节不因shadow改动 |
| 本体依赖索引 / ontology定义的派生证据 | `OntologyDependency` 的 ontologyId/version/fromType/fromId/toType/toId/dependencyKind/requiredVersion/verificationState，E18、E21 | 来自已验证正式定义或从定义解析；说明来源 | 同正式定义冻结的真实依赖，不假定DB保存历史索引 | 不直接写目标正式依赖索引；正常领域发布后重建。E21确认索引仅保留最新版本检索，历史依赖须从不可变definitionJson恢复 |
| 项目角色 / role | `RoleInfo.roleCode/roleType/topUnit/applicationId`，E22 | 项目 S 角色及明确引用的、实际授权的 D/F 租户/内置角色描述；不枚举成员。缺失或不允许的外部角色描述不泄露，原 RolePower/flow 引用仍保留，来源读取不报业务角色权限错误 | 当前角色配置，不改变开发者权限判断 | 必须绑定授权目标角色；包外 role/page/API/flow 可走显式 BOUND 证明，不能自动造角色。缺角色可在正常角色入口准备后重预检，或退出重选受影响范围。恢复移除角色仍有 UserRole 时阻断 |
| 角色权限 / role（权限配置） | `RolePower(roleCode,optApiId)`＋powerType=A/M＋optScopeCodes，E23 | 与本项目API/模块相关的权限；不能仅从草稿API列表收集 | 当前权限，不丢仅有正式API的授权 | A 的optApiId映射api；M映射module且scope必须null；复合键重建。仅处理选中关联；绑定已有角色不能授权整角色权限覆盖 |
| 接口数据范围 / data-scope | `OptDataScope.optScopeCode/moduleId/filterCondition`，E23 | 项目模块范围定义 | CURRENT | scope主键分配/复用、moduleId映射；RolePower逗号列表逐项转换，null/空与all保留语义。filterCondition是SQL where片段，`[表名.字段]`为列引用、`{currentUser\|userUnits\|…}`为上下文占位符；不任意替换，扩展动态引用待分类 |
| 应用资源关系 / resource-binding | `ApplicationResources(applicationId,resourceId)`、topUnit/resourceType/associationType/asDefault，E25 | 项目引用关系；类型1服务、2字典、3规则、4表达式 | CURRENT及相关非敏感定义 | APPEND作为KEEP_TARGET来源上下文，不生成来源mapping、不写目标ApplicationResources或改变默认关系。所选设计的实际资源引用仍逐项绑定已授权兼容目标，并由实际目标关联证明R/W；缺资源使用正常UI准备，源关系不能授予目标权限 |
| 数据与服务 / service | `DataService.serviceId/topUnit/serviceType/serviceUrl/username/password/extProps`，E26 | 冻结本应用全部关联 D 服务非秘密 descriptor，FULL/PARTIAL 都包含未使用及零表库；其它服务按真实引用 | 同样固定非秘密清单，已发布导出不回读当前来源库 | 全 N 个来源库逐条显式映射授权目标，target 可重复；不复制连接或修改共享定义。URL/extProps 可能含秘密，采用白名单。元数据对象范围仍限应用显式引用 |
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
| GatewayReferenceAdapter：query/update 等数据库节点 `callParams.tableId`；编辑器 `nodes[kind=query/update].config.tableId` | 必须绑定会话中经物理读回、元数据核验和真实服务授权证明的目标 metadataTableId。结构准备期间冻结 API/本体等待解析内容；draftId 不能替代 metadataId。包外表也只能真实 EXISTING 绑定 | E28；E38。来源元数据先转 tableDesign/共享草稿，正常发布后再完成引用转换，模块导入不执行 DDL |
| GatewayReferenceAdapter：dictionary节点`callParams.catalog` / `nodes[kind=dictionary].config.catalog` | catalog；静态字符串可绑定转换，运行包装保留原文，导入对无法自动重写的引用路径给迁移诊断；不解包constant/function/expression | E28:dictionary第5～10行及共享OptNodeParamUtil运行包装判定 |
| GatewayReferenceAdapter：create-flow 节点 `callParams.flowCode` / `nodes[kind=create-flow].config.flowCode` 及明确 flowVersion | flow；精确版本声明保留但不扩大来源选择。目标必须显式绑定并证明实际版本或先正常发布目标；不自动把来源版本 1 改成导入的 0。workTeam/flowOrganize 的局部键保留，用户/机构表达式不导入用户行 | E28:create-flow；E27 的后端与编辑器双位置。无法满足时修改源调用后重导，或放弃会话重新选择不含该调用方及依赖者的范围 |
| GatewayReferenceAdapter：`task-list` / `flow-query` 的 `queryParams.flowCode`，后端对应 `taskList` / `flowQuery` | flow；仅此可选过滤字段形成引用，无flowVersion定义版本依赖。普通map与list-as-map可提取实际生效的静态字符串；同key取最后项且template优先。缺省/null/空过滤、运行整map包装和动态flowCode原文保留。默认采集不发参数诊断，导入独立标记不能自动重写的路径；其余查询值、表达式和图内局部ID不推断为引用 | 真实TaskListOperation/FlowQueryOperation、OptNodeParamUtil与查询DTO/DAO的FLOW_CODE过滤合同；共享静态判定不解释表达式合法性，variable-template/json-string-template等真实运行包装不解包，constant/function/expression不作为运行包装 |
| GatewayReferenceAdapter：check规则列表ruleId、user/unit-filter的formulaCode、job.upstreamDeps | rule/formula/api；按对应contract路径和值类型处理 | 字段存在可定向核对E28目录；每种实际形态列入S07，不能当已完整实测 |
| FlowReferenceAdapter：`$.moduleId`、`$.expireCallApi`；`$.flowJsonDesc.nodeList[*].expireCallApi`、`subFlowCode` | module/api/flow；明确子流程精确版本依赖须保留原声明，目标绑定时证明实际版本，不为它扩展来源 | E10；subFlow精确version字段形态未由实体确认，待真实图与引擎规则 |
| FlowReferenceAdapter：C节点`nodeList[*].optCode`、`nodeList[*].optParam.viewPageId` | page；办理页唯一来源是optCode，不能误造optParam.pageId | **已确认**E29:12～27、57～65；现E01缺optCode/viewPageId |
| FlowReferenceAdapter：D(C)节点`optCode` | api，必须按nodeType=D且optType=C判别 | NodeInfo及共享原生提取器E10/E30支持这一形态；真实调用节点断言仍须S07，不对所有optCode作page映射 |
| FlowReferenceAdapter：nodeId/firstNodeId、transId/startNodeId/endNodeId | 原生图内拓扑一致；正式node/trans是发布生成的存储键，目标草稿另生成原生关系，不改变nodeCode语义 | E11:17～66、E30；Git保留原生字段，不能用全局UUID文本替换 |
| FlowContextReferenceAdapter：`flowRoles[*].moduleId/formulaCode`、其他三个数组moduleId、`flowStages[*].expireCallApi` | module/formula/api；roleCode/stageCode/varName按模块局部scope保留 | E12、E04；流程NodeInfo.roleCode按roleType判定上下文或外部角色，**具体枚举待实测** |
| TableReferenceAdapter：`$.serviceId`、`$.metadataJson.columns[*].checkRuleId`、`referenceType/referenceData` | service/rule；referenceData须由referenceType判别，不能总当catalog | E13/E14；枚举和动态形态待真实样例，E01的referenceData→catalog不是完整合同 |
| TableReferenceAdapter：ER `tables[*].sources.draft.id`、`sources.metadata.id`；`graph.relations[*].data.metadataRelationId` 及明确原生关系字段 | Git 原文分层保留；交换 ER 只保留实际 metadata 结构和布局，不带有结构权威的 draft/physical 缓存。目标设计使用真实 draftId；正式绑定只用读回 metadataId/metadataRelationId，关系两端须经证明 | E14、E15、E37、E38；画布 nodeId 与原生表 ID 分开，禁止按表名猜身份 |
| TableReferenceAdapter：`relationDetail.{parentColumn}`及值childColumn | 两边是物理/字段业务名称，不重编ID；物理表重命名不在一期 | E15、E14的TableDesignJsonUtils关系转换 |
| RoleReferenceAdapter：`$.roleCode`、RolePower`$.optApiId/$.powerType/$.optScopeCodes` | role；A→api、M→module；scope逗号列表逐项data-scope，null/空/all保留；M必须null | **已确认**E22/E23，不能复用E01中optApiId总映射api的规则 |
| DataScopeReferenceAdapter：`$.moduleId`、filterCondition | module；filterCondition按SQL片段及已声明上下文占位符处理，表/字段名和普通业务常量保留 | E23的OptDataScope:35～36确认基本语法；扩展机构/权限表达式内动态平台引用待实测 |
| OntologyReferenceAdapter：`$.scope.topUnit/applicationId/moduleId`、存储ontologyId、sourceDraftId | scope固定目标；存储ID重算，slug及对象/属性/关系局部id保留；docId映射 | E18/E20 |
| OntologyReferenceAdapter：`objects[*].key.source`、`objects[*].properties[*].source`、`links[*].source`、`actions[*].implementation` | 按 source.kind 保留明确 tableId/relationId/optApiId/flowCode/pageId 和原生 version 声明。flow 精确版本在导入目标严格证明，不为它补选历史源定义；表/列/关系摘要及 API/page 原生 receipt 不当包 definitions.version。目标 receipt 未覆盖时导入阻断，源读取仍成功 | E21、E27；column.version 是列证据，不是 table 历史定义。更多生命周期/projection 路径按实际合同补齐，不做全文替换 |
| OntologyReferenceAdapter：`provenance.{category}.{elementId}.requirementRef` | requirement文档ID按真实字段转换，hash是来源版本证据；局部elementId不改 | E21:370～385、636～669；实际requirementRef字段需与schema/fixture核对 |
| OntologyReferenceAdapter：`x-design-review`、`x-draft-revisions`、version.state | 导入清源审核和源草稿修订证据，按目标领域生成待审核状态；不能仅改一个state就保留批准回执 | E21:231、E31；新审核必须经既有领域流程 |
| DocumentReferenceAdapter：`$.moduleId`、`$.applicationId`、docContent | plan/requirement保留Markdown字符串；其它docContent归档为JSON值，导入按ontology/tableDesign专门adapter处理并序列化写回数据库；Markdown代码/URL不盲替换 | E08/E16 |
| WorkspaceReferenceAdapter：`.locode/workspace-nodes.json[*].id/parentId/remoteId`、FULL原Document的tombstones | 节点与领域ID分别映射；PARTIAL只保留所需节点和结构祖先，导入不执行来源tombstone删除；FULL历史正文允许原archiveSources存在，apply不执行或迁入该旧映射 | E02/E03；可信作用域归新来源映射合同 |
| ResourceBindingReferenceAdapter：resourceId＋resourceType、associationType/asDefault | 类型1/2/3/4分别service/catalog/rule/formula，真实目标授权；R/W不提升 | **已确认**E25；E01把resourceId总映射service不能直接复用 |
| DictionaryReferenceAdapter：catalogCode、dataCode、parentCode | 映射类别，保留条目局部代码和树；一期目标共享资源只读绑定 | E17 |
| I18nReferenceAdapter：applicationId、msgKey/msgValue | applicationId固定目标；msgKey/msgValue保持，不把消息文案内UUID当引用；必要消息键按声明页面绑定收集 | E24；页面实际消息键路径待实测 |

默认 `extract` 只记录已声明静态引用，正向闭包只能加入所选来源已有的对象，不得混入其它定义/版本：选择类别页面时纳入它使用的API/表/资源，不因申请页面也使用该API就反向纳入申请页面。不发dynamic/unknown/required/value语法诊断，不执行或校验表达式。Git保存/恢复/正式版本标记不以引用完整性判断是否合法。跨项目导入独立使用`extractForImport`，仅对无法自动重写的引用路径记录`import.reference.path_unresolved`迁移事实；普通正文中出现旧ID是合法负例。没有绑定的必要正式表或外部资源不能仅改ID后显示成功。

缺来源或不能绑定的条目必须给处理入口：保存草稿/正常发布后重读来源；准备授权目标并重预检；结构差异进入正常 Diff/SQL 发布与元数据同步；不支持或跨库关系可改目标映射，或放弃会话后缩小选择。放弃不撤销已保存设计或已执行 DDL，未知/RUNNING/NEEDS_REVIEW 操作不能弃锁。不得自动跳过 required 或把错误只改为警告。

## 第 5/6 类负面断言

| 排除对象 / 字段 | 包与写入断言 | 核对依据/验证准备 |
| --- | --- | --- |
| 用户、机构、成员、UserRole | 不作为包objects/definitions或附件写入；恢复删角色遇UserRole引用阻断，既有分配主键和值不变 | UserRole实体E32；旧RolePowerManagerImpl.deleteRole会删UserRole，E22，禁止直接调用 |
| FlowInstance、NodeInstance、FlowWorkTeam及运行变量/阶段/机构 | 不导出实例ID、任务状态、人员分配及运行行；恢复/导入不改既有行；definitions中的Flow*Define是设计，不能以类名前缀混淆 | E33区分Define与运行PO |
| FileFolderInfo、文件记录与附件字节 | 不打进ZIP、不复制到目标文件服务；设计中外部file引用保留诊断/绑定。workspace文件节点不是附件FileInfo行 | E34、旧ApplicationVersionManagerImpl:300～329已有附件通道，必须移除本期入口 |
| 业务服务中的类别/申请等业务行 | 包只有结构/允许定义，不含SELECT导出的业务行；版本操作前后业务主键、类别、状态、实例关联和值不变 | OA准备B0后先完成业务提交/审批，再建立基线；正常业务增量单列 |
| 真实物理表/索引/约束 | Git 保存/恢复及模块 design/content 写入的 DDL 调用为 0，不能把来源 baseline 写成目标 MetaTable；会话等待阶段的用户正常结构发布是独立明确动作，有原 attemptId 和实际读回证据 | E13、E14、E38、E39；DDL 副作用不随放弃会话回滚，最终绑定以真实元数据为准 |
| API运行进度、调度执行记录、缓存、outbox | API真实lastRunTime/nextRunTime、JobRun/流程实例回执不归档；设计taskType/taskCron保留。FULL原workspace正文中控制字段仅作历史冻结，apply不执行或复制来源保存队列/回执 | E09；版本操作持久记录/来源映射属于控制数据，不递归入项目包 |
| secret、运行身份 | Token、密码、带凭据URL/extProps、Git本地路径不得入包；审计用户仅作来源说明，不创建用户；imGroupId/logo附件不据包重建运行关系 | E05/E26；允许字段白名单与真实配置样例需S02/S03核对 |

不变断言同时比对行数和关键字段，不能仅统计行数。正常登录、审计及本次操作回执可有预期增量，不能将其当成“版本内容全部属于第5类而禁止记录”。本期没有运行态完整回滚承诺。

## 当前 S01 fixture 与 S03/S07 扩充验收目标

当前已落盘的是 [project-version-v2测试资源](../../../locode-platform-core/src/test/resources/project-version-v2/README.md) 中FULL/PARTIAL两份规范化最小fixture及命令/预期向量，它们不是TestDB对象，也不是完整实际数据库采集证据。当前schema/契约脚本实际检查范围以该README及根代理记录的真实结果为准，不能从下面清单推断每条已创建或已校验。

下表明确是 **S03/S07扩充领域验收目标**，供实际原生采集器和ReferenceAdapter实现时补齐。它不表示S01已覆盖adapter、领域发布、DB事务、性能或远端Git。真实OA仍按T01执行，恰好三页面、六组接口、两表、一步人工审批；特殊工件由文件fixtures补充。

扩充时使用同一组平台 native rows 分别按 Git DRAFT、CURRENT、RELEASE purpose 采集，再从冻结交换包派生 PARTIAL；不能用 mixed-format 存储向量证明 live 来源选择。再补B/C目标映射与少量单因素非法变体，避免维护互不相关的大批正文。源tuple变体同时覆盖复合字段超过128、合法长标量及原值以sha256:开头的场景，断言完整sourceKey/targetKeyJson和命中比对，不靠截短字段通过校验。

| S03/S07建议扩充对象清单 | 后续必须补齐的内容与断言，非当前完成清单 |
| --- | --- |
| application一个；common和普通业务module各一个 | 不含真实tenant/secret；业务module的preModuleId/pageCode可选明确引用；common目标公式可验证，目录与module ID明显不同 |
| 普通 page、React page、仅正式无草稿 page | 存储 mixed fixture 可表达两态；live Git DRAFT/CURRENT 仅有草稿主体，formal-only 明确未纳入；RELEASE 仅正式。React source/modules 中旧 ID 普通文本保持 |
| api两个 | 正常API引用类别表和外目录公共API；两API相互调用形成最小循环，验证身份可预分配；dictionary节点用真实字段catalog，附静态字符串和不能自动迁移的运行包装变体 |
| flow 一个 | 0/1/3 并存时 Git DRAFT/CURRENT 仅 0、RELEASE 仅 3；仅 0 时 RELEASE 保持 DRAFT/0。旧精确版本引用不扩大源，目标预检仍严格；节点/流转和局部代码按领域转换 |
| 四种Flow*Define各一个 | 模块局部roleCode/organize角色/stageCode/varName包含重复局部字符串以证明类型隔离；formulaCode与expireCallApi有明确绑定 |
| document：requirement、tableDesign各一个；workspace结构一份 | requirement含普通旧ID/URL负例；ER文档明确sources；FULL workspace保留空目录、原控制字段、一个tombstone且未带对应活动正文；PARTIAL不带完整树 |
| table 两个、relation 一个 | Git 保留原表设计；交换只有显式元数据和布局，所有 N 库 descriptor 在 PARTIAL 不裁掉；metadata→真实设计→正常发布→物理/metadata 读回→真实绑定。多源同 target 的同名/关系冲突不自动合并 |
| ontology一个及其草稿文档身份 | DRAFT/PUBLISHED定义、scope/slugs、table/page/api/requirement精确来源与审核回执；按目标storageId可预期，清源回执；派生依赖不写目标正式索引 |
| S项目role一个、A/M RolePower各一项、data-scope两个 | A逗号scope列表逐项映射；M.optApiId故意与API旧ID形似但映射module；另有null/空/all变体，M带scope为拒绝变体 |
| service/catalog/rule/formula各一个、各自必要resource-binding | 只放非敏感定义；catalog含两条parentCode树；目标已有兼容绑定，R/W不提升；缺资源/错误类型/越权为非法变体 |
| i18n条目两个 | 相同语义msgKey在不同应用不会串；msgValue保留旧ID文本；目标已有同键不同内容冲突，不靠改键解决 |
| B、C映射与目标保留哨兵 | 同包各自targetId不同但typed引用闭合；B既有无关page/上下文/权限不在更新集合；分批PARTIAL复用共同依赖；源A/D相同旧ID不串对象 |

存储拒绝变体覆盖：重复 objectKey/定义身份、未声明 path/pointer、空 SELECTED、错误引用类型、目录循环、秘密字段和来源 tuple 不符。PARTIAL 不能做 FULL Git 恢复；缺必要目标或精确版本、M 权限带 scope、错误资源授权等由独立导入预检拒绝，不能当作来源包字节损坏。每个变体只改一个因素并断言明确诊断，不为了当前实现能读而保留旧格式回退。

## 尚未闭合的字段与后续交接

| 待核对项 | 必须取得的证据 | 对当前S01的影响 |
| --- | --- | --- |
| page/React内部导航、action、fetch、消息键、sourceKey真实位置 | 现有页面contracts＋现有fixtures＋T01实际保存正文；记录精确JSON路径/discriminator和值类型 | 不能写“全部页面引用已支持”；S03收集、S07适配前补齐 |
| moduleConfig与appSetUp分类 | appSetUp的14个运行键已由ApplicationConfigurationFields/活动调用者确认，含loginPage、frameworkPage及pageCode，见E36；moduleConfig、mobile/optAgent其他扩展仍需producer/consumer证据 | Git FULL appSetUp完整JSONObject直接序列化，未知扩展、旧类型、空对象和null原样保留；顶层IM运行身份不进入包。内容交换/导入采用独立迁移合同；正式版本标记不重复字段值/类型校验。同项目Git恢复完整替换历史appSetUp，PARTIAL仅应用描述；追加导入保留目标配置 |
| 草稿表/正式表身份配对及共享影响 | ER sources、TableStruct发布/恢复接口与真实服务metadata映射；共享项目权限 | 同名无证据不配对；formal目标只能真实绑定/待发布诊断 |
| 流程精确子版本、roleType/局部角色、D(C)调用 | 实际最小流程图、发布输出、静态路径和目标运行版本证据 | 不能把所有 roleCode 当系统角色；RELEASE 来源取最大未删除版本包括 0，不以运行有效性换选另一个版本；目标运行引用另严格证明 |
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
| E16 | [application/po/ApplicationDocument.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/po/ApplicationDocument.java)：文档身份与workspace singleton |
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
| E31 | [ontology/utils/OntologyDesignReview.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/utils/OntologyDesignReview.java)：内容hash、完整修订及真实设计回执；[OntologyManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/service/impl/OntologyManagerImpl.java)：发布复用统一错误判定，无warning二次确认 |
| E32 | [system/po/UserRole.java](../../../locode-platform-core/src/main/java/net/locode/platform/system/po/UserRole.java)：16～45 |
| E33 | [workflow/po/FlowInstance.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowInstance.java)、[NodeInstance.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/NodeInstance.java)、[FlowWorkTeam.java](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowWorkTeam.java)、FlowVariable/FlowStage/FlowOrganize，与E12的Define实体区分 |
| E34 | [file/po/FileFolderInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/file/po/FileFolderInfo.java)：17；原ApplicationVersionManagerImpl附件导出和正式表转草稿是S01审计对象，旧v1入口已移除。新loader不注入File/运行实例DAO，也不读业务数据库 |
| E35 | [application/service/impl/WorkspaceSyncManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/WorkspaceSyncManagerImpl.java)：613～614 validateIdentifier拒绝长度超过160的标识；634对nodeId调用该校验 |
| E36 | [application/utils/ApplicationConfigurationFields.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ApplicationConfigurationFields.java)：RUNTIME_FIELDS为logLevel/loginPage/frameworkPage/pageCode/powerLimit/heartbeat/i18n/useCss/cssCode/useJs/jsCode/useRoute/routeCode/publicApiDoc共14键，PAGE_REF_FIELDS为loginPage/frameworkPage；appSetUp.i18n为应用语言选择字符串（zh_CN／zh_TW／en_US），不是启用国际化的Boolean；当前applications运行端继续使用用户全局locale，本次不新增应用语言消费行为；[applications/App.tsx](../../../locode-www/apps/applications/src/App.tsx)按显式路由、appSetUp.pageCode、可访问菜单确定业务页；[application-runtime.ts](../../../locode-www/packages/schema/types/application-runtime.ts)定义source/id对象及login-default/framework-default内置目录；[SettingsWorkbenchView.tsx](../../../locode-www/packages/editor-plugins/app-settings/src/SettingsWorkbenchView.tsx)按来源分组，平台页面使用真实运行资源ID并独立保存pageCode。mobile/optAgent应用扩展仍需活动producer/consumer证据，不添加兼容别名 |

| E37 | [ProjectSnapshotRequest.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/dto/ProjectSnapshotRequest.java)：DRAFT/CURRENT/RELEASE purpose；[ProjectExchangeTableDesign.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ProjectExchangeTableDesign.java)：元数据结构与布局投影；[ProjectArchiveDatabases.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ProjectArchiveDatabases.java)：只从冻结包服务定义读取完整库清单 |
| E38 | [ProjectImportSessionManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportSessionManagerImpl.java)：固定来源、逐库映射、设计/核验/依赖导入阶段与放弃；[ProjectMetadataDraftProjection.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/utils/ProjectMetadataDraftProjection.java)：元数据转真实设计；[ProjectImportReferenceManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportReferenceManagerImpl.java)：严格目标/精确版本证明；[ProjectImportBindingVerifierImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectImportBindingVerifierImpl.java)：真实归属与授权 |
| E39 | [TableStructManagerImpl.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/TableStructManagerImpl.java)：正常 Diff/SQL/发布、DDL 后读回与元数据同步；[JdbcTableVerification.java](../../../locode-platform-core/src/main/java/net/locode/platform/resource/utils/JdbcTableVerification.java)：真实物理结构和未验证范围，不能据平台元数据声明完整物理保真 |

本文件的核对结果是合同与后续验证清单。不存在“因文档列出了路径，所以全部领域adapter已经覆盖”的验收结论。
