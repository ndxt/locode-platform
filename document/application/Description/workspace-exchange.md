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
- 数据库对象没有文件树节点时，正文放 `.locode/` 的固定补充位置并报告；不丢弃对象，也不在在线 workspace 自动创建“未分类”目录。正式定义与必要的精确历史流程定义另有稳定系统位置。
- FULL 包的 `.locode/workspace.json` 是 `ApplicationDocument` 封套，归档 docContent 是结构化 JSON 值，直接从 `docContent.fileTree` 定位目录。plan/requirement 的 docContent 保持 Markdown 原字符串，其它文档类型的数据库 JSON 字符串均展开后统一排版；数据库 `DOC_CONTENT` 仍是字符串，恢复/导入再序列化写回。`.locode/workspace-nodes.json` 是范围节点索引，不是另一种 workspace 正文。PARTIAL 只带必要节点、祖先和依赖，不带完整 workspace 容器。
- 来源应用描述、模块、角色、A/M 权限、scope、流程上下文、i18n、非秘密资源描述、表草稿与正式 metadata 按同一清单登记。Git Token、数据库连接秘密及运行/业务数据不入包。testStats 是派生统计，明确排除；测试设计正文保留。

原生对象转归档文本的统一出口使用 `JSON.toJSONString(obj, JSONWriter.Feature.WriteMapNullValue, JSONWriter.Feature.PrettyFormat)`，UTF-8 多行缩进；manifest 同样输出可逐行比较的 JSON。非 plan/requirement 的 docContent 在采集时展开为 JSON 值，不保留该外层字符串的原缩进、空白和属性顺序；结构中 Markdown、源码、普通字符串及 CRLF 保持原文，不解析任意未声明字符串字段。Git 与 ZIP 对形成的 BODY byte[] 原样传递，不反复序列化。portableKey、contentDigest 和计划 fingerprint 继续使用紧凑 canonical JSON，不作为文件正文。

在线目录以 `F_APPLICATION_DOCUMENT` 中当前项目 `DOC_TYPE=workspace` 单例的 `DOC_CONTENT.fileTree.nodes` 为事实来源；规范路径由节点父子关系与名称计算。`manifest.json` 是同次采集生成的不可变索引，保存于 Git 提交根文件和版本 ZIP。冻结 ZIP 存在 `${app.repoDir}/project-version-artifacts/operations/<operationId>/<kind>.zip`，数据库版本/操作记录保存 commit、tag、摘要和工件键，没有独立可编辑的 manifest 表。RESTORE 已应用检查点会在操作 `CHECKPOINT_JSON.restoreAppliedArchive.tree` 保存包含 manifest 的完整树文本，供断点恢复和 Git 补提交使用。它不是在线目录的第二份事实来源。

IDE“复制路径”、AI 文件清单、`@` 引用及附件的 `uri`、`metadata.path`、持久化 `sourceUri` 使用同一项目根相对目录，例如 `每日打卡/打卡录入.api.json`，不增加固定 `/workspace/` 前缀或前导 `/`。前端通过 editor-core 的 `toWorkspaceRelativePath` 转换真实 VFS 节点路径，保留实际名为 `workspace` 的业务目录。在线 workspace 节点保存名称、父节点及类型，同步不发送浏览器的路径索引；后端按同一关系生成 Manifest/Git/归档路径。浏览器 VFS 根索引和 Agent 工具权限解析地址是内部寻址合同，不作为业务目录或附件引用存储。已存 AI 附件只迁移明确来自旧虚拟挂载根的路径，上传和外部 URI 保留。

项目包导入、导出统一由“版本与发布”工作台处理，使用数据库原生项目包；IDE 工具栏不提供前端 VFS 编辑文件 ZIP 打包入口。CURRENT 开发包采集后端已保存内容，导出前须保存编辑内容并完成工作区同步；浏览器本地待同步或冲突内容不属于后端快照。

在线编辑器的单文件操作统一到控制台“版本管理”。页面、接口、流程及设计文档使用原生 JSON；Markdown 需求/计划使用 `.md` 原文，工具栏继续保留 Markdown 下载。当前单文件导出包含最新未保存内容，导入/恢复保留目标身份、归属及发布信息，只替换可编辑工作正文。流程单文件剔除角色、变量、组织及阶段配置，这些信息通过整个模块的项目包迁移。运行实例快照在实例页面下载。单文件导出不替代数据库原生项目包；原生 Git 归档也不取消正常画布编辑与保存转换。表/元数据 HTTP JSON 响应、数据库内嵌正文与比较/摘要序列化，不属于文件导出排版范围。

## 读取、完整性与选择

`ProjectSnapshotManager` 在平台库一致性读中形成原生对象与选择闭包；`ProjectArchiveIO` 对 Git 文件集、磁盘包和 ZIP 共用边界校验、原生 BODY 解码及字节读写。IO 不操作数据库、不分配目标主键、不发布页面/API/流程、不执行 DDL。Git 按原字节保存和取回；导入另外核对真实领域与目标权限。

清单精确覆盖全部受控文件。读取拒绝未知清单版本/kind、缺文件、多余文件、bytes/SHA256 不符、越界/绝对路径、盘符、符号链接、重复 ZIP entry、文件与目录冲突、Windows 大小写折叠碰撞，并验证对象身份、定义位置与必要引用闭合。SHA256 证明完整性，不能替代来源信任或写入授权。

全项目 Git 保存、同项目恢复与应用发布要求 FULL。控制台当前文档“创建版本”只更新已保存对象正文和必要目录元数据，保留其他已提交正文原字节；首次也可提交，配置远程时自动推送。版本页签以“刷新历史”为主按钮，“创建版本”为普通操作按钮。新单文档提交使用 PARTIAL，不能作为全量恢复或正式发布来源；没有变化时复用原提交及其范围。CURRENT 开发交换可直接冻结已保存数据库内容，无需 Git；RELEASE 的部分导出只能裁剪已记录固定 commit 的原文，不从当前 DB 补正文。交换 PARTIAL 明确所选对象、自动依赖和结构祖先，重算自身清单与摘要；未选兄弟正文、来源回收信息或目标删除指令不进入范围。发布仅采集已发布页面/API、可运行正式流程及真实 metadata，不在打 tag 时发布草稿。

FULL/PARTIAL表示保存范围，不保证业务已可执行。Git版本使用独立存储校验，完整保存appSetUp JSONObject（含扩展、旧类型、空对象和null）和正文；引用提取只记录静态清单元数据，不据业务字段值和引用完整性判断Git保存/恢复/正式版本标记是否合法，Git计划不展示接口开发诊断。路径、来源租户/应用/项目身份、正文原键、JSON/docContent形状、文件字节摘要与清单完整性始终严格校验，不能保存损坏包。同项目FULL DRAFT恢复完整替换appSetUp，按codec将JSON docContent还原为数据库字符串，不改业务引用值；源/保护/已应用检查点使用同一版本存储合同。权限、原键归属、HEAD/revision/generation/configRevision并发事实、共享表与运行引用保护继续有效，顶层Git凭据、IM运行身份和项目计数器不随包重放。发布标签取已发布正式定义，RELEASE不允许DRAFT正文；CURRENT/RELEASE内容交换与导入继续保留依赖闭包、迁移和目标授权预检。

## 跨项目导入的独立职责

跨项目导入才分配 typed 主键与转换声明引用；同来源 Git 读取不改主键。映射使用目标真实租户/项目身份、sourceProjectIdentity、kind、portableKey，并核对完整 sourceKey/targetKey tuple。页/API/模块同一个标量值仍为不同身份；路径、名称、sourceId 和 workspace archiveSources 不作为查找回退。

同包导入 B/C 分别规划并产生独立目标键。相同来源重复导入同一目标复用可信映射；同内容复用，变化默认冲突，只有明确确认本次所选已导入对象更新才写入。导入始终追加合并，保留目标 ApplicationInfo、运行设置、workspace 容器、未选对象/配置/tombstone 与无关映射，不执行全项目覆盖或自动发布。

转换只修改矩阵声明的结构引用及原生主键，不全文替换 UUID、不递归猜测任意 ID 字段。局部代码、普通正文、脚本和表达式保留。合法动态引用在采集时 WARN 并保留原文；跨项目预检明示人工处理并阻断，不把动态文本当作静态目标证明。

目标绑定核对真实租户/项目/模块/资源归属、键容量、回收状态和 R/W 授权。流程精确版本核对实际可运行定义，API 发布时间核对实际领域 Date 毫秒值。表/列 ER 摘要来自相关实际模块的授权 ER 文档，分别核对原生 metadata 和准确 columnName；缺可信 baseline 时报错，不创建正式 metadata 或执行 DDL。外部设计附件只做授权引用证明，不拷贝文件、运行附件、用户或实例身份。

预检不写映射。最终领域写入、workspace 增量、映射、revision/generation 与回执在同一平台库事务提交；执行前重核冻结目标证明。Git/文件系统不属于数据库回滚，不能宣称跨系统原子性。

## 仍活跃的编辑器契约与测试

前端 Gateway 的 `backendDraftToGatewayDocument` / `gatewayDocumentToBackendFlow` 和流程的 `backendFormatToFlowDocument` / `flowDocumentToBackendFormat` 用于正常画布编辑、保存及原生正文转换。以下仍有实际调用，保留并随当前编辑合同更新：

- `locode-platform-core/src/test/resources/workspace/gateway-codec.json` → `locode-www/packages/editor-plugins/gateway/src/gateway-archive-contract.test.ts`。
- `locode-platform-core/src/test/resources/workspace/workflow-codec.json` → `locode-www/packages/editor-plugins/workflow/src/flow-archive-contract.test.ts`。
- `locode-platform-core/src/main/resources/workspace/gateway-codec-contracts.json` → Gateway 契约测试及后端 `ProjectSnapshotReferences` 的声明 operator 类型识别。这是实际引用检测输入，不是 Git BODY 转换器。

Gateway 声明表由 `locode-www/scripts/generate-workspace-gateway-contracts.ts` 从当前 schema/编辑器合同生成，不另建同内容资源副本。节点/operator 变更同步真实后端注册、Gateway contracts、fixtures 和 AI 描述，执行 `pnpm dde:operators:check`。

在 `locode-www` 根可运行定向测试：`pnpm --filter @shenbi/editor-plugin-gateway test src/gateway-archive-contract.test.ts`、`pnpm --filter @shenbi/editor-plugin-workflow test src/flow-archive-contract.test.ts`。项目原生包由 `ProjectSnapshotManagerTest`、`ProjectSnapshotDatabaseLoaderTest`、`ProjectArchiveIOTest` 等验证；目标 typed 证明、映射和完整事务另有测试。编辑 fixture 或 schema 检查通过不代表真实 TestDB OA、跨项目导入或发布验收通过；执行结果见 [版本实施进度](testing.md)。
