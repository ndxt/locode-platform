# 应用与项目版本架构

`ApplicationInfo`、`ModuleInfo`、`ApplicationResources` 分别建立应用、业务模块和资源关联。目录组织文件；模块组织业务权限、日志与流程上下文，两者不相互替代。

## 工件身份与同步

文件节点 ID 与对象 remoteId 分开，docId/pageId/apiId/flowCode 使用各自原生身份。`WorkspaceSyncManagerImpl` 在同一平台事务中维护工件正文、目录、墓碑、修订和回执；领域服务通过统一入口登记，不在普通读取时扫描业务表补树。完整合同见[workspace 与权限](contracts.md)。

## 版本与内容交换

`ProjectSnapshot`、`ProjectGit`、`ProjectVersionArtifact`、`ProjectImportSession`、`ProjectImportPlan/Mapping/Apply`、`ProjectRestore` 和 `ProjectRelease` 分工执行原生采集、来源冻结、目标预检、显式执行与回执核验。`ProjectWriteGate` 统一控制项目修订、恢复代数和 CAS。真实 Git、文件系统及 DDL 不属于平台数据库的跨系统原子事务。

稳定 `projectIdentity` 区分同代码项目的不同实体；projectRevision、generation、gitConfigRevision、workspaceRevision 各自表达不同并发事实，计数通过 HTTP 十进制字符串传输。已接受操作保留原冻结来源和计数，不能换成后来读取的 generation 继续重放；未知结果先核对原 operation。

Git 开发分支记录平台开发态快照，发布分支从数据库发布内容采集，二者不直接合并。全量 Git 保存、发布和恢复使用 FULL；当前文档提交为 PARTIAL。内容交换支持 ALL/FULL 与 SELECTED/PARTIAL，CURRENT 直接读取已保存开发内容，RELEASE 使用固定发布快照。跨应用模块导入先落页面/接口草稿、流程 0，提交后逐项自动发布本次新建/更新对象，失败独立报告并继续。表元数据通过设计、正常 DDL 和实际元数据核验建立目标绑定，表结构仍由用户手动发布。详见[概念与操作边界](workspace-exchange.md)、[归档格式](archive-format.md)和[操作合同](operation-contract.md)。

## 运行与协作

运行设置、登录/框架页面及业务入口见[访问与运行](access-and-runtime.md)。Issue 使用既有开发任务、任务日志和流水号，应用内编号、标签、本人反馈及评论有独立权限接口，详见[问题与反馈](issues.md)。候选建设和待验收范围只登记在[backlog](../backlog.md)，不能由现有 CRUD 推断另一个功能已经实现。
