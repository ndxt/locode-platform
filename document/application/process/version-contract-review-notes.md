# 版本合同评审过程记录

本文保留从 application/Description 的三份合同中迁出的阶段性审计、实施计划与补证据目标。整理日期：2026-10-28。原记录中的 S01/S02/S03/S07 等批次名称、当时的源码判断和待办仅用于追溯，不是当前规范、部署状态或验收结论。

现行规则见[归档格式](../Description/archive-format.md)、[持久化与操作](../Description/operation-contract.md)、[引用映射](../Description/reference-mapping.md)；验证方法见[测试指南](../Description/testing.md)，实际验收和写入口审计分别见[验证记录](version-validation-records.md)、[写边界评审记录](version-write-boundaries-review.md)，当前待办见[领域 backlog](../backlog.md)。以下摘录保留原意，已被后续决策替代的方案不得直接作为实施依据。

## 归档格式：验证向量与后续接入

原位置：[archive-format.md](../Description/archive-format.md)。以下保留整理前原文，其中阶段名称、待办与完成判断仅反映原记录时点。

### 原节：验证向量与后续接入

[测试资源](../../../locode-platform-core/src/test/resources/project-version-v2/README.md) 包含规范化全包、类别子集包、同来源/跨来源身份、草稿/正式、无节点、表、角色 A/M、scope、字典树、本体辅助文档与流程版本参数保留、普通正文保留及 5/6 排除案例。它们是合成契约 fixtures，不是已创建的 TestDB OA，也不是实际运行的页面/API/流程。

执行 [契约校验脚本](../../../locode-platform-core/src/test/scripts/project-version/validate-s01-contracts.mjs) 检查 schema、全部文件 SHA/bytes、封套 digest、typed keys/引用闭合、选择语义、反向依赖不扩张、A/M 类型、普通正文以及 B/C 映射独立的预期向量。schema/fixture 校验通过只证明 S01 合同自洽；S03/S04/S07/S11 要用实际原生采集器/读取器/映射事务实现同一向量，不能沿用 S01 脚本结果冒充功能测试通过。

## 持久化合同：初次迁移执行顺序与静态核验清单

原位置：[operation-contract.md](../Description/operation-contract.md)。以下保留整理前原文，其中阶段名称、待办与完成判断仅反映原记录时点。

### 原节：9. 后续迁移执行顺序与门槛

1. 读取真实库、主表/引用表的列长度、collation、索引、实际历史记录及孤立所属记录；确认目标是平台测试库，TestDB 是项目名而不是数据库连接名称。S01 不建立连接。不以用户确认旧接口未使用为由删掉真实表数据。
2. 生成增量 SQL 与 dry-run 数据迁移工具，建议使用新的日期脚本并同步 createTables.sql；采用已有 information_schema 判存在模式，检查已存在列的类型/索引组成，不能“存在就跳过错误定义”。脚本不自动随服务启动执行。
3. 私有保存表结构、应用配置、版本记录及相关映射的原始备份与摘要；敏感 JSON 不进入仓库或普通执行日志。先在隔离 test 数据/临时表演练和故障回滚，输出数量、约束冲突及字段迁移审计。
4. 添加 ApplicationInfo nullable identity 和计数列，回填一次 UUID22，验证长度/唯一性，再收紧 identity 非空。按实际短列清单统一宽化应用/模块引用，不修改原生 ID；新建 operation/mapping 表与组合索引。
5. 版本表增量列与类型修改先保留历史可空状态，回填真实租户和 identity；旧记录不自动发布。重复标签或缺属主先解决明确归档方案；有冲突则停在检查阶段，不自动改标签、删记录或略过 UNIQUE。
6. 迁移 Git/运行 JSON 与秘密写入，核验 unknown owner 和冲突报告；一次性切换活动调用者、请求门禁和读 DTO，再更新前端队列。直接改造或删除旧 Git/Version endpoint、DTO、算法及对应测试/文档；新映射起始为空，不为旧包或旧业务版本设计迁入和兼容路由。
7. 手工 apply 前确认备份可读、目标库/项目和差异正确。MySQL DDL 不能当作普通多表 DML 回滚；按阶段备份、核对和补救，不承诺事务能自动撤销全部 ALTER。
8. 完成后核对列、组合索引、NULL/重复记录、身份稳定、计数单次递增与字段迁移等价；保留未执行/失败项。再按 AGENTS 的重建/依赖安装流程启动、验证登录与代理，真实测试必须没有 assumption skip。

一期不新增外键级联删除。新表通过 typed 服务的实际租户/项目/identity 检查维护关联完整性，唯一键处理并发；删除项目或资源的其他业务流程不得顺带清除来源证据，必要清理由后续明确审计完成。

### 原节：10. 本合同的核验与实施阻断清单

本轮核验是源码/SQL 静态读取，没有测试通过或实库执行证据。后续必须验证：自定义长应用 ID 及派生通用模块不截断；UUID22 大小写区分；同租户/不同租户操作键隔离；同键异内容拒绝；HTTP BIGINT 十进制字符串无精度损失；workspace/project 修订独立；配置 owner 迁移不丢运行字段；DB_APPLIED 与数据写入原子；进程中断只待核对；同来源不同目标主键独立且映射唯一；复合键及 160 字符 nodeId 的原元组/摘要不丢失；同 digest 不同完整元组阻断；只读导出没有持久 operation 且 30 分钟失效；旧记录不会冒充 RELEASED。

以下是实施前必须取得的环境事实，不新增业务选项：实际数据库 DDL/版本/排序规则及短列宽化清单；真实历史记录约束冲突与孤立数据处置报告；实际可用的框架 aescbc 加解密依赖；单主 API 实例及持久暂存目录保障。旧来源证明和旧包兼容不再是一期任务或门槛。无法取得所需环境事实时保留现有数据，报告精确阻断，不执行猜测迁移。

## 持久化合同：Git 配置列容量初次审计

原位置：[operation-contract.md](../Description/operation-contract.md)。以下保留整理前原文，其中阶段名称、待办与完成判断仅反映原记录时点。

现有 git_config 为 varchar(2000)。S02 在配置 JSON 迁移前把它宽化为 TEXT，既有列字符集保持；专用 DTO 对字段长度和完整 JSON UTF-8 字节大小设置不超过 TEXT 容量的限额，超限拒绝，不能截断 Token 密文或丢未知扩展。此变化属于已知结构迁移清单，不在 S01 执行。

## 持久化合同：Git 配置与运行字段初次拆分审计

原位置：[operation-contract.md](../Description/operation-contract.md)。以下保留整理前原文，其中阶段名称、待办与完成判断仅反映原记录时点。

当前代码证据为 `SettingsWorkbenchView.tsx:285–315,333–350` 优先从 gitConfig 读运行字段，`settings-configuration.ts:17–25` 写运行字段到 gitConfig 并保留未知扩展；这不是已具备 Git 表单。后续一次性迁移先备份两个 JSON：若旧 gitConfig 的运行字段存在，以当前活动界面使用值迁入 appSetUp；appSetUp 的非运行字段保留；不同值记录脱敏字段冲突及确定结果。未知字段先盘点 owner，不删除或改名猜测。迁移验证后一次性切换所有活动调用者为单一 appSetUp 运行读取，禁止双读双写。

## 引用映射：S01 fixture、S03/S07 扩充目标及字段交接

原位置：[reference-mapping.md](../Description/reference-mapping.md)。以下保留整理前原文，其中阶段名称、待办与完成判断仅反映原记录时点。

### 原节：当前 S01 fixture 与 S03/S07 扩充验收目标

当前已落盘的是 [project-version-v2测试资源](../../../locode-platform-core/src/test/resources/project-version-v2/README.md) 中FULL/PARTIAL两份规范化最小fixture及命令/预期向量，它们不是TestDB对象，也不是完整实际数据库采集证据。当前schema/契约脚本实际检查范围以该README及根代理记录的真实结果为准，不能从下面清单推断每条已创建或已校验。

下表明确是 **S03/S07扩充领域验收目标**，供实际原生采集器和ReferenceAdapter实现时补齐。它不表示S01已覆盖adapter、领域发布、DB事务、性能或远端Git。真实OA仍按T01执行，恰好三页面、六组接口、两表、一步人工审批；特殊工件由文件fixtures补充。

扩充时使用同一组平台 native rows 分别按 Git DRAFT、CURRENT、RELEASE purpose 采集，再从冻结交换包派生 PARTIAL；不能用 mixed-format 存储向量证明 live 来源选择。再补B/C目标映射与少量单因素非法变体，避免维护互不相关的大批正文。源tuple变体同时覆盖复合字段超过128、合法长标量及原值以sha256:开头的场景，断言完整sourceKey/targetKeyJson和命中比对，不靠截短字段通过校验。

| S03/S07建议扩充对象清单 | 后续必须补齐的内容与断言，非当前完成清单 |
| --- | --- |
| application一个；common和普通业务module各一个 | 不含真实tenant/secret；业务module的preModuleId/pageCode可选明确引用；common目标公式可验证，目录与module ID明显不同 |
| 普通 page、React page、仅正式无草稿 page | 存储 mixed fixture 可表达两态；live Git DRAFT/CURRENT 仅有草稿主体，formal-only 明确未纳入；RELEASE 仅正式。React source/modules 中旧 ID 普通文本保持 |
| api两个 | 正常API引用类别表和外目录公共API；两API相互调用形成最小循环，验证身份可预分配；dictionary节点用真实字段catalog，附静态字符串和不能自动迁移的运行包装变体 |
| flow 一个 | 0/1/3 并存时 Git DRAFT/CURRENT 仅 0、RELEASE 仅 3；仅 0 时 RELEASE 保持 DRAFT/0。API 显式启动版本只保留原参数，不扩大源、不做导入版本匹配；节点/流转和局部代码按领域转换 |
| 四种Flow*Define各一个 | 模块局部roleCode/organize角色/stageCode/varName包含重复局部字符串以证明类型隔离；formulaCode与expireCallApi有明确绑定 |
| document：requirement、tableDesign各一个；workspace结构一份 | requirement含普通旧ID/URL负例；ER文档明确sources；FULL workspace保留空目录、原控制字段、一个tombstone且未带对应活动正文；PARTIAL不带完整树 |
| table 两个、relation 一个 | Git 保留原表设计；交换只有显式元数据和布局，所有 N 库 descriptor 在 PARTIAL 不裁掉；metadata→真实设计→正常发布→物理/metadata 读回→真实绑定。多源同 target 的同名/关系冲突不自动合并 |
| ontology辅助事实及草稿文档 | 含缺失 table/page/api/flow/role/requirement、非完整 scope、version 和任意记账扩展，验证不生成强制依赖且 JSON 完整保留；外层文档身份/模块/权限仍有效，正式辅助事实不充当导入候选 |
| S项目role一个、A/M RolePower各一项、data-scope两个 | A逗号scope列表逐项映射；M.optApiId故意与API旧ID形似但映射module；另有null/空/all变体，M带scope为拒绝变体 |
| service/catalog/rule/formula各一个、各自必要resource-binding | 只放非敏感定义；catalog含两条parentCode树；目标已有兼容绑定，R/W不提升；缺资源/错误类型/越权为非法变体 |
| i18n条目两个 | 相同语义msgKey在不同应用不会串；msgValue保留旧ID文本；目标已有同键不同内容冲突，不靠改键解决 |
| B、C映射与目标保留哨兵 | 同包各自targetId不同但typed引用闭合；B既有无关page/上下文/权限不在更新集合；分批PARTIAL复用共同依赖；源A/D相同旧ID不串对象 |

存储拒绝变体覆盖：重复 objectKey/定义身份、未声明 path/pointer、空 SELECTED、错误引用类型、目录循环、秘密字段和来源 tuple 不符。PARTIAL 不能做 FULL Git 恢复；缺必要真实目标、M 权限带 scope、错误资源授权等由独立导入预检拒绝，不能当作来源包字节损坏。每个变体只改一个因素并断言明确诊断，不为了当前实现能读而保留旧格式回退。

### 原节：尚未闭合的字段与后续交接

| 待核对项 | 必须取得的证据 | 对当前S01的影响 |
| --- | --- | --- |
| page/React内部导航、action、fetch、消息键、sourceKey真实位置 | 现有页面contracts＋现有fixtures＋T01实际保存正文；记录精确JSON路径/discriminator和值类型 | 不能写“全部页面引用已支持”；S03收集、S07适配前补齐 |
| moduleConfig与appSetUp分类 | appSetUp的14个运行键已由ApplicationConfigurationFields/活动调用者确认，含loginPage、frameworkPage及pageCode，见E36；moduleConfig、mobile/optAgent其他扩展仍需producer/consumer证据 | Git FULL appSetUp完整JSONObject直接序列化，未知扩展、旧类型、空对象和null原样保留；顶层IM运行身份不进入包。内容交换/导入采用独立迁移合同；正式版本标记不重复字段值/类型校验。同项目Git恢复完整替换历史appSetUp，PARTIAL仅应用描述；追加导入保留目标配置 |
| 草稿表/正式表身份配对及共享影响 | ER sources、TableStruct发布/恢复接口与真实服务metadata映射；共享项目权限 | 同名无证据不配对；formal目标只能真实绑定/待发布诊断 |
| 流程运行版本、roleType/局部角色、D(C)调用 | 实际最小流程图、发布输出、静态路径和实例固化版本证据 | 不能把所有 roleCode 当系统角色；RELEASE 来源取最大未删除版本包括 0。启动参数可指定版本，但导入不核版本匹配；已有实例不重新选择最新 |
| referenceType/referenceData、规则/表达式动态引用 | 真实列定义、规则contract和目标资源兼容证据 | 未能判定必需引用则阻断；不采用全文replaceAll |
| ontology辅助输入与记账边界 | 实际保存的完整 JSON、平台文档权限及 Agent 读取方式 | 不以 projection/lifecycle/requirement 等资料引用或完整性约束应用；不直接导入正式 OntologyDependency 行 |
| i18n msgValue编码 | I18nMessage API真实记录与页面消息键使用 | 没有语言字段就不臆造language复合主键，保留msgValue原值 |
| scope实际字段长度 | OptDataScope:22/31标length=16，但:24使用UUID22生成；需核对现有平台SQL及真实DB列长度 | 不臆测现库已截断/已兼容；分配ID前核对，不能为绕过约束临时截短UUID |

S01规范化fixture可冻结上述已确认实体边界与诊断规则，不能提前宣称S03全量采集、S07引用覆盖或S11追加事务完成。新增adapter的实现以最终schema枚举和路径注册表为唯一规则源，旧WorkspaceReferences只是替换对象之一。

## 引用映射：E04 旧导入实现审计

原位置：[reference-mapping.md](../Description/reference-mapping.md)。以下保留整理前原文，其中阶段名称、待办与完成判断仅反映原记录时点。

| E04 | S01审计的旧ExchangeManagerImpl包含整体应用写入、共享资源写入和流程上下文delete-all；定向检索已确认无活动controller调用，S08前已移除旧接口、实现与专用死测试，不作为新导入合同 |

## 引用映射：E34 旧附件导出审计

原位置：[reference-mapping.md](../Description/reference-mapping.md)。以下保留整理前原文，其中阶段名称、待办与完成判断仅反映原记录时点。

| E34 | [file/po/FileFolderInfo.java](../../../locode-platform-core/src/main/java/net/locode/platform/file/po/FileFolderInfo.java)：17；原ApplicationVersionManagerImpl附件导出和正式表转草稿是S01审计对象，旧v1入口已移除。新loader不注入File/运行实例DAO，也不读业务数据库 |
