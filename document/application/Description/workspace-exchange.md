# Workspace工件交换与来源映射

本专题说明workspace交换；项目版本包以archive-format.md的现行formatVersion=2为准。

## 当前合同

2026-10-02 用户确认：项目 Git 保存、读取与版本 ZIP 使用数据库原生 JSON，不经过页面、接口、流程的编辑器格式转换，不拆分 React 主源码或 modules。本文件替换此前的离线工件转换合同；旧 `WorkspaceArchive`、`artifact-index.json`、Java 归档 codec 和来源 `sourceId` 回退不再是项目版本合同，不新增历史格式 reader。

完整规则以 [项目版本与发布方案](testing.md)、[归档与 API 合同](archive-format.md)、[领域引用矩阵](reference-mapping.md) 和 [持久化合同](operation-contract.md) 为准。本文件说明在线编辑格式、文件路径和归档之间的边界，不宣称完整恢复、跨项目导入或发布已经通过真实环境验收。

## 文件定位与原生正文

- 包根为 `manifest.json`、IDE 对应的业务文件及目录、`.locode/` 系统文件，不额外添加固定 `workspace/` 目录。manifest 固定 `formatVersion: 2`，记录来源项目身份、范围、选择、typed 对象、定义状态、引用、受控文件及完整性；不读取旧清单文件名作为回退。
- 业务文件保持 IDE 的真实目录层次与文件显示名称；页面、接口、流程、文档可混放在同一业务目录。路径依据节点 parentId/name/fileType 计算，不能信任输入路径缓存。manifest 的 files 与对象 locations 使用相同项目根相对路径，`.locode` 和 `manifest.json` 是保留根名称，大小写变体同样禁止。
- 每份定义只有一个原生 `BODY` location；聚合 JSON 可以通过 pointer 定位原生条目。正文保留原生主键、属性、null、业务数组顺序与内嵌字符串，不增加 metadata/源码分解封套。
- 所有归档正文是 JSON 文本。原显示名为 Markdown 或 React 源文件时，文档属性及源码字符串仍在原生 JSON 中；必要时追加 `.json`，例如 `说明.md.json`、`sample.page.tsx.json`，不产生 `.modules/` 归档目录。
- 数据库对象没有文件树节点时，正文放 `.locode/` 的固定补充位置并报告；不丢弃对象，也不在在线 workspace 自动创建“未分类”目录。所选来源的正式定义另有稳定系统位置；流程调用的 optParams.flowVersion 原样保留；为空表示运行时使用最新版本，显式值表示指定版本，不为凑齐引用而混入其他流程版本，也不以目标缺少该版本阻断交换。
- FULL 包的 `.locode/workspace.json` 是 `ApplicationDocument` 封套，归档 docContent 是结构化 JSON 值，直接从 `docContent.fileTree` 定位目录。plan/requirement 的 docContent 保持 Markdown 原字符串，其它文档类型的数据库 JSON 字符串均展开后统一排版；数据库 `DOC_CONTENT` 仍是字符串，恢复/导入再序列化写回。`.locode/workspace-nodes.json` 是范围节点索引，不是另一种 workspace 正文。PARTIAL 只带必要节点、祖先和依赖，不带完整 workspace 容器。
- 来源应用描述、模块、角色、A/M 权限、scope、流程上下文、i18n、非秘密资源描述按同一清单登记。Git 开发快照保留表草稿与原始 ER 设计；内容交换只输出正式表元数据及由其投影的 ER，不夹带未发布草稿、物理探测回执或数据库连接。Git Token、数据库连接秘密及运行/业务数据不入包。

原生对象转归档文本的统一出口使用 `JSON.toJSONString(obj, JSONWriter.Feature.WriteMapNullValue, JSONWriter.Feature.PrettyFormat)`，UTF-8 多行缩进；manifest 同样输出可逐行比较的 JSON。非 plan/requirement 的 docContent 在采集时展开为 JSON 值，不保留该外层字符串的原缩进、空白和属性顺序；结构中 Markdown、源码、普通字符串及 CRLF 保持原文，不解析任意未声明字符串字段。Git 与 ZIP 对形成的 BODY byte[] 原样传递，不反复序列化。portableKey、contentDigest 和计划 fingerprint 继续使用紧凑 canonical JSON，不作为文件正文。

在线目录以 `F_APPLICATION_DOCUMENT` 中当前项目 `DOC_TYPE=workspace` 单例的 `DOC_CONTENT.fileTree.nodes` 为事实来源；规范路径由节点父子关系与名称计算。`manifest.json` 是同次采集生成的不可变索引，保存于 Git 提交根文件和版本 ZIP。冻结 ZIP 存在 `${app.repoDir}/project-version-artifacts/operations/<operationId>/<kind>.zip`，数据库版本/操作记录保存 commit、tag、摘要和工件键，没有独立可编辑的 manifest 表。RESTORE 已应用检查点会在操作 `CHECKPOINT_JSON.restoreAppliedArchive.tree` 保存包含 manifest 的完整树文本，供断点恢复和 Git 补提交使用。它不是在线目录的第二份事实来源。

IDE“复制路径”、AI 文件清单、`@` 引用及附件的 `uri`、`metadata.path`、持久化 `sourceUri` 使用同一项目根相对目录，例如 `每日打卡/打卡录入.api.json`，不增加固定 `/workspace/` 前缀或前导 `/`。前端通过 editor-core 的 `toWorkspaceRelativePath` 转换真实 VFS 节点路径，保留实际名为 `workspace` 的业务目录。在线 workspace 节点保存名称、父节点及类型，同步不发送浏览器的路径索引；后端按同一关系生成 Manifest/Git/归档路径。浏览器 VFS 根索引和 Agent 工具权限解析地址是内部寻址合同，不作为业务目录或附件引用存储。已存 AI 附件只迁移明确来自旧虚拟挂载根的路径，上传和外部 URI 保留。

项目包导入、导出统一由“版本与发布”工作台处理，使用数据库原生项目包；IDE 工具栏不提供前端 VFS 编辑文件 ZIP 打包入口。CURRENT 开发包采集后端已保存内容，导出前须保存编辑内容并完成工作区同步；浏览器本地待同步或冲突内容不属于后端快照。

在线编辑器的单文件操作统一到控制台“版本管理”。页面、接口、流程及设计文档使用原生 JSON；Markdown 需求/计划使用 `.md` 原文，工具栏继续保留 Markdown 下载。当前单文件导出包含最新未保存内容，导入/恢复保留目标身份、归属及发布信息，只替换可编辑工作正文。流程单文件剔除角色、变量、组织及阶段配置，这些信息通过整个模块的项目包迁移。运行实例快照在实例页面下载。单文件导出不替代数据库原生项目包；原生 Git 归档也不取消正常画布编辑与保存转换。表/元数据 HTTP JSON 响应、数据库内嵌正文与比较/摘要序列化，不属于文件导出排版范围。

## 读取、完整性与选择

`ProjectSnapshotManager` 在平台库一致性读中形成原生对象与选择闭包；`ProjectArchiveIO` 对 Git 文件集、磁盘包和 ZIP 共用边界校验、原生 BODY 解码及字节读写。IO 不操作数据库、不分配目标主键、不发布页面/API/流程、不执行 DDL。Git 按原字节保存和取回；导入另外核对真实领域与目标权限。

清单精确覆盖全部受控文件。读取拒绝未知清单版本/kind、缺文件、多余文件、bytes/SHA256 不符、越界/绝对路径、盘符、符号链接、重复 ZIP entry、文件与目录冲突、Windows 大小写折叠碰撞，并验证对象身份、定义位置与必要引用闭合。SHA256 证明完整性，不能替代来源信任或写入授权。

全项目 Git 保存、同项目恢复与应用发布要求 FULL。控制台当前文档“创建版本”只更新已保存对象正文和必要目录元数据，保留其他已提交正文原字节；首次也可提交，配置远程时自动推送。版本页签以“刷新历史”为主按钮，“创建版本”为普通操作按钮。新单文档提交使用 PARTIAL，不能作为全量恢复或正式发布来源；没有变化时复用原提交及其范围。CURRENT 开发交换可直接冻结已保存数据库内容，无需 Git；RELEASE 的部分导出只能裁剪已记录固定 commit 的原文，不从当前 DB 补正文。交换 PARTIAL 明确所选对象、自动依赖和结构祖先，重算自身清单与摘要；未选兄弟正文、来源回收信息或目标删除指令不进入范围。Git 版本发布采集页面/API 正式定义、每个流程未删除记录中的最大版本及真实 metadata；流程仅有0时保留原生版本0和草稿状态，不把它伪装成正式发布。停用状态保留，不以运行就绪性筛掉最大版本；打 tag 不执行领域发布。

FULL/PARTIAL表示保存范围，不保证业务已可执行。Git版本使用独立存储校验，完整保存appSetUp JSONObject（含扩展、旧类型、空对象和null）和正文；引用提取只记录静态清单元数据，不据业务字段值和引用完整性判断Git保存/恢复/正式版本标记是否合法，Git计划不展示接口开发诊断。路径、来源租户/应用/项目身份、正文原键、JSON/docContent形状、文件字节摘要与清单完整性始终严格校验，不能保存损坏包。同项目FULL DRAFT恢复完整替换appSetUp，按codec将JSON docContent还原为数据库字符串，不改业务引用值；源/保护/已应用检查点使用同一版本存储合同。权限、原键归属、HEAD/revision/generation/configRevision并发事实、共享表与运行引用保护继续有效，顶层Git凭据、IM运行身份和项目计数器不随包重放。发布标签取上述发布来源；RELEASE 只允许“最大版本为0”的流程例外，不允许页面/API草稿。CURRENT/RELEASE内容交换保留依赖声明与选择闭包；目标就绪性、迁移和授权在导入预检核对，不能把读取来源时的业务角色引用误报为操作者缺少开发权限。

## Git 开发线、发布线与内容交换

开发分支记录平台草稿变化；发布分支记录从平台数据库重新采集的发布来源。二者各自在本分支 HEAD 上新增提交，平台不提供开发分支直接合入发布分支的动作。草稿到正式内容由页面/API/流程各自的正常发布完成。

历史发布版本恢复使用同应用 `versionId` 定位已验证发布记录，冻结 tag 对象、commit 和包摘要。正式页面/API转为草稿，流程转为0；原生流程图存储节点/流转ID重新生成并一致改写拓扑，业务身份保留。表元数据转为受保护的研发设计，不改物理库或正式元数据。执行前展示 CREATE/UPDATE/REMOVE 与保护快照；应用后在当前开发 HEAD 上新增提交，不 reset，不合并发布分支历史。DB_APPLIED 后只续办冻结结果的 Git 提交/推送。

内容交换共享版本采集与已发布快照，但允许跨应用。CURRENT 无需配置 Git；RELEASE 从固定发布 commit 裁剪，不能掺入后来数据库内容。导入来源无论哪一种，页面/API都进入草稿，流程进入0。

本体仅是 ShenBi Agent 的结构化需求输入与辅助记账资料，不是应用运行约束。CURRENT/RELEASE 均保留冻结的本体文档正文，不根据对象/动作完整性、策略角色、实现引用、版本、评审结果或正式本体关联阻断导入导出，也不自动改写或清除正文记账字段。正式本体记录保留为归档辅助事实；模块导入不创建正式本体，不用其正文覆盖已冻结的原生文档。通用 JSON、原生身份与授权、包字节完整性校验继续有效。

## 持久导入会话与处理出口

上传、范围选择后创建 `import-sessions`，冻结内容和选择。来源应用关联的所有数据库均显示并分别指定目标，包括未被所选工件使用的库；允许多个来源使用同一目标。包内表范围仍按应用的 ER/API 显式引用确定，不扫描共享库的所有表。

会话依次完成 SOURCE_FROZEN、WAITING_PUBLICATION、METADATA_VERIFIED、COMPLETED。没有表的包仍核对全部数据库映射，设计阶段可无写入完成。等待用户发布 DDL 不持有项目写锁，冻结包不按普通预检的短期有效期删除。两个写阶段分别采用原幂等键、冻结计划、项目与资源锁和数据库原子回执；阶段之间允许正常开发和表发布，下一阶段重新预检真实状态。

问题必须带处理路径：映射冲突修改映射；已有同名共享表草稿直接以来源覆盖，保持草稿 ID 并核对预览后的并发变化；缺物理表正常发布；缺元数据同步后重新核验。多个来源落入同一目标库同名表时明确选择一个来源定义，不能按顺序相互覆盖。目标字典、规则、公式直接以来源覆盖，仍需真实修改权限。运行时无效/动态引用、显式流程版本保留原值并报告文件、对象、字段与影响，不阻断草稿导入；原生身份、授权和文件配对必须成立。数据库能力不足明确报告未核验范围，不伪造完整核验结果，也不因此阻断导入。

ER 文件及其工作区节点按来源文件映射作为一个动作导入，不另选目标 ER、不因多个来源库映射同库而合并文件。只有文件内的数据库分别重新映射；已回收的原映射文件通过正常恢复入口以同 ID 恢复并替换。

要跳过内容时，结束会话并重新选择明确范围，报告关联影响，不把部分完成称为全量成功。ABANDONED 只结束会话，不删除已生成的设计、物理表或元数据。未知写入须先在项目/操作锁内核对原事务回执，不能换幂等键绕过。管理员接管保留创建人及原事实，有接管人后仅接管人可续办。原包丢失可上传与冻结 manifest/contentDigest 完全一致的包恢复存储。RESTORE 已落库后若 Git 无法续办，可核对后明确停止同步并保留事实；不表示推送成功，也不回滚草稿。

交换导入只接收元数据语义的表结构；含 TableStruct 草稿或 ER 草稿/物理来源的 Git 开发归档必须改从“导出内容”生成交换包，不能借通用上传绕过设计、DDL、元数据核验阶段。

## 跨项目导入的独立职责

跨项目导入才分配 typed 主键与转换声明引用；同来源 Git 读取不改主键。映射使用目标真实租户/项目身份、sourceProjectIdentity、kind、portableKey，并核对完整 sourceKey/targetKey tuple。页/API/模块同一个标量值仍为不同身份；路径、名称、sourceId 和 workspace archiveSources 不作为查找回退。

同包导入 B/C 分别规划并产生独立目标键。相同来源重复导入同一目标复用可信映射；同内容复用，变化默认冲突，只有明确确认本次所选已导入对象更新才写入。导入始终追加合并，保留目标 ApplicationInfo、运行设置、workspace 容器、未选对象/配置/tombstone 与无关映射，不执行全项目覆盖或自动发布。

转换只修改矩阵声明的结构引用及原生主键，不全文替换 UUID、不递归猜测任意 ID 字段。局部代码、普通正文、脚本和表达式保留。合法动态引用在采集时 WARN 并保留原文；跨项目预检明示人工处理并阻断，不把动态文本当作静态目标证明。

目标绑定核对真实租户/项目/模块/资源归属、键容量、回收状态和 R/W 授权。流程调用参数中的版本不作来源或目标可运行性门禁；导入保持该值，只提醒开发人员目标缺少对应版本时运行会失败。表结构使用持久导入会话：逐个映射全部来源数据库，元数据投影为目标 TableStruct 和 tableDesign 文档；用户通过正常表设计流程预览并发布 DDL、同步元数据后，再验证物理表与正式元数据并绑定真实 tableId。仅存在同名 metadata 不足以通过。导入端不执行 DDL、不伪造正式 metadata。外部设计附件只做授权引用证明，不拷贝文件、运行附件、用户或实例身份。

预检不写映射。最终领域写入、workspace 增量、映射、revision/generation 与回执在同一平台库事务提交；执行前重核冻结目标证明。Git/文件系统不属于数据库回滚，不能宣称跨系统原子性。

## 仍活跃的编辑器契约与测试

前端 Gateway 的 `backendDraftToGatewayDocument` / `gatewayDocumentToBackendFlow` 和流程的 `backendFormatToFlowDocument` / `flowDocumentToBackendFormat` 用于正常画布编辑、保存及原生正文转换。以下仍有实际调用，保留并随当前编辑合同更新：

- `locode-platform-core/src/test/resources/workspace/gateway-codec.json` → `locode-www/packages/editor-plugins/gateway/src/gateway-archive-contract.test.ts`。
- `locode-platform-core/src/test/resources/workspace/workflow-codec.json` → `locode-www/packages/editor-plugins/workflow/src/flow-archive-contract.test.ts`。
- `locode-platform-core/src/main/resources/workspace/gateway-codec-contracts.json` → Gateway 契约测试及后端 `ProjectSnapshotReferences` 的声明 operator 类型识别。这是实际引用检测输入，不是 Git BODY 转换器。

Gateway 声明表由 `locode-www/scripts/generate-workspace-gateway-contracts.ts` 从当前 schema/编辑器合同生成，不另建同内容资源副本。节点/operator 变更同步真实后端注册、Gateway contracts、fixtures 和 AI 描述，执行 `pnpm dde:operators:check`。

在 `locode-www` 根可运行定向测试：`pnpm --filter @shenbi/editor-plugin-gateway test src/gateway-archive-contract.test.ts`、`pnpm --filter @shenbi/editor-plugin-workflow test src/flow-archive-contract.test.ts`。项目原生包由 `ProjectSnapshotManagerTest`、`ProjectSnapshotDatabaseLoaderTest`、`ProjectArchiveIOTest` 等验证；目标 typed 证明、映射和完整事务另有测试。编辑 fixture 或 schema 检查通过不代表真实 TestDB OA、跨项目导入或发布验收通过；执行结果见 [版本实施进度](testing.md)。
