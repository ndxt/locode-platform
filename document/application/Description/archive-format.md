# 项目归档与API格式合同

所属领域：application。本文维护现行规范与使用说明；验证方法见[测试指南](testing.md)，阶段性审计与实施记录见[合同评审过程记录](../process/version-contract-review-notes.md)。过程记录不作为当前规范或验收结论。

本文件与[引用映射](reference-mapping.md)、[持久化与操作合同](operation-contract.md)、[设计写边界](write-boundaries.md)共同维护现行项目归档。实现与当前领域规则不一致时同步修订所属合同和代码夹具，不另起第二套导入算法。

本合同定义当前归档与公开API，不执行数据库迁移、不设置Git/Token或创建测试业务对象。唯一归档使用数据库原生JSON正文；Git开发保存不做业务格式转换，发布恢复的研发投影是独立且显式的业务阶段，不维护历史格式reader。

## 固定业务边界

| 操作 | 来源 | 范围 | 写入与成功标准 |
| --- | --- | --- | --- |
| Git 全量保存 | 当前服务器开发态 | FULL | 冻结全项目 1～4及原始appSetUp JSONObject；原样保存正文与配置，不做业务字段值或引用完整性判断；区分本地 commit 与远端同步，不改正式定义 |
| 当前文档提交 | 当前服务器已保存文档 | PARTIAL | 更新一个对象正文及必要目录元数据，逐字节保留其他已提交正文；首次提交也支持；配置远程时自动推送 |
| Git 开发恢复 | 同来源项目固定完整开发 SHA | FULL DRAFT | 预览全量增改删、保护快照、事务恢复开发态；不执行 DDL/改正式事实 |
| 发布版本恢复研发基线 | 本应用已核验 RELEASED 版本的固定 tag/commit | FULL RELEASE→FULL DRAFT | 正式页面/API转同对象草稿、流程转0、本体正式正文投影为根文档草稿、metadata派生表设计；在当前开发HEAD后新增恢复提交，不移动发布分支/tag |
| Git 版本发布 | 页面/API发布记录、最大真实流程版本、正式本体及依赖、真实 metadata | FULL RELEASE | 流程只有0时保留DRAFT/0身份；不自动领域发布或DDL，远端 commit/tag 验证及版本记录完成后才 RELEASED |
| CURRENT 导出 | 已保存开发内容 | ALL/FULL 或 SELECTED/PARTIAL | 无需 Git/应用版本；冻结包只读下载，不产生 commit/tag |
| RELEASE 导出 | 当前项目 RELEASED 记录的固定 commit | ALL/FULL 或 SELECTED/PARTIAL | 不用当前 IDE 树或 DB 补正文；裁剪重算索引/摘要，不改原全量 tag |
| 导入模块 | 当前目标上传的合法开发包/发布包 | ALL 或 SELECTED | 持久会话分阶段写设计、核验metadata，再导入内容；本体0写草稿、正版本同步根草稿并写正式及依赖，其他领域按原合同；不替换 ApplicationInfo、不删除未选内容、不自动操作 Git |

完整包和部分包都携带来源项目文件库 `static` 中各路径的最新文件。当前来源在采集时读取文件库，发布来源使用固定提交里的文件。模块导入按路径合并到目标项目 `static`。[跨应用迁移 static 文件资源](workspace-exchange.md#跨应用迁移-static-文件资源)

同一个包支持分别导入多个目标项目。每个目标分别上传、分别规划；来源与目标同库时来源主键已占用，各目标项目又独立限定sourceId定位，因此项目主键独立，资源按各自授权绑定；不提供批量多目标调度。相同来源再导入同一目标复用可信映射，同内容复用，差异默认冲突，确认仅更新本次所选的已导入对象。不得凭名称认身份、自动创建副本或自动删除升级缺项；共享字典、规则、公式按明确目标绑定和真实写权限执行来源覆盖，其他共享资源遵循各自绑定合同。

CURRENT交换与Git开发采集的页面/API主体只取草稿，流程只取0；缺草稿时不补正式正文。RELEASE采集只取页面/API发布记录与最大真实flowVersion，只有0时仍记DRAFT/0。引用的flowVersion保持原值，不为引用补选另一来源版本。采集记录原始dependencies，不生成`dependency_missing`、`dependency_version_missing`或`external_role_invalid`就绪性诊断；存储身份、JSON及读取资源授权继续校验，目标导入仍证明真实对象身份、归属与授权，流程启动参数的精确版本不作为交换门禁。CURRENT交换与RELEASE结构只取FORMAL_BASELINE元数据并投影ER文档，Git开发保存仍保留原始tableDesign/TableStruct草稿。

## 包与身份

包根包含 `manifest.json`、IDE 对应的业务文件及目录，以及 `.locode/` 系统文件；不增加固定 `workspace/` 根目录。普通工件正文路径按真实 parentId/name/docType 计算，非 JSON 名称追加原生 JSON 后缀，manifest 的 files 与 locations 直接使用这些根目录相对路径。`.locode` 和 `manifest.json` 是工作区保留根名称。本体草稿正文使用下述固定 info_0 路径，其他工件不按类型重排；必要祖先保留结构而不带未选兄弟正文。空目录保留，React 模块源码保留在原生字段中。无节点对象放固定补充位置并报告，不能据此新增在线“未分类”目录。

`.locode/` 按配置的阅读和维护单位组织。列表型配置合并原生对象数组，角色按角色 ID 聚合，表设计以表 ID 命名；不再为每条权限、绑定或流程配置生成独立文件，也不使用对象哈希或状态/版本哈希作为文件名。

| 内容 | `.locode/` 下的路径与正文 |
| --- | --- |
| 应用与工作区上下文 | `application.json`、`workspace.json`、`workspace-nodes.json`，保留各自原生形状 |
| 模块、数据权限、国际化、资源绑定 | `config/modules.json`、`config/data-scope.json`、`config/i18n.json`、`config/resource-binding.json`，每个文件一个原生对象数组 |
| 角色 | `config/role/<roleCode>/roleinfo.json` 为基本信息对象；同目录 `rolepower.json` 为该角色的权限数组 |
| 流程角色、组织、阶段、变量 | `config/flow-role/<moduleId>.json`、`config/flow-organize/<moduleId>.json`、`config/flow-stage/<moduleId>.json`、`config/flow-variable/<moduleId>.json`，每模块一个列表文件 |
| 简短资源描述 | `resources/services.json`、`resources/rules.json`、`resources/formulas.json`，每类一个原生对象数组 |
| 字典及其条目集合 | `resources/dictionaries/<catalogCode>.json`，每字典一个原生对象，包含原生 `dataDictionaries` 子表数组 |
| 表设计与正式结构 | `design/tables/draft/<tableId>.json`、`design/tables/metadata/<tableId>.json`，每表一个原生对象；保留状态目录避免同表草稿与正式结构覆盖 |
| 表关系 | `design/relations.json`，原生关系数组 |
| 本体草稿与正式定义 | 草稿：`ontology/<docId>/info_0.json`，原生文档封套，根文档/分组各一份；正式：`ontology/<ontologyId>/info_<N>.json` 与 `dependency_<N>.json`（N>0）。无 state 目录，info 顶层不含 `dependencyEvidence` |
| 无工作区节点的业务正文 | `orphans/<kind>/<id>.json`，不新增在线目录节点 |
| 业务对象的备用定义 | `design/published/<kind>/<id>/<state>/<version>.json`；无版本时为 `design/published/<kind>/<id>/<state>.json` |
| 项目静态文件 | `static/<相对路径>` 保存原始字节。每个路径只保存最新文件，子目录由文件路径形成 |

业务工作区中的页面、API、流程及文档仍按原目录和名称保存。角色授权的对象类型仍为 `role`，主键仍为 `roleCode + optApiId`；聚合文件不增加对象类型，不改变原生正文、业务字段或引用。资源描述仍只包含原合同允许导出的字段，不因合并而导出数据库连接凭据。

Git DRAFT 保存和 CURRENT 导出仅从 `F_APPLICATION_DOCUMENT` 采集本体草稿，不查询正式本体或依赖表。每个根文档/分组按原生 docId 保存到 `info_0.json`，manifest 为 `kind=document`、`sourceKey={docId}`、`state=CURRENT`、`version="0"`，仅一个 BODY；`docType=ontology` 位于原生封套和工作区节点，`docContent` 按现有文档合同展开为 JSON 值；允许尚未完成的合法 JSON/null，不新增业务形状门禁。不合并草稿、不借用正式本体 ID，也不在 workspace 路径重复保存正文。

Git 应用版本发布（RELEASE）仅采集已发布的 `F_ONTOLOGY_DEFINE` 及对应版本 `F_ONTOLOGY_DEPENDENCY`，不夹带本体草稿，也不调用本体发布。正版本 info 使用 `JSONObject definitionJson`，同一 definition 由 BODY/DEPENDENCIES 成对定位；空依赖保存 `[]`。依赖行的 ontologyId/version 与 info、manifest 一致，复合键不得重复。DB 文本列保持不变，不增加旧布局或字符串正文兼容。

本体导入版本 0 写文档草稿；正版本每个本体只选来源最高 N，不导入来源的其他历史版本。正版本导入要求 definitionJson 为对象，并具有用于映射真实身份的 ontologyId/scope；归档允许保存 null 不等于该正式快照可导入，版本 0 的普通 JSON/null 草稿合同不变。按目标身份与精确外部引用映射，删除目标同一本体版本≥N 的正式记录后写入 N，保留低版本，当前依赖全部替换为 N 的归档索引，并用完整正式正文覆盖目标模块根草稿、软删除旧分组及同步工作区节点；以上同事务提交或回滚，不调用本体发布。Git 恢复与模块导入不同：无论来源版本，均只恢复草稿，正式正文由研发投影生成根文档 `info_0.json`，不写正式表或依赖索引。具体操作见[本体操作说明](../../ontology/Description/operations.md)。

分类依据是后台实际字段和归档结构，按对象类型固定，不根据某次内容长度临时切换路径。模块、权限、国际化和流程配置主要是短字段，适合列表；页面、接口、流程、本体、表结构及元数据包含大正文或嵌套结构，按对象独立保存。字典虽然基本信息较短，但归档 BODY 包含完整 `dataDictionaries` 子表集合，因此每字典独立文件。数据服务的数据库实体包含 `extProps` 大字段，但采集器只归档明确的非敏感描述白名单，不包括该字段，故仍可合并 `services.json`。规则、公式和关系的当前归档字段为有界短字符串，保留列表。分类证据为[原生采集器](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotDatabaseLoader.java)、[字典实体](../../../locode-platform-core/src/main/java/net/locode/platform/resource/po/DataCatalog.java)与[平台建表定义](../../../locode-background-apis/src/main/resources/db/bootstrap/createTables.sql)。

角色目录固定包含两个文件：没有权限时 `rolepower.json` 为 `[]`；只采到权限而未取得原生角色定义时，`roleinfo.json` 为 `null`，不伪造角色对象或补造基本信息。空权限列表必须由同目录的真实角色基本信息 BODY 证明；空基本信息标记必须由同目录真实权限 BODY 证明。其他配置/资源类型没有记录时不生成空列表文件；本体仅正版本要求依赖文件，版本 0 不生成依赖文件。

每条原生记录仍在 `manifest.objects` 中拥有独立身份和 definition。配置/资源聚合数组用 `locations.path` 加 JSON Pointer（例如 `/0`、`/1`）定位该条完整对象，每行必须且只能由一条 BODY 声明；拒绝未声明行、重复行归属及指向行内字段的 BODY。本体 DEPENDENCIES 则由同一 definition 整体拥有，不为每行创建独立对象或 pointer。系统上下文仍有独立的当前契约，不把所有配置文件当作免归属侧文件。数组中的配置对象按完整原生 `sourceKey`、state/version 稳定排序；对象内部的业务数组保留原顺序。

`.locode/static/` 下的文件由 `manifest.files` 登记，`mediaType` 固定为 `application/octet-stream`。文件名后缀不影响字节处理，`.json` 静态文件也按原始字节存取。每项都校验路径、字节数和 SHA-256，参与包的 `contentDigest`，且不可作为工件的 `locations`。原生工件继续使用 `mediaType=JSON`。静态文件适用项目归档的路径与配额限制，其中包括大小写折叠冲突、单文件 32 MiB、解包总计 256 MiB、ZIP 64 MiB 和 10,000 个条目。

静态文件范围由项目文件库中的 `static` 路径确定，采集时逐级核对读取权限。归档保存文件相对路径和内容，文件身份、所有者、授权和历史由各文件库管理。发布记录或导入包没有静态条目时，以其清单为准。当前文档单文件提交保留此前提交中的静态文件，同项目 Git 恢复的后续提交记录恢复时目标文件库的静态文件。

CURRENT 采集、选择性导出及 RELEASE 裁剪共用同一目录与组包规则：先按对象选择，再重新组合所选行和 JSON Pointer，不能直接复制共享列表而带入未选记录。导入、Git 历史读取与恢复使用同一 manifest 定位逻辑解码每条原生记录；不从文件名反推身份，不增加旧路径别名、旧结构转换或历史格式回退。

普通 ID、中文与正常点号原样保留；仅对路径分隔符、Windows 非法文件名字符、百分号及保留名称作必要的百分号转义。例如 `TestOnt01:H2` 写为 `TestOnt01%3AH2`，原 ID 中的 `%` 写为 `%25`。原生主键仍完整保存在 BODY 和 `manifest.objects[].sourceKey`；编码仅用于组成路径。

模块导入为没有来源 ER 文件的表补充设计文件时，自动文件名同样对目标数据库 ID 作上述路径转义；ER 正文中的 `resourceId` 保留原值，已有来源 ER 文件的名称不变。

机器格式见 [manifest schema](../../../locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json)。`formatVersion` 固定 2，不设 format 1 自动兼容。Git 层检查清单结构、原生 JSON 形状与身份、文件路径、限额、bytes/SHA 和摘要，按原字节保存/取得正文。跨项目导入另核对声明引用、真实归属及选择，并执行主键替换。

workspace 在线请求与采集目录只使用 `docType`。数据库存量由独立的一次性工具处理，不在归档读取、恢复或导入时自动转换旧字段。

| 字段 | 冻结规则 |
| --- | --- |
| sourceProjectIdentity | 独立持久 UUID22，不是 applicationId、名称、路径或 Git URL；来源 A/D 相同原主键不混同 |
| sourceApplicationId / sourceTopUnit | 来源说明，不能产生目标授权；应用 ID 支持当前真实合同的自定义值 |
| snapshotType / packageScope | DRAFT 或 RELEASE；FULL 或 PARTIAL。FULL/PARTIAL只声明范围，不保证业务可用；全量 Git 保存/恢复/发布要求 FULL；单文档提交形成 PARTIAL 开发态，不能作为全量恢复或正式发布来源 |
| selection | mode=ALL/SELECTED；requestedNodeIds、requestedObjectKeys、requiredObjectKeys、contextNodeIds。ALL 不接受选择列表；SELECTED 至少有一个节点或对象 |
| captureRevision | 一致性读的项目修订号，非负十进制字符串；与已有 workspace revision/baseRevision 字符串独立 |
| files | 每文件 path、bytes、mediaType、sha256；manifest 本身不进入文件 SHA 循环 |
| objects | 每个稳定 typed objectKey 仅一项，附 scope、sourceKey 和 definitions |
| definitions | 同对象可有 DRAFT/PUBLISHED/CURRENT/FORMAL_BASELINE，以及必要精确 version；每份含唯一原生 JSON BODY。本体草稿为 document/CURRENT/0，仅 BODY；正式本体为 ontology/正版本，另有唯一 DEPENDENCIES 文件。配置/资源聚合数组通过 pointer 逐行定位 |
| dependencies | fromObjectKey、toObjectKey、referencePath、dependencyType、required；只表达对象身份依赖，不带版本要求，也不扩充来源定义。启动流程仅提取真实flowCode身份引用，原生optParams.flowVersion原样保留，不生成精确版本依赖或目标绑定要求。definitions[].version继续标识实际归档定义的原生版本，与依赖分开 |
| coverage | included/excluded/diagnostics；遗漏必须有原因。PARTIAL 排除是范围事实，不是目标删除指令 |
| contentDigest | 规范化业务封套 SHA256；不覆盖 createdAt/createdBy/captureRevision/contentDigest，自身不自引用 |

`objectKey={kind,portableKey}` 在一个包内唯一；持久映射再加真实目标租户/项目及 sourceProjectIdentity。kind 区分 page/api/module/role/table 等，禁止把同名字段的值放入无类型字典。portableKey 最长 128 个 Unicode 码点，这是索引容器上界而不是领域原键限制：不超过该上界且不占用保留 sha256: 前缀的标量稳定主键保留原值；复合键、合法长标量键和占用保留前缀的原键统一取 `sha256:` 加紧凑规范 JSON `{kind,sourceKey}` 的 SHA256 小写摘要，sourceKey 保留领域主键全部字段及原值，持久映射存 sourceKeyJson/targetKeyJson。Workspace 的合法节点 ID 最长 160，不能因索引上界缩短。实际 Flow 定义与 i18n 的复合键可能超过 128，不能直接拼接或截断。读取器重算复合键摘要，映射命中仍比对完整来源 tuple；摘要不能充当目标原生业务主键，目标复合字段保存在 targetKeyJson。不得将路径、显示名称或定义版本作为身份。业务局部代码、字典条目代码、msgKey 和普通正文不作任意子串替换。

同对象的草稿/正式定义不建立两个可变身份。表只有在真实 draft↔metadata 对应关系可证明时配对；否则独立身份并报告未配对，不按物理表名称猜测。正式定义或 metadata 作为导入来源说明，不伪造目标正式索引/物理数据库事实。

实时项目采集时，page/api/flow/catalog 的原生 sourceId 若为 null，以自身原生 ID 初始化并持久化到来源数据库，catalog 使用 catalogCode；已有非 null 来源值原样保留。条件更新与采集共用事务，字典包括实际授权读取的关联和引用字典。module 和 TableStruct 草稿仅在 BODY 内存中补值。固定 Git 提交及已冻结定义保留原字节，不为下载补值或重算原提交正文。单对象当前版本查看仍为只读投影。

sourceId 不进入 manifest sourceKey 或 HTTP 命令的新封套，objectKey/portableKey 及文件完整性仍按真实主键/原生 BODY 计算。导入项目对象先核 typed 映射，再在实际目标租户/项目内按同 sourceId 唯一匹配复用 ID；普通字典按目标租户内 SOURCE_ID 定位。无匹配时原 ID 全库未占用则保留，已占用则新分配，写入仍保留来源 sourceId。该决定冻结并在锁内重核完整归属/tuple/摘要和 CAS；同 lineage 多来源映射须有真实 sourceId 证据，内容差异仍明确确认更新。没有原生字段的对象不造 sourceId，FULL Git/Restore 原键及共享资源 REUSE 保护不变。

按对象 kind/portableKey、文件路径、定义 state/version 和引用键排序；系统聚合列表按完整 sourceKey 排序，对象内部的业务数组顺序保持。归档产生的原生对象正文和 manifest.json 统一使用 `JSON.toJSONString(..., JSONWriter.Feature.PrettyFormat, JSONWriter.Feature.WriteMapNullValue)`，UTF-8 多行文本便于逐行比较，保留普通 null 与原字符串内容。源码、Markdown 等保留在原生字段中，字段内 CRLF 不归一化。Git/ZIP 层对已经形成的 BODY byte[] 原样保存与读取，不再次解析或格式化。此次捕获时间/操作者只进入清单封套，来源已有审计列仍按原生属性保留。摘要封套继续采用紧凑规范 JSON（UTF-8、键排序），`canonicalBytes` 只用于摘要/键/指纹，不作为归档对象文件的格式；实际文件 SHA 与 bytes 取 PrettyFormat 后保存字节，换行或缩进变化属于内容变化。FULL 与 PARTIAL 的范围/selection 纳入摘要，不复用原全包摘要。

页面的 `pageDefinition`、`appPageDefinition`、`dataStructure` 在 `PageDraft` 和 `PageDefine` 中统一使用 Fastjson2 `JSONObject`，与接口和流程定义一致。HTTP 草稿创建/更新及新采集的页面正文使用 JSON 对象或 null，以现有 PrettyFormat 生成可逐行比较的文件，不为页面添加另一套归档转换。数据库表和列保持原有 JSON 文本存储，DAO 负责对象与文本转换，页面写入显式使用 `WriteMapNullValue` 保留嵌套 null。除上文 SOURCE_ID 初始化外，读取/导出不回写已有正文；后续保存/导入/恢复保持 JSON 数据语义、业务数组顺序及源码字符串中的 CRLF，但不保证原 JSON 外层空白、缩进或属性顺序的字节形式。已有固定 Git 提交、冻结包与下载字节仍保持不变，不重写历史提交。

路径拒绝绝对地址、盘符、反斜杠、空段、`.`/`..`、符号链接、重复 entry、Windows 大小写折叠碰撞及保留名称冲突。只允许清单里的文件；全部侧文件必须校验。未知清单 kind/版本或文件完整性错误阻断 Git 操作。导入时另行验证原生字段与必需引用，不能跳过对象后报告成功；不增加业务格式转换封套。

Git 保存、历史读取、同项目恢复、版本标记和 ZIP 文件交换共用 ProjectArchiveIO 的单一格式入口，校验清单 schema、路径、文件 bytes/SHA256、完整 JSON、BODY 位置、正文原主键、来源项目身份与 docContent/工作区形状；不检查业务字段值、依赖是否齐全、配置分类或运行字段类型，也不以 coverage 中的历史 ERROR 阻断文件读写。FULL 直接序列化 ApplicationInfo.appSetUp 的完整 JSONObject（包括空对象或 null），未知扩展和旧字段类型原样保留。引用提取只记录明确静态引用，不影响版本合法性。FULL 表示采集范围，不是跨项目导入的可执行凭证。RELEASE只允许流程的真实DRAFT/0例外：该flow对象仅此定义，原生flowVersion也是数字0；其他DRAFT正文拒绝。创建tag不代替领域发布。模块导入的主键冲突、目标绑定、权限和真实身份引用转换由导入会话及ProjectImport统一处理，上传读取归档不执行这些目标检查。文件损坏、非法身份和无法解释的 JSON 始终阻断读写。

默认引用提取仅收集明确静态路径，不发动态、未知节点、必填值或参数语法诊断，不执行表达式。`OptNodeParamUtil` 的共享静态判定复用实际运行包装类型，variable/template/variable-template/json-string-template 等包装保留原文，constant/function/expression 不作为运行包装展开；list-as-map 以最后同key值生效且template优先。跨项目导入独立使用 extractForImport，正常已识别的运行表达式不报静态 ID 缺失，未知引用形态仍记录不能自动重写的迁移事实；它不检查表达式合法性。Git保存、恢复和发布计划不展示接口开发诊断。

`create-flow` 的 `optParams.flowVersion` 原样保存，包括 plain/list-as-map 中的显式值及表达式。省略或 null 时运行引擎使用最新正式版本，显式正数则使用指定版本；导入导出不查询或核对这个精确运行版本，不提供精确版本映射绑定，缺版本仅可给出非阻断 warning。目标 `flowCode` 的真实身份、归属及授权仍需核对，不能用版本提示替代身份或权限证明。

本体版本0及辅助文档可在业务未完成时交换，保留原生 JSON，不补造发布态，不用 shadow 副本或清洗/裁剪通过业务校验。正版本导入要求正文对象及存储身份，正文和依赖索引中已声明外部ID须有验证过的目标映射；缺失或无法解析为ERROR，不沿用来源ID冒充目标。两类来源均不要求业务发布检查或评审；原生身份、真实归属/授权、JSON完整性、路径及文件/包摘要继续校验。

跨项目导入当前本体草稿时，真实 `source` 结构中的资源和工件引用复用已验证的目标映射；普通说明和历史文本不作子串替换。没有目标映射的辅助引用仍按本体合同保留供后续编辑，不因模型未完成阻断交换。

同项目 FULL DRAFT Git 恢复使用统一归档合同：固定 SHA、来源租户/应用/项目身份、正文原键、JSON/工作区结构、路径及文件摘要仍需有效，不执行接口字段值、引用完整性或配置类型校验。源版本、当前保护快照和 DB 已应用检查点都按版本存储冻结，允许含尚未完成的接口和历史扩展设置。appSetUp 完整替换为源 JSONObject，其他非 Markdown docContent 经明确 codec 序列化回数据库字符串；不改业务引用值、不执行跨项目绑定转换。原键占用与归属、授权、HEAD/revision/generation/configRevision CAS、共享表及运行引用保护继续有效；恢复仅更新研发态，不覆盖正式数据与运行凭据。

发布版本恢复先由`getReleasedArchive`核验本应用RELEASED记录、原RELEASE操作、注释tag对象、commit及包摘要，再派生独立FULL DRAFT。计划冻结`sourceType=RELEASE`、`sourceVersionId`、`sourceTagName`、`sourceTagObjectId`、`sourceCommitId`、原`sourceContentDigest`及`projectedContentDigest`，全部进入fingerprint。应用及page/api/flow等领域身份保留；正式流程的native节点/流转和flowJsonDesc只在明确身份字段共用新nodeId/transId映射，子行写0，不替换普通文本或正式行。表按当前授权同资源及真实同名草稿核验，派生真实TableStruct与V2 tableDesign，清历史physical/metadata状态声明；没有实际草稿才分配独立draftId，不能把metadataId当作新草稿凭证。

Apply的DB_APPLIED回执与最终回执中，`sourceContentDigest`均是实际DRAFT投影摘要，不能在完成时替换为原RELEASE摘要；`projectedContentDigest`保留同一投影证明，`releaseSourceContentDigest`另记录原RELEASE摘要，`restoreContentDigest`记录实际落库后冻结的研发结果。三种内容事实分别保留，原操作完成失败只续办缺失回执，不重采来源或重放数据库/Git动作。

发布恢复在DB写入前持久保存原RELEASE(`restore-release.zip`)、研发投影(`restore-source.zip`)及当前保护(`protection.zip`)三工件。普通开发恢复只需后两件。当前额外草稿的移除进入完整预览；版本中不存在的历史开发现场不从当前DB补齐。DB_APPLIED后只读取同事务冻结的准确结果形成`restore.zip`，在原开发expectedHead后新增commit并续办原推送；不reset/merge、不改原tag、不重复落库或重新解析来源tag。资源撤权先恢复合法关联/权限后重新预检；未保护的实际同名草稿先在本应用ER中显式纳入保护；共享影响不能证明时使用独占资源或导入模块路径，不跳过保护后宣称恢复完成。

恢复复用原生目标读取器的专用归属模式：实际page/api/flow/document行自身applicationId证明同应用时，历史moduleId是否存在不作为归属或恢复条件；ApplicationInfo的实际租户已经验证，原生行topUnit为空是中性值，非null时必须匹配该租户。来源正文使用同一归属原则；跨项目导入的原有归属规则不变。RolePower没有应用字段，须由实际角色及API/module证明归属；实际目标缺失时可使用同一已验证源归档中明确owned的API/module，来源正文不能覆盖实际外项目原键冲突。不能证明归属的复合行仍拒绝，表及共享服务继续使用真实授权和共享影响证明。

## 选择、依赖与追加

导出先取可信来源树与补充对象清单。SELECTED 节点属于来源项目，目录按 parentId 递归收全部后代；引用闭包只向必要目标扩展，不因其他对象反向调用所选接口而把它们一并导出。预览分别显示用户所选、自动依赖、结构祖先、相关配置和外部绑定；越权依赖阻断，不能隐式扩成 FULL。

导入先验证整个包，再规划实际子集。必需依赖要么在包内明确补选，要么绑定目标兼容对象；包外依赖只能绑定授权对象。聚合模块/角色/权限/上下文侧文件按所选对象和条目裁剪，不能借合并侧文件清空目标上下文或全部 RolePower。COMMON 模块固定绑定目标应用唯一 `MODULE_TYPE='C'` 记录的真实 moduleId；缺失或多条时阻断，不按 ID 公式或名称推算、不重新分配或复制。目录不产生 moduleId。

目标目录固定为已有目录或根；落点、所选 key、闭合依赖、模块/资源绑定及确认更新都进入 fingerprint。来源路径仅创建所需层次，既有目录/文件和未选 tombstone/映射保留；同名碰撞要求改落点/明确改名，不按名字合并或自动加后缀。已映射节点不自动搬移。既有 singleton 无可信同源映射时保留/略过，必需引用无法绑定则阻断。

全量研发恢复与追加导入复用原生身份、归属和并发锁核心，采用不同写集合。恢复不作跨项目引用转换，允许预览内的移除，但不能级联删除 UserRole、成员、实例；有保护冲突阻断整次。导入写集合只有新增/复用/确认更新，不生成目标删除操作，所有选中 ID 预分配后再转换引用。项目内容、revision/generation 与回执在同一事务写入；导入另记录来源映射。

## DTO 与计划生命周期

DTO 使用专用字段白名单；不接受 ApplicationVersion/ApplicationInfo PO，也不接受任意服务器路径、topUnit、创建人、成功状态或目标 applicationId。路径中的目标由服务端读取真实 ApplicationInfo 后授权；version/operation/upload/plan 再检查用户、真实租户和项目归属。下述新增 revision/generation 一律以非负十进制字符串传输。

| 命令 | 必需字段 | 约束 |
| --- | --- | --- |
| Selection | mode、nodeIds、objectKeys | ALL 两数组为空；SELECTED 非空，拒绝未知/重复 key |
| SnapshotPlan | 当前目标路径；无请求 body | FULL，不提供 selection；返回 expectedRevision/expectedGeneration/expectedHead/contentDigest |
| SnapshotCommand | planId、fingerprint、expectedRevision、expectedGeneration、expectedHead、idempotencyKey | note、configRevision 可选；expectedHead 必需，完整 40 位 SHA 或明确 null 空分支，不能省略后盲写 |
| ObjectCommitCommand | kind、sourceId、idempotencyKey | kind 为 page/api/flow/document；sourceId 是原生主键；note 与 expectedGeneration 可选，传入代数必须匹配。提交正文来自服务器已保存状态，不接受客户端正文、路径、HEAD或配置 |
| RestorePlan | sourceCommitId或versionId，严格二选一 | 前者完整40位SHA且同应用FULL DRAFT；后者UUID22已核验发布记录，先RELEASE→DRAFT投影。返回完整增改删、保护诊断及冻结来源证明 |
| RestoreCommand | planId、fingerprint、expectedRevision、expectedGeneration、expectedHead、configRevision、idempotencyKey | 全部必需；expectedHead为40位SHA或明确null，配置/代数必须等原计划；不接收新正文、变更清单或部分选择 |
| ReleasePlan | 无请求 body | 冻结当前应用的完整正式快照及 Git 基线，返回计划凭据、内容摘要、对象数和文件数 |
| ReleaseCommand | planId、fingerprint、expectedRevision、expectedGeneration、idempotencyKey、versionLabel | 版本号填写固定 V 前缀之后的部分。note 可选，最多 2000 字。可选的 expectedHead、configRevision 必须与计划一致。确认时校验版本号与标签唯一性，版本号和说明一并计入幂等请求指纹 |
| ExportSourceQuery | sourceType，RELEASE 时 versionId | CURRENT 从服务器，RELEASE 从固定合法版本；返回可信树、补充对象、来源 revision/commit |
| ExportPlanCommand | sourceType、selection；CURRENT 的 sourceRevision / RELEASE 的 versionId | 冻结来源、真实范围与摘要；不创建 ApplicationVersion |
| Upload | multipart ZIP | user/tenant/current target/digest/TTL 绑定；仅暂存，返回树与基础诊断 |
| ImportSessionCreate | uploadId、selection、targetDirectoryId（根用null）、idempotencyKey | 固定完整来源及本次选择，返回持久sessionId；不写设计/DDL或依赖工件 |
| ImportDesignPlan | databaseMappings、tableChoices、expectedSessionRevision、expectedRevision、expectedGeneration | 每源库一条{sourceServiceId,targetServiceId}，target可重复；同目标库同名表的冲突组以{targetServiceId,tableName,sourceTableId}显式选择来源；skippedObjectKeys可选，ER文件按来源文件身份处理 |
| ImportDesignCommand | planId、fingerprint、expectedRevision、expectedGeneration、idempotencyKey | 只写冻结共享表草稿与tableDesign，非metadata/DDL；回执后等待正常发布 |
| ImportVerification | idempotencyKey | 核验设计指纹、真实物理结构及真实metadata并持久证据；无DDL，不分配新IMPORT操作 |
| SessionImportPlan | moduleBindings、resourceBindings、confirmedUpdateKeys、expectedRevision、expectedGeneration | skippedObjectKeys可选；仅METADATA_VERIFIED阶段；服务端从会话固定来源/选择及真实metadata证明补数据库绑定 |
| SessionImportCommand | planId、fingerprint、expectedRevision、expectedGeneration、idempotencyKey | APPEND，事务先写页面/API草稿及流程0；不接受新正文/选择/绑定；本体0写草稿，正版本同步根草稿并按N替换正式及依赖，其他正式对象保持；提交后独立发布本次新建/更新的页面/API/流程 |
| ImportSessionAbandon | expectedSessionRevision | 只在原操作结果可核对时放弃；不回滚已写设计、DDL或元数据 |
| ImportSessionDecisions | expectedSessionRevision、moduleBindings、resourceBindings、skippedObjectKeys、confirmedUpdateKeys | 保存用户选择并使旧内容预检失效；保存选择不等于证明目标有效，预检和执行仍核对实际目标 |
| ImportPublicationRetry | expectedSessionRevision | 对已提交导入的未完成发布项显式重试，使用当前修复后的草稿，成功项不重复发布 |
| Retry | 路径中的 operationId；无请求 body | SNAPSHOT、RESTORE、RELEASE、IMPORT；原 creator 核对原操作，只补确切缺项，不接收重复幂等键或新输入；RESTORE DB_APPLIED后不再落库或采当前正文 |
| AutomaticGitAbandon | expectedState、expectedPhase、confirmStopGitSync=true | FAILED/NEEDS_REVIEW且原phase按类型匹配：SNAPSHOT为ARTIFACT_READY/LOCAL_COMMITTED/BRANCH_PUSHED/REMOTE_VERIFIED；RELEASE另含TAG_CREATED/TAG_PUSHED；两者非dbApplied。RESTORE须dbApplied且为DB_APPLIED/LOCAL_COMMITTED/BRANCH_PUSHED/REMOTE_VERIFIED。保留全部已完成/未知事实，终态ABANDONED并非同步成功；手动GIT_SYNC使用独立入口 |

各独立 endpoint 请求 body 可机器校验的最小规则见 [command schema](../../../locode-platform-core/src/test/resources/project-version-v2/contracts/version-command.schema.json)。请求路由选择 schema 中对应 definitions；没有 commandType/operationType 请求字段或泛 EXECUTE 接口。commands.json 的 requestSchema/endpoint 仅测试脚手架，实际 HTTP 只发送 body，null 表示不发送 body。模块/资源绑定只采用 {source: objectKey, target: 原生目标 PK 元组}，具体 PK 字段/容量/授权由领域预检核实，不提供精确版本映射字段。upload与尚未接受执行的plan有效期30分钟，来源/目标、权限、绑定或内容变化须重新预检；TTL 不提供配置面板。导入会话的完整来源、阶段计划及已接受操作证明持久保存，不随upload或内存计划消失；等待正常DDL不持有项目写门禁。下载只读有效ExportPlan冻结产物，重复下载不重采样。

客户端写请求前持久保存 idempotencyKey。同项目同键输入摘要必须一致；超时未收到 operationId 时按原键查询，不能盲目重发找到 ID。结果未知时保持编辑冻结，成功重载，确认未落库/完整回滚才解除；重回项目先核对未决操作。幂等记录与 DB_APPLIED 的事务边界详见持久化合同。

当前文档提交复用持久 SNAPSHOT 操作，内部冻结 kind/sourceId、项目修订/代数、配置修订、父提交与远端父提交；远端失败保留本地提交，重试只使用原归档补原推送。归档保留上一个 Git 版本的其他正文原字节，只替换当前文档主定义和路径元数据，不自动提交引用对象；未提交依赖以 WARN 标明。首个提交使用最小应用上下文和该文件及祖先节点，不写全量 workspace 单例。新的单文档归档是 PARTIAL，整项目恢复仍严格要求 FULL；当前正文与路径均未变化时复用现有提交。共享父目录名称或层级发生冲突时需先保存全量快照，避免移动其他已提交文档。

## API 固定路径与返回

保留 `GitVersionController` 与 `ApplicationVersionController`，没有第三套交换控制器。公开路径与请求规则如下；实际入口以控制器和对应请求白名单为准。

用户已确认旧公开接口未实际使用且无其他调用。以上仅保留控制器分工，不承诺保留旧 endpoint、DTO 或方法；不符合本合同的直接改造或删除，内部依赖、测试、文档同步替换，不增加兼容别名。可满足新目标的 Git 操作、原生数据读取和导入主键转换能力优先复用。

- `/app/git/{applicationId}/config` GET/PUT、`connection-tests` POST：仅 HTTP/HTTPS Token；读取只给 hasCredential/脱敏配置，秘密仅受保护写入。
- Git 的 `snapshot-plans/snapshots` POST；`status/commits/commits/{commitId}/commits/{commitId}/files/diffs` GET：全量项目合同，读取固定 SHA 原始文本，不 checkout 共享分支。
- `GET /app/git/{applicationId}/commits/{commitId}/archive` 按完整提交 SHA 下载该次开发归档，保留清单中的 FULL 或 PARTIAL 范围。文件名为 `{applicationId}-{提交号前10位}.zip`。
- `/app/version/{applicationId}/restore-plans`、`restores` POST：固定同项目开发SHA或已核验发布versionId，研发投影/保护及适用的原RELEASE先持久；确切研发结果和DB_APPLIED同事务，随后向前开发Git。失败续原operation retries。
- `POST /app/version/{applicationId}/release-plans` 返回计划以及 `counts.objects`、`counts.files`、`contentDigest`。在计划有效期内，以 `GET /app/version/{applicationId}/release-plans/{planId}/archive` 下载该计划冻结的正式快照。若暂时无法读取 Git 基线，仍可查看计数和下载。计划返回 `canExecute:false` 和诊断，恢复后重新预览即可取得可执行计划。
- `POST /app/version/{applicationId}/releases` 确认发布。发布记录使用 `GET releases` 和 `GET releases/{versionId}` 查询。通过 `GET releases/{versionId}/archive` 下载已发布版本的完整 ZIP，文件名为 `{applicationId}-{versionLabel}.zip`，其中 `versionLabel` 是列表显示的版本号。
- `export-sources` GET、`export-plans` POST、`exports/{planId}/archive` GET：CURRENT/RELEASE 共用，开发交换无 Git 配置门禁。
- `uploads` POST只暂存并预览；`import-sessions` POST冻结持久来源，GET可按创建idempotencyKey核对，`import-sessions/{sessionId}` GET恢复会话。
- `import-sessions/{sessionId}/design-plans`、`designs`、`verifications`、`import-plans`、`imports`、`abandon` POST：依次规划/写设计、核验真实metadata、规划/执行剩余内容及明确放弃。没有项目级直接`import-plans/imports`公开写入口。
- `import-sessions/{sessionId}/decisions` POST 保存该会话的角色/模块/资源绑定、跳过及确认覆盖选择；`publication-retries` POST 重试导入后的未完成领域发布。二者使用会话修订条件，不接受客户端提供来源正文、目标身份上下文或发布成功标记。发布候选随导入事务保存，发布结果记录在现有会话中，不新建控制表。
- `operations?idempotencyKey=...` 和 `operations/{operationId}` GET，`operations/{operationId}/retries` POST：所有版本/Git/导入操作共用状态查询，仍授权原用户/目标。
- `operations/{operationId}/abandon` POST：SNAPSHOT/RELEASE从ARTIFACT_READY起按各自矩阵、RESTORE从DB_APPLIED起按其矩阵，且原状态FAILED/NEEDS_REVIEW时，核对事实后明确停止自动Git后续动作；PREPARED/RUNNING及手动GIT_SYNC不可用。返回ABANDONED及checkpoint.gitSyncAbandoned=true后才解除该原跟踪；保留未知结果，不改草稿、项目计数、commit/ref/tag或远端。RELEASE保持未完成状态及label/tag预留，不能标为RELEASED；后续正常Git保存或发布重新预检。

已配置 HTTP/HTTPS Token 的项目可从冷 bare 缓存读取原 Locode 历史。读取按固定的 development/release 分支和 V tag 前缀 fetch 对象；FULL/PARTIAL 原生包通过租户、应用、项目身份、正文主键、文件字节摘要及分支快照类型校验后，才以普通快进推进 `refs/locode-cache/` 私有引用。DRAFT与RELEASE都使用统一归档格式校验，RELEASE仅允许原生流程DRAFT/0例外，其他草稿拒绝。读取不创建或改变本地分支、HEAD、索引或工作树。`status.head` 优先使用实际本地分支，否则使用经过校验的远端缓存 head；`status.localHead` 单独表示实际本地分支 head，冷读取时为 null。已验证分支被远端删除或非快进改写时拒绝继续，不能 force 或重建历史。

项目与对象历史沿 first-parent 读取连续的受控提交；当前 head 始终严格验证存储合同，遇到首次不含 manifest.json 的祖先结束受控历史，不解析其他合同。边界后的第一个对象定义相对于空历史作为首版本显示。祖先含 manifest.json 但存储包损坏时仍报错，不能将损坏包当作历史边界；固定 SHA 读取也不放宽。

`readCommit`、文件读取和项目 diff 只返回 manifest 管理的原生项目树；分支中的普通未受控文件不加入包或 ZIP。前向写入保留这些原文件，新的原生路径与原未受控路径或文件父路径碰撞时拒绝。冷分支首次写入必须以经过校验的原远端 head 为父提交，expectedHead 核对该原 head；本地分支引用另以 old=null 做 CAS 创建，不以空历史另建孤立提交。原操作的固定 SHA 与冻结产物不随 fetch 重写，Git 重试不重新采集当前数据库正文。

JSON 沿用 `{code,message,data}`；历史和发布列表当前是 limit 限制的数组，不提供分页游标或时间过滤。预检返回 planId、fingerprint、expiresAt、来源/目标事实；snapshot/release/import 计划另按真实服务返回 diagnostics、canExecute 与 counts 等对应字段，导出只读冻结包不声明写入 canExecute；诊断包含 code、objectKey/路径、severity 和可处理原因。计划有 ERROR 不可执行。操作结果包含 operationId、operationType、state、phase、dbApplied、commit/tag（适用时）、counts、error、canRetry；发布 state 与 operation state 分开。

文件下载直接返回授权 ZIP 与安全文件名/内容摘要，不包装服务器路径，不含 Token，也不需要新短期凭证系统。失败沿用 ObjectException 与 zh_CN/en i18n，按领域维护具体键，不把新中文硬编码到控制器。

## 验证入口与请求示例

[测试资源](../../../locode-platform-core/src/test/resources/project-version-v2/README.md)与[契约校验脚本](../../../locode-platform-core/src/test/scripts/project-version/validate-s01-contracts.mjs)用于验证 schema、文件摘要、typed keys、引用和选择规则。合成夹具校验不能替代真实采集、目标映射、事务及远端 Git 验收；各层验证方式和证据要求见[测试指南](testing.md)。

Git payload 统一为原生 JSON BODY：设计、文档、工作区、配置和非秘密资源描述保留真实主键及属性，不拆源码或 modules，不创建 artifact-index。ApplicationDocument 的 plan/requirement docContent 保持 Markdown 原字符串，其余 docType 的 docContent 在归档封套中展开为结构化 JSON 值，再统一 PrettyFormat；数据库 DOC_CONTENT 仍是字符串，导入/恢复写回前将 JSON 值序列化。`.locode/workspace.json` 是该封套，直接从 `docContent.fileTree` 定位目录。不保证已展开 JSON 的原字符串空白、缩进和键顺序；其中普通字符串、源码与 Markdown 原文仍保持。恢复/导入负责目标同步控制元数据，不能重放来源 outbox。

独立请求的当前可执行例子（planId/fingerprint 必须替换为预检原值，下面只说明形状）：

```json
{
  "planId": "ABCDEFGHIJKLMNOPQRSTUV",
  "fingerprint": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "idempotencyKey": "original-import-request",
  "expectedRevision": "9",
  "expectedGeneration": "3"
}
```

这五个字段是 POST `/app/version/{applicationId}/import-sessions/{sessionId}/designs` 与 `imports` 的完整白名单。发布和研发快照执行还需按上表提交各自的必填字段。FULL RESTORE 执行需要这五项及 expectedHead、configRevision，预览只接受 `{sourceCommitId}` 或 `{versionId}` 之一。`snapshot-plans`、`release-plans`、`connection-tests` 和 `operations/{operationId}/retries` 使用空请求体。按幂等键查询使用 GET operations 的查询参数。

## 当前文档提交

POST `/app/git/{applicationId}/object-commits` 只接受 `kind`、`sourceId`、`idempotencyKey`，以及可选十进制字符串 `expectedGeneration` 和 `note`。kind 为 page/api/flow/document，sourceId 是对象原生主键。控制台先保存当前文档，再提交服务器已保存正文。服务端读取当前开发分支父提交，冻结正文、目录路径、项目修订与 Git 配置；沿用 SNAPSHOT 持久操作回执、原包重试和远端核对链路。

首次单文档提交携带该对象、必要祖先目录节点及应用身份上下文；后续以已提交归档为基线，只替换当前对象定义，保留其他已提交正文原字节。新单文档归档不携带完整 `.locode/workspace.json`，目录定位使用 `.locode/workspace-nodes.json`；未提交依赖明确报告，不自动提交其他文档。PARTIAL 不能用于全量数据库恢复或直接生成发布 tag。全项目 snapshot 仍重新采集全部对象并形成 FULL 包。正文与路径未变化时复用原提交及其原包范围并报告 noChange。

## 单对象文件版本面板的只读接口

控制台文件版本面板以当前活动对象自动查询其 Git 研发历史。新增 GET
`/app/git/{applicationId}/object-history?kind=page&sourceId=<pageId>&limit=30`。
`kind` 支持 `page`、`api`、`flow`、`document`，其 `sourceId` 查询参数分别指当前对象的
**原生主键** `pageId`、`optApiId`、`flowCode`、`docId`，不是 BODY 中追溯来源的 `sourceId/SOURCE_ID`。
document 只接受文件文档，不包括 workspace 等内部状态文档。
不接受客户端给任意 Git 路径、分支、租户或项目身份。`limit` 默认 30，范围 1～100，
限制的是该对象实际版本条数，不是先截取最近若干项目提交再筛选。

返回仍为 `{code,message,data}`，`data` 形状如下：

```json
{
  "kind": "page",
  "sourceId": "native-page-id",
  "branch": "development",
  "head": "1111111111111111111111111111111111111111",
  "commits": [
    {
      "commitId": "1111111111111111111111111111111111111111",
      "branch": "development",
      "message": "snapshot note",
      "authorName": "Locode",
      "authorEmail": "locode@localhost",
      "commitTime": "2026-10-03 10:00:00",
      "reused": false,
      "path": "module/example.page.json",
      "state": "DRAFT",
      "version": "0",
      "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
  ]
}
```

`commitTime` 沿用项目提交列表的 Date 序列化。历史顺序沿 development 开发分支的 first-parent
从新到旧，服务端以 version storage 校验同项目 FULL/PARTIAL DRAFT 的 manifest 管理树，按 typed objectKey
匹配该主键。每个提交优先取 DRAFT；对象只有正式定义时，页面/接口取唯一正式定义
（version 为原生发布摘要），流程严格取最高正整数 PUBLISHED 版本。与父提交相比，
正文原始字节、BODY 位置、state 或 version 发生变化
才列出当前提交；只修改其他对象的项目快照不产生该对象的假历史。对象改名/搬目录
仍按相同主键追踪；已删除对象不产生可下载的空版本，较早有效版本仍可列出。

列表中的 `commitId` 始终为完整 40 位 SHA，`path` 仅来自已校验清单的完整 JSON BODY
位置。选择和下载继续复用 GET
`/app/git/{applicationId}/commits/{commitId}/files?path=<path>`，其 `data` 为
`{path,text}`；`text` 保留原生 BODY、统一 PrettyFormat 和嵌套正文原文。
页面 BODY 包含原生页面定义属性；接口 BODY 包含原生 `dataOptDescJson`；流程 BODY
包含原生流程属性及 `nodeList`、`transList`、`flowJsonDesc` 聚合，不能把正文冒充新的交换包。

查询沿用真实项目开发/管理权限、租户和项目身份校验，只读，不采数据库快照，不开始
版本操作，也不改变分支、HEAD、索引或工作树。未配置 Git 且无本地仓库时返回
`head:null,commits:[]`，不创建仓库；已配置冷仓库沿用当前受校验的远端缓存读取规则，
连接或历史完整性失败明确拒绝，不用空列表隐藏错误。

GET `/app/git/{applicationId}/object-current?kind=<kind>&sourceId=<nativeId>` 提供当前
单对象的原生外层 BODY，返回 `{kind,sourceId,state,version,body}`，不会读取 Git。
它在只读一致性事务中按真实应用和原生主键查询完整 `select *`（包含 LOB），页面/接口
只读草稿、流程只读版本0，document 按 docId 读取当前文件文档；缺失不回退正式定义。
deleted、缺失、跨项目/租户或异常聚合明确拒绝，
也不通过 GET 合成或保存草稿。BODY 沿用同一采集器的原生列投影、流程节点/流转聚合、
API 调度运行回执排除及 SOURCE_ID 的内存导出规则；不采其他对象、资源或工作区。

“下载当前版本”在该原生外层 BODY 上合入当前编辑器的最新内存文档差异，生成单个
原生 JSON，不读 Git head。尚未取得 remoteId 的新对象由宿主按当前编辑文档构造其
原生外层，不发送单对象读取请求。
历史恢复和单文件导入只在用户确认后替换当前对象的编辑文档，再走其现有保存、校验和
CONTENT 写门禁；不调用项目 FULL Restore，不覆盖项目或正式定义，不自动发布，不建
Git 提交，不处理包内跨项目引用映射。导入其他项目文件时保留当前对象身份和归属，
其中引用仍须符合当前项目既有编辑/保存合同，不能扩称整包 typed mapping 已执行。

外部 MCP `file_version_restore` 按原生 `kind/sourceId` 及完整 `commitId` 生成普通 artifact stage，调用 `artifact_commit` 后写入当前目标草稿，沿用工件身份、CAS、generation 和未知回执规则。`file_version_create` 的预览读取当前正文和项目代次，确认后提交同一代次下执行时后台已保存的正文。支持的文件类型和工具入参见[MCP 合同](../../mcp/Description/contracts.md#项目-git-与单文件版本)。

单文件导入与恢复保留当前对象的原生身份、模块、SOURCE_ID 及当前审计/发布日期，不用
外来 JSON 的相应字段覆盖当前对象。流程的单文件下载只提供流程定义，排除顶层及
`flowJsonDesc` 中的 `variables`、`stages`、`roles`、`organizes` context 声明；Git 的
固定 SHA 原始读取仍返回完整原文，宿主提取流程定义后生成统一 PrettyFormat 的单文件，
因此流程单文件下载不能宣称与 Git 完整 BODY 的 SHA256 相同。流程单文件导入忽略外来
context，转换后保留当前这四类 context，只把当前流程定义写入 dirty 编辑副本，并提醒
用户正确维护当前 context；后续持久化由正常保存执行。不建立 contextScope
运行合同，不修改共享模块 context，也不修改运行时消费规则。

页面预览沿用设计态页面渲染；接口、流程定义预览分别复用正式 `GatewayCanvas`、
`FlowCanvas`，共同使用节点、端口、连线、布局与样式。只读浏览包装仅保存本地选择和
视口，允许平移、缩放、查看属性；禁用编辑、保存、运行、模块 context 读取与全局面板
发布，并隔离同屏编辑画布的键盘事件。不得用实例运行浏览器代替纯定义预览。

导入确认阶段不写数据库或更新审计日期。随后用户显式正常保存时，仍沿用原保存路径的
服务端更新人/更新时间记录；创建、发布、调度日期和来源 JSON 的审计日期不混用。
