# Workspace 离线工件交换格式

## 实现状态

本文件记录 P6 的基础组件契约。`WorkspaceArchive` 已实现工件包准备、磁盘读写和预检，`WorkspaceFilePaths` 实现由节点关系计算跨平台相对路径；在线 workspace 已复用文件扩展名规则。

**ApplicationVersionManagerImpl 的旧导出/导入入口尚未切换。** 页面、React 页面、普通文档、API 和工作流的领域转换组件已经实现；配置/附件完整预检、来源映射持久化和目标 workspace 提交仍属于后续开发。不能将组件测试通过解释为离线版本功能已完成。

## 文件与索引

- `workspace.json`：`version: 1`、`applicationId`、`nodes`。节点只保留身份、类型、名称、父节点、排序和创建/更新时间；不导出 revision、changes、操作回执、客户端信息、路径缓存、墓碑。
- `artifact-index.json`：`formatVersion: 1`、`sourceApplicationId`、`contentState`（draft/published）、`workspaceSha256`、`artifacts`、`excluded`。
- 每个 artifacts 项：`remoteId`、`fileType`、`name`、`docType`、`nodeId`、`path`、`registered`、`sha256`、`metadata`。metadata 存储领域转换时不能从编辑器规范正文还原的元数据，不承担目录组织。
- 登记文件路径完全由 workspace 的父节点和名称计算，忽略输入 path 缓存。支持 `.page.json`、`.mobile.json`、`.page.tsx`、`.api.json`、`.flow.json`、`.md`、`.db.json`、`.document.json`。
- 未登记工件导出到“未归类/”，索引 registered=false、nodeId=null，不添加 workspace 节点。同名工件按对象 ID 排序，以对象 ID 的固定摘要后缀消歧；输入枚举顺序不影响结果。
- 缺少正文的登记工件必须有明确的排除原因，否则拒绝准备包；排除后同步去掉目录文件引用。发布版由上层提供“尚未发布”等原因，不能把草稿假装成发布内容。
- 普通文档保留 docType 和空 Markdown。workspace/applicationMap/testStats 不作为普通文档打包。回收对象拒绝进入普通版本包。

## 校验与边界

写入前校验路径和目标占用，拒绝覆盖已有文件；已有根配置可以由上层单独生成。读取先验证格式版本、来源应用、workspace 校验和、完整文件索引、类型/路径/对象引用一致性、内容校验和与 JSON 可解析性，成功后返回内存内容，不进行业务写入。

路径规则覆盖父节点存在性、父节点类型、环、重复对象/节点、大小写路径冲突、系统根名称、Windows 保留名称、尾随点/空格、分隔符、绝对/越界路径和符号链接。文件读写使用 UTF-8，校验和为 SHA-256；校验和用于完整性检查，不是数字签名。

后续入口集成必须在本组件工件预检之外完成根配置、附件、领域 schema 与引用的校验，再开始业务事务。文件系统/Git/物理表发布不是数据库事务的一部分，需要按计划记录外部步骤。当前组件不宣称整个版本导入具有跨系统原子性。


## 已落地的领域来源匹配

页面、API、流程的现有导入服务已取消“模块 + 名称”兜底。目标应用已有同一对象 ID 时保留；否则按目标应用和 SOURCE_ID 查找，缺少来源时以源对象 ID 补齐。跨应用新建使用新 ID，再次导入不因名称或模块改变生成新对象。重复来源会报错，回收目标不会被自动恢复。流程只按草稿查来源，已有发布版但没有草稿时创建版本 0。普通文档的持久化来源映射仍待主入口集成。

## 已落地的正文转换

`WorkspaceArtifactCodec` 接收完整领域 JSON，生成 `WorkspaceArchive.Artifact`；读取时从索引和正文还原来源领域对象，目标应用、模块和对象 ID 由主导入流程显式映射。这些转换尚未接入版本服务入口。

- 页面/移动页面：正文合并 pageDefinition 和 dataStructure，携带 id/name/surface；写回时拆分 state、params、methods、lifecycle、tests，并保留原有自定义数据字段的归属和被覆盖的页面定义值。领域附加字段留在索引 metadata。
- React 页面：主体源码写入 `.page.tsx`；entry、modules、其他配置以及 dataStructure 保留在 metadata。模块路径须为可移植相对路径。**辅助源码当前仍在 metadata 中，还未拆成可在离线编辑器中直接引用的伴随文件**，完整模块项目离线验收待主流程集成。
- 文档：Markdown 原样保留，包括空正文；其他普通文档验证 JSON，保留 docType、原名称与附加属性，不按已知文档种类裁剪内容。
- 工作流：以 `flowJsonDesc` 为图源，输出 `workflow-flow` 的 nodes/edges/attrs；模块及流程属性从领域对象读取。保存时转换脚本/事件/PageBinding 参数、分组出入口及 ELSE 分支；保留原图、节点、参数包装和坐标中的附加元数据，不携带旧发布版本的 nodeList/transList 关系集合。空草稿保持空图，不人为添加开始/结束节点。
- 格式预检：拒绝正文/索引身份不一致、非法 React 模块路径、流程重复节点、悬空连线、无效分组出口、缺失参数包装字段和不合法分支条件。离线包读取阶段也拒绝 deleted=true/T 的普通工件。

工作流两端共用 `locode-platform-core/src/test/resources/workspace/workflow-codec.json` 契约样例。它由现有前端转换函数生成，Java 测试验证离线转换结果，前端测试验证样例仍符合当前编辑器；修改一端格式时需同时更新另一端。此样例验证格式转换，不替代领域落库、跨应用引用重写或完整离线往返测试。


### API 转换与共享端口契约

`WorkspaceGatewayCodec` 支持从 schemaProps.gatewayEditorDocument 读取编辑器图，也支持由 dataOptDescJson 运行图还原编辑器图；接口所属模块、请求方式/路由、参数、日志级别和作业配置参与双向转换。保存同时生成运行图和编辑器图，保留 schemaProps/extProps 及未参与转换的领域、图、节点和连线元数据。原运行边的 edgeType（包括 P）保留在附加元数据中，不因编辑器缺少该字段而强制改为 T。

节点类型及默认端口来自前端生成的 `src/main/resources/workspace/gateway-codec-contracts.json`。在 `locode-www/packages/locode-mcp` 目录执行 `node --import tsx ../../scripts/generate-workspace-gateway-contracts.ts` 可以重新生成；前端契约测试比对所有当前节点，变更后不能只更新生成文件而遗漏后端转换测试。

共享 gateway-codec.json 样例覆盖已存编辑器图和运行图两种来源，以及分支、循环、脚本、数据处理、作业参数和 HTML 解析节点。比对发现并修复前端 htmlParse 被错误转换为 html-parse 的问题。导入拒绝重复身份、悬空连线、未匹配的分支出口及已禁用的 ELSE 出口。
