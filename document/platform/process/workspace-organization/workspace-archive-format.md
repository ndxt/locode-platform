# Workspace 离线工件交换格式

## 实现状态

本文件记录 P6 的当前实现契约。`WorkspaceArchive` 已实现工件包准备、磁盘读写和预检，`WorkspaceFilePaths` 实现由节点关系计算跨平台相对路径；在线 workspace 已复用文件扩展名规则。

**ApplicationVersionManagerImpl 已切换到 workspace 包。** 草稿/发布导出、ZIP 上传、Git 拉取和版本导入共用新包校验；页面、React 页面、普通文档、API 和工作流由领域转换组件处理。来源映射和目标 workspace 随工件提交落库。已通过本地 Git、磁盘包及真实 MySQL 下的跨应用草稿往返验证。

## 文件与索引

- `workspace.json`：`version: 1`、`applicationId`、`nodes`。节点只保留身份、类型、名称、父节点、排序和创建/更新时间；不导出 revision、changes、操作回执、客户端信息、路径缓存、墓碑。
- `artifact-index.json`：`formatVersion: 1`、`sourceApplicationId`、`contentState`（draft/published）、`workspaceSha256`、`artifacts`、`excluded`。
- 每个 artifacts 项：`remoteId`、`fileType`、`name`、`docType`、`nodeId`、`path`、`sha256`、`metadata`。metadata 存储领域转换时不能从编辑器规范正文还原的元数据，不承担目录组织。
- 登记文件路径完全由 workspace 的父节点和名称计算，忽略输入 path 缓存。支持 `.page.json`、`.mobile.json`、`.page.tsx`、`.api.json`、`.flow.json`、`.md`、`.db.json`、`.document.json`。
- 所有工件必须有对应的 workspace 节点，nodeId 必填；不提供“未归类”目录或未登记分支。缺少节点属于数据不一致，导出报错并先通过 SQL 修复。
- 缺少正文的登记工件必须有明确的排除原因，否则拒绝准备包；排除后同步去掉目录文件引用。发布版由上层提供“尚未发布”等原因，不能把草稿假装成发布内容。
- 普通文档保留 docType 和空 Markdown。workspace/applicationMap/testStats 不作为普通文档打包。回收对象拒绝进入普通版本包。

## 校验与边界

写入前校验路径和目标占用，拒绝覆盖已有文件；已有根配置可以由上层单独生成。读取先验证格式版本、来源应用、workspace 校验和、完整文件索引、类型/路径/对象引用一致性、内容校验和与 JSON 可解析性，成功后返回内存内容，不进行业务写入。

路径规则覆盖父节点存在性、父节点类型、环、重复对象/节点、大小写路径冲突、系统根名称、Windows 保留名称、尾随点/空格、分隔符、绝对/越界路径和符号链接。文件读写使用 UTF-8，校验和为 SHA-256；校验和用于完整性检查，不是数字签名。

主入口在业务写入前检查根配置类型、来源应用、模块上下文、工件领域转换和附件摘要；资源映射必须指向目标应用可用服务。文件系统/Git/物理表发布不是数据库事务的一部分，需要按计划记录外部步骤。当前组件不宣称整个版本导入具有跨系统原子性。


## 已落地的领域来源匹配

页面、API、流程的现有导入服务已取消“模块 + 名称”兜底。目标应用已有同一对象 ID 时保留；否则按目标应用和 SOURCE_ID 查找，缺少来源时以源对象 ID 补齐。跨应用新建使用新 ID，再次导入不因名称或模块改变生成新对象。重复来源会报错，回收目标不会被自动恢复。流程只按草稿查来源，已有发布版但没有草稿时创建版本 0。普通文档、目录、附件和表的来源映射保存在目标 workspace 的 archiveSources 中；导出索引携带 sourceId，在线来源注册表不进入 portable workspace。

## 已落地的正文转换

`WorkspaceArtifactCodec` 接收完整领域 JSON，生成 `WorkspaceArchive.Artifact`；读取时从索引和正文还原来源领域对象，目标应用、模块和对象 ID 由主导入流程显式映射。版本服务主入口共用这些转换。

- 页面/移动页面：正文合并 pageDefinition 和 dataStructure，携带 id/name/surface；写回时拆分 state、params、methods、lifecycle、tests，并保留原有自定义数据字段的归属和被覆盖的页面定义值。领域附加字段留在索引 metadata。
- React 页面：主体源码写入 `.page.tsx`，辅助模块写入同名 `.modules/` 目录；索引 sourceFiles 记录模块键、路径和摘要，metadata 不重复保存源码。读取恢复 config.modules，保持原源码不变；标准独立 TS 工程的 import 路径不在此工具中改写。
- 文档：Markdown 原样保留，包括空正文；其他普通文档验证 JSON，保留 docType、原名称与附加属性，不按已知文档种类裁剪内容。
- 工作流：以 `flowJsonDesc` 为图源，输出 `workflow-flow` 的 nodes/edges/attrs；模块及流程属性从领域对象读取。保存时转换脚本/事件/PageBinding 参数、分组出入口及 ELSE 分支；保留原图、节点、参数包装和坐标中的附加元数据，不携带旧发布版本的 nodeList/transList 关系集合。空草稿保持空图，不人为添加开始/结束节点。
- 格式预检：拒绝正文/索引身份不一致、非法 React 模块路径、流程重复节点、悬空连线、无效分组出口、缺失参数包装字段和不合法分支条件。离线包读取阶段也拒绝 deleted=true/T 的普通工件。

工作流两端共用 `locode-platform-core/src/test/resources/workspace/workflow-codec.json` 契约样例。它由现有前端转换函数生成，Java 测试验证离线转换结果，前端测试验证样例仍符合当前编辑器；修改一端格式时需同时更新另一端。此样例验证格式转换，不替代领域落库、跨应用引用重写或完整离线往返测试。


### API 转换与共享端口契约

`WorkspaceGatewayCodec` 支持从 schemaProps.gatewayEditorDocument 读取编辑器图，也支持由 dataOptDescJson 运行图还原编辑器图；接口所属模块、请求方式/路由、参数、日志级别和作业配置参与双向转换。保存同时生成运行图和编辑器图，保留 schemaProps/extProps 及未参与转换的领域、图、节点和连线元数据。原运行边的 edgeType（包括 P）保留在附加元数据中，不因编辑器缺少该字段而强制改为 T。

节点类型及默认端口来自前端生成的 `src/main/resources/workspace/gateway-codec-contracts.json`。在 `locode-www/packages/locode-mcp` 目录执行 `node --import tsx ../../scripts/generate-workspace-gateway-contracts.ts` 可以重新生成；前端契约测试比对所有当前节点，变更后不能只更新生成文件而遗漏后端转换测试。

共享 gateway-codec.json 样例覆盖已存编辑器图和运行图两种来源，以及分支、循环、脚本、数据处理、作业参数和 HTML 解析节点。比对发现并修复前端 htmlParse 被错误转换为 html-parse 的问题。导入拒绝重复身份、悬空连线、未匹配的分支出口及已禁用的 ELSE 出口。

## 主入口与引用处理（2026-09-12）

- 根目录继续保存 application.json、modules.json、services.json、checkRules.json、roleFormulas.json，以及可选 applicationMap.json/testStats.json；模块的变量、角色、机构、阶段放在 flowContexts.json，键为模块 ID。
- Git 完整版本提交以包根目录计算相对路径，并移除上一版已不存在的受控文件。包生成/校验、Git 提交和 ZIP 备份成功后才保存版本记录，失败不记录成功版本。
- 导入先读取全包、分配目标身份，再处理资源/模块/字典/表/规则/附件映射，最后一次提交目录、来源注册表和工件草稿。HTTP 同步仍保持原请求限制，内部离线提交复用同一套事务、修订号、回执和变更记录。
- 合并导入只更新包中身份对应的对象，保留目标应用其他文件；不会按名称合并，也不会自动恢复回收站中的来源对象。同应用保留对象 ID 与节点 ID；跨应用通过 sourceId 复用已导入对象，目录身份另按来源应用和目录节点记录。
- 引用重写只处理明确的对象引用字段，以及 applicationMap 的带类型绑定和 sourceKey；正文、脚本、表达式、组件/图节点 id 不做全局替换。页面根 id 和 API 编辑器文档根 id 显式更新。
- 开发导入只写草稿，不自动操作物理表；运行环境导入仅发布本包的页面、API、流程。表结构跨服务导入先分配来源映射，再写入表草稿。
- 附件先校验摘要。重复导入相同内容复用已映射附件；内容变化保存新文件，不删除旧引用可能仍使用的物理文件。
- 数据库事务覆盖业务表与 workspace；Git 提交和文件存储不参与数据库回滚，失败可能留下未引用的提交或新附件，不能宣称跨系统原子性。

## 单对象版本与表关系

- 单对象历史、读取、比较和回滚按索引中的对象类型及 remoteId 查找，不依赖模块目录。历史包含移动和改名，数量限制在过滤无关提交后应用。
- 单对象回滚生成新 Git 提交，保留当前路径及其他对象，不直接修改在线数据库；在线恢复通过版本导入完成。React 辅助文件与主体同步更新。
- 导入和下载从指定提交导出独立快照，不切换仓库 HEAD 或工作区。单对象提交要求已有完整版本且工作区干净。
- 表包保留字段、ORM 设置及关系；先分配全部表和关系的来源身份，再重写父子表、资源、校验规则引用。草稿导入不执行物理 DDL。发布时即使没有 DDL 差异，也保存 ORM 设置。
- 文档列表默认不读取正文；离线导出显式调用带正文的 DAO/Manager 方法。文档、页面 MODULE_ID 可空，保留原赋值逻辑；跨应用仍映射已有模块引用。

真实 MySQL 验证使用专用 test 库的会话临时表，覆盖版本主入口导出、跨应用重复导入、再次导出、正文、表关系、来源映射和事务回滚。附件及版本备份使用实际文件服务与临时磁盘目录，检查重复导入后的身份及字节内容。物理 DDL 发布单独验证，只在专用 test 库创建随机测试表并在结束时清除。

测试代码所覆盖的范围不等于已完成的验收；最近一次执行结果及网络中断位置见 [实施进度](./workspace-file-organization-progress.md)。开发库字段调整与存量迁移的执行记录保存在 [SQL 目录](../../sql)，平台开发契约见 [文件与权限组织方式](../../Description/file-and-permission-organization.md)。
