# Workspace 离线工件交换格式

## 实现状态

本文件记录 P6 的基础组件契约。`WorkspaceArchive` 已实现工件包准备、磁盘读写和预检，`WorkspaceFilePaths` 实现由节点关系计算跨平台相对路径；在线 workspace 已复用文件扩展名规则。

**ApplicationVersionManagerImpl 的旧导出/导入入口尚未切换。** 领域对象到编辑器格式的转换、配置/附件完整预检、来源映射持久化和目标 workspace 提交仍属于后续开发。不能将组件测试通过解释为离线版本功能已完成。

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
