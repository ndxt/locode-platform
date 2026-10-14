# 应用与项目版本架构

当前实现核对：2026-10-14。ApplicationInfo/ModuleInfo/ApplicationResources建立租户、应用、业务与资源关联；WorkspaceSyncManagerImpl在同一事务维护工件和文件节点。目录是对象组织，模块是业务/权限组织。

## 工件身份与同步

节点id和对象remoteId分开，docId/pageId/apiId/flowCode均使用原生身份。workspace文件树、墓碑、revision和archiveSources经统一入口更新；直接REST领域入口也登记workspace。普通读取不扫描业务表补树，回收对象须恢复后才发布。

## 原生项目版本链路

ProjectSnapshot/ProjectGit/ProjectVersionArtifact/ProjectImportPlan/Mapping/Apply/Restore/Release各Manager分工：固定收集完整原生内容 → 预检冻结包/引用/绑定 → 显式确认执行 → 回执核验。共享ProjectWriteGate控制revision/generation/CAS，真实Git/文件/DDL不能宣称同数据库事务跨系统原子。

项目稳定身份、项目revision、恢复/导入generation、Git配置revision与workspaceRevision分别维护，HTTP以十进制字符串传输。已经创建的操作/冻结产物不随当前配置或旧任务贴新generation解释。未知回执先读原operation，不自动重放成功或不明写入。

开发Git/ZIP、快照、发布与恢复是不同意图。Git导出开发FULL；交换/部分包为PARTIAL；开发导入保存草稿，不自动物理DDL；发布按选定依赖/配置执行。真实合同见 [archive-format](archive-format.md)。

## 项目协作

Issue Lite复用DevelopTaskInfo/DevelopTaskLog和流水号，应用内编号、标签与评论有专用接口；每日自动AI工作总结是历史候选，不由既有任务CRUD推断已实现。
