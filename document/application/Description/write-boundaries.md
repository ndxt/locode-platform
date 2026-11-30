# 项目设计内容的写入边界

领域：application。本文说明项目版本、模块导入、工作区和原生领域写入共同遵守的身份、并发与资源边界。
与 [业务合同](contracts.md)、[操作合同](operation-contract.md)、[同步恢复](sync-recovery.md) 配套使用；实际回归方法见 [验证指南](testing.md)。

最初的入口盘点、旧实现替换决定和阶段接线记录已归入 [写入边界评审过程](../process/version-write-boundaries-review.md)。其中的旧路由、行号、计划状态与验证结果仅描述当时情况，不作为当前调用合同。

## 1. 写入身份与条件

项目写入必须从数据库中的实际对象定位所属应用、模块、租户及资源，不能只信任 URL、请求正文中的 applicationId 或前端当前项目。对更新、删除、发布、回收、批量写入和内部导入都适用；批量请求逐项验证真实归属。

| 条件 | 含义与使用边界 |
| --- | --- |
| projectIdentity | 项目实例身份；与应用代码共同核对，不能用同名目录或仓库地址替代 |
| generation | 整体开发态替换的代数；必须沿用初次读取、编辑会话或任务创建时的原值 |
| projectRevision | 项目设计内容修订；计划预检与应用之间用于识别内容变化 |
| workspace baseRevision/contentRevision | 工作区同步和文件正文条件；不能替代项目 generation/revision |
| 资源 fingerprint、草稿 digest | 对应资源或单对象内容基线；与项目条件共同生效 |
| operationId、幂等键及原输入 | 一次持久操作的身份和冻结内容；未知结果或重试时保持原值 |

跨 HTTP 的 generation/revision 使用规范十进制字符串。单项目设计写携带 `X-Project-Generation`；共享对象写使用 `X-Project-Generations` 的完整映射 `{applicationId: canonicalDecimalString}`。缺失、非法、越界或过期条件应明确拒绝，不能由服务端读取新值后替客户端补齐。

## 2. 后端事务门禁

[ProjectWriteGateManager](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/ProjectWriteGateManager.java) 与 [实现](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectWriteGateManagerImpl.java) 是项目内容写入的共同门禁。调用必须位于真实平台数据库写事务内，按真实应用加锁、验证权限和原 generation，再执行领域变更。

- `CONTENT` 用于普通设计内容写入。实际内容改变后调用 `markChanged`，每个受影响项目在本事务中推进一次 projectRevision。
- `VERSION` 用于受控开发态替换。实际改变时同时推进 projectRevision 与 generation，使旧编辑会话不能写回替换前的内容。
- 内部批量写入加入同一事务、同一用户及已验证项目的 scope。`requireScope` 与 `scopeGeneration` 只继承已验证条件，不从数据库当前状态构造外部请求依据。
- 无变化、纯读取和幂等回执重读不能伪造一次内容变更；异常与计数更新随平台事务一起回滚。
- 实时项目采集允许在同一事务内将页面、接口、流程、字典的空 SOURCE_ID 初始化为自身原生 ID。仅补来源追溯字段，保留已有值，不修改正文、发布态或修订计数；固定 Git/冻结包读取仍无数据库写入。采集与领域写入采用一致的项目及字典锁顺序。
- 项目开发者/管理员按实际项目权限校验；资源配置路径保留实际租户的资源管理员权限，并继续检查具体资源权限。

[ProjectWriteTargetResolver](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/ProjectWriteTargetResolver.java) 负责从原生对象定位写入目标。HTTP Controller 的初次定位不是最后授权，进入事务后仍须检查原键、归属和请求基线。

## 3. 原生领域与所有权

| 写入范围 | 必须保留的领域边界 |
| --- | --- |
| Workspace、文档、目录 | 提交、回收、清空和归档写入共同遵守项目条件；目录组织不等同业务模块权限。内部导入文档路径只能在已验证 VERSION scope 中使用。 |
| 页面与接口 | 按实际 pageId/optId 及模块归属校验；草稿保存、发布和生命周期各保留原生业务规则。单资源发布不是 Git 正式版本发布。 |
| 流程与流程上下文 | 按实际 flowCode/module 定位；流程定义、角色、变量、阶段与组织表达式属于设计内容。实例、任务和运行组织数据不进入版本替换。 |
| 应用设置 | 普通 appSetUp 运行字段与专用 Git 配置分开。普通设置表单不能回写 Git 凭据或覆盖整份秘密配置。 |
| 模块、scope、i18n、权限 | 原生 ID 与实际应用/模块归属必须一致；工作区节点 ID 不能代替领域身份。用户角色分配仍属于运行配置。 |
| 本体资料 | 版本0辅助草稿允许业务未完成，不要求评审或发布检查；正版本导入须有正文对象及 ontologyId/scope，已声明外部ID须完成真实目标映射，缺失或无法解析为ERROR。导入版本0写文档草稿；每本体最高正版本N覆盖目标根草稿、软删旧分组并同步节点，替换目标≥N的正式记录及当前依赖，低版本保留，全部同事务回滚；受影响草稿纳入预检、覆盖确认和CAS。Git恢复始终只写草稿，两者均不调用本体发布；真实身份、授权和并发条件仍有效。 |
| 表设计、正式元数据与资源关联 | 服务、表、列和关系按真实资源定位。共享 TableStruct 不按单项目私有对象处理；数据库映射不等于允许创建物理库或自动执行 DDL。 |
| 字典、规则、公式等共享定义 | 保留真实租户/资源授权与共享影响范围。模块导入按已批准的来源覆盖规则处理，不能因“共享”自动降为只读绑定。 |
| 项目静态文件 | 模块导入将归档中的 `.locode/static/` 文件合并到目标应用的 `static`。按应用实际租户和文件库定位目录，在内容阶段复用目录写权限与同名文件上传规则。 |

运行实例、业务数据行、附件内容、成员、组织、用户和聊天记录不因项目 Git 恢复或模块导入而被覆盖。具体包内容及投影规则见 [归档格式](archive-format.md) 和 [工作区与模块交换](workspace-exchange.md)。

## 4. 共享资源的范围与锁顺序

共享对象先确定实际影响项目集合，并冻结各项目 generation。资源基线通过 `/res/service/{serviceId}/write-state` 读取；权限基线通过 `/sys/power/role/{roleCode}/writeState` 或 `/sys/power/application/{applicationId}/writeState` 读取。不能将共享写入降为当前页面中一个 applicationId 的校验。

[ProjectResourceWriteManager](../../../locode-platform-core/src/main/java/net/locode/platform/resource/service/ProjectResourceWriteManager.java) 按项目排序进入门禁，再按服务排序锁定真实服务，随后读取并锁定关联、表和关系。资源关联建立/移除使用同一服务锁顺序。事务中重新核对实际影响项目集合；新增或解除关联导致集合变化时，旧请求必须明确退出并重新读取基线。

只有内容摘要实际改变的服务所关联项目推进计数。共享角色按真实租户和角色使用范围处理，参见 [ProjectRoleWriteTargetResolver](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectRoleWriteTargetResolver.java)。新增入口应复用共同锁序，不能在持有资源锁后再以相反顺序取得尚未持有的项目锁。

SQL 解析与发布预览保持只读，不以“自愈”为由隐式更新设计或元数据。正常物理发布可能产生平台事务外的 DDL 副作用，其执行、回执与核验走资源发布流程；版本恢复和内容导入不调用它。数据库映射、草稿生成、发布 DDL 与元数据核验之间的显式步骤见 [工作区与模块交换](workspace-exchange.md)。

## 5. 前端、Outbox 与 AI 任务

编辑器、直写表单与 AI/MCP 任务应在读取或创建任务时冻结客户端上下文。保存和重试使用原 API client、projectIdentity、generation、内容条件和输入；工作区替换后创建的新宿主获得新 client，旧异步任务仍保留旧条件。

- [synced-vfs](../../../locode-www/apps/locode-shell/src/locode/synced-vfs.ts)、[同步协议](../../../locode-www/apps/locode-shell/src/locode/workspace-sync-protocol.ts) 和 [Outbox](../../../locode-www/apps/locode-shell/src/locode/workspace-sync-outbox.ts) 负责保留原请求与回执条件，不能在发送前读取最新 generation 覆盖队列原值。
- 请求缺少必要基线或已经失效时，保留可导出的本地内容并提示重新打开或人工处理；不能通过给旧正文重新贴新 generation 自动重发。
- [单资源发布](../../../locode-www/apps/locode-shell/src/locode/resource-publication.ts) 继续保留 expectedDraftDigest/contentRevision 与超时后的 publishedDigest 核对。
- 设置、权限、数据库和流程上下文表单同样使用其原读取基线。MCP stage、prepare 请求及工具持久回执不能因宿主更换而自动升级身份或条件。

整体替换前检查 dirty、saving、Outbox、冲突及 recoveryRequired，并冻结相关写入入口。成功后通过真实工作区替换流程重建 VFS、session 与持久缓存基线；仅刷新文件树或版本列表不能完成替换。

[IndexedDB 文件系统](../../../locode-www/packages/editor-core/src/adapters/indexeddb-fs.ts) 使用原状态 CAS 应用元数据快照；旧标签页与旧队列不得覆盖新代内容。新代数允许对应新的 workspace revision，不能只凭 revision 数值大小判定可写。

## 6. 持久操作、未知结果与显式出口

[版本宿主绑定](../../../locode-www/apps/locode-shell/src/locode/project-version-bindings.ts) 在发送前记录操作身份；[操作合同](operation-contract.md) 定义服务端持久状态、冻结输入、核对与续办。操作属于原项目身份、环境及用户，不能把其他项目或用户的跟踪记录作为当前写入凭证。

未知结果不能解释为失败或未提交。保留原操作进行查询、核对和允许阶段的重试；不得更换 operationId、重新采集来源或重新执行已提交的数据库阶段。服务端明确证明当前环境无法核对时，本地结束跟踪仅解除本地跟踪，不改写原服务端记录，也不证明原操作失败。

恢复/导入的原生内容、workspace、来源映射、计数和 `DB_APPLIED` 回执在同一平台事务提交。导入的静态目录、文件记录和存储引用也在该事务提交。文件内容存储沿用上传的回滚规则，参见[文件合同](../../file/Description/contracts.md#zip-批量上传)。恢复在写入前持久化固定来源与保护包，数据库提交后的 Git 续办使用已冻结结果。

用户必须获得与状态相符的处理路径：重新预检、修复映射、明确覆盖或跳过、停止允许阶段的 Git 后续动作、放弃尚未应用的会话、核对原操作或干净重载。按钮可用性由真实阶段和回执决定；不能通过清浏览器存储、删除操作记录、自动重置身份或解除未知状态保护制造“成功”。恢复和导入的完整状态出口继续以 [操作合同](operation-contract.md) 及 [同步恢复](sync-recovery.md) 为准。

## 7. 修改入口时的核对

新增或调整写入口时，核对其实际对象归属、事务门禁、共享锁序、原 generation 来源、幂等回执、工作区缓存与明确失败出口；同步修改当前调用方、测试和说明。生产输入、机器 schema 与自动化夹具保留在代码目录，不写入 `document/`。

针对性验证入口见 [验证指南](testing.md)。日期性审计、测试计数和现场核对过程归入 `document/application/process/`；未完成事项统一进入 [backlog](../backlog.md)。
