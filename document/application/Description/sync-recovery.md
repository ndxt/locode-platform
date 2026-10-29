# 工作区同步与结果恢复

工作区提交使用应用权限检查、原子事务、节点/正文版本校验及幂等操作标识。结果不明确时核对原请求及回执，不通过删除浏览器草稿或强制覆盖解决。历史修复和测试说明见[过程记录](../process/sync-recovery-validation.md)，写入和资源边界见[业务合同](contracts.md)、[写边界](write-boundaries.md)。

## 业务模块归属

API 和流程保存时仅兼容本应用精确的 `applicationId_files`、`applicationId_flow` 历史标识。若后台现有草稿已经归属有效业务模块，优先保留该归属；否则通过 `ModuleInfoDao.getCommonModule` 读取本应用实际唯一的 C 模块，并验证应用归属；不按 `applicationId_common` 或名称猜测主键。不存在的通用模块不会在保存过程中自动创建。

普通无效模块、其他应用的模块继续报错。新流程省略业务模块仍然报错。API 省略模块保留已有归属，新 API 才使用通用模块。兼容路径不修改旧请求字节或操作 ID；提交结果可增加 `artifacts: [{nodeId, remoteId, docType, moduleId}]`，记录实际采用的业务归属，幂等重放与回执查询均保留该结果。

## 正文版本绑定

`POST /app/workspace/{applicationId}/contents:batch` 使用数组请求，可指定 `contentRevision` 条件。响应包含顶层 `revision`，已登记文件包含 `nodeId`、`nodeRevision`、`contentRevision`：

- `ok`：返回与上述版本一致的 `draft`。
- `version_changed`：请求指定的正文版本已经变化，只返回当前版本及身份，不返回正文；客户端刷新目录后重新读取。
- `not_found`：不存在活动目录节点、类型不匹配、草稿不存在或已删除，不返回正文。

未指定 `contentRevision` 的请求读取当前版本。读取现有 workspace 行锁后，在同一事务读取草稿；与保存/删除使用相同行锁，避免将新正文标成旧目录版本。不存在 workspace 时不会因读取创建行。

## 提交回执与失败定位

`GET /app/workspace/{applicationId}/operations/{operationId}`，执行与其他工作区接口相同的开发者权限检查：

- `{status: 'committed', applicationId, operationId, currentRevision, result, fileTree}`：`result` 是原提交结果，`fileTree` 是当前目录快照。
- `{status: 'not-committed', applicationId, operationId, currentRevision, result}`：存在并通过核验的未提交处理证明；原请求已封闭，不能据此重放旧意图。
- `{status: 'unknown', applicationId, operationId, currentRevision}`：没有可核实的唯一结果。回执有保留上限，此结果不能证明请求未提交，也不能作为丢弃发送记录的依据。

接口不返回原始请求负载或内部指纹。请求结果不明时仍须保留原操作标识与原负载；相同请求重试沿用原有幂等机制。

提交中确定的参数/业务校验失败继续回滚整个事务。原业务码保持不变，错误附加数据位于现有响应封装的 `data.object`：`status: rejected`、`code: WORKSPACE_ARTIFACT_VALIDATION_FAILED`、`category: validation`、`retryable: false`，以及应用、操作、事务、基准/当前版本、实际失败节点/远端对象/文件类型、`businessCode`、`message`。模块错误同时提供 `moduleId`、`field` 和原始 `cause.code`，客户端可以定位真正阻塞的文件。

前端须区分 HTTP 状态和业务码：例如业务码 611 是确定的校验失败，不应因为数值大于 500 被当作网络错误无限重试。409 的并发冲突语义保持原样。

数据库设计文件保存时，后台可以依据本次已读取的原生来源修正过期字段快照。仅正文实际改变时，提交结果的 `artifacts[].draft` 返回本次保存的完整原生文档，幂等回执保留同一正文；最新一条回执即使超过字节软预算也保留，旧条仍按既有数量和预算裁剪。客户端在原确认事务中采用该正文作为远端基线；当前本地修订仍等于本次提交时才更新本地正文和检索索引，有更新编辑时保留编辑。回执不匹配不得把原请求正文标为已确认的新版本，不另发正文读取或表扫描。

## 本地恢复备份保留

本地恢复备份保存在浏览器 IndexedDB，沿用租户、用户和项目的 workspace 隔离范围。每个 workspace 按 `createdAt` 从新到旧仅保留 3 份；创建时间相同时按备份 ID 升序确定顺序。此上限覆盖单文件处理、整工作区恢复、已拒绝请求替换等所有恢复备份，不按原因或问题是否已解决豁免。

新备份写入与超额旧备份删除在同一恢复事务完成；失败整体回滚。读取本地备份列表时也在本地事务中清理已有超额记录，返回并持久化最近 3 份。不新增服务端读取、表扫描或定时清理。文件树中的“恢复副本”是独立设计文件，不属于此处备份记录，不会因此删除；“清除本地数据库”的范围和行为保持不变。

本地备份用于保留短期未同步正文、编辑工作副本及原同步请求证据；Git 保存的后台版本不包含这些尚未提交的本地内容。需要长期保留某份证据时，从恢复面板下载完整备份。

## 未确认计划写入的人工处理

`NATIVE_WRITE_UNCERTAIN` 表示同一真实文件存在已派发但结果未确认的旧请求；新Edit在执行前被拒绝，`failed`不证明服务器没有保存。先保留原stage、operation/transaction、generation和冻结请求，读取原操作回执及实际文件；日志只能解释异常，日志中的待绑定JSON不是提交证明。

让ShenBi调用现有 `artifact_resolve_uncertain`，传原 `applicationId`、`stageId`，默认只核查。需要解除且已明确授权时，传 `confirmResolve:true`：服务器沿用原应用/工作区事务锁及完整保留历史、原回执核验；证明未提交后只封闭这次旧请求，不保存计划内容。客户端独立读回同一原生证明后收束原stage，历史记录和冻结请求保留。人工编辑器保存不受Agent stage门拦截；用户已手改计划也不影响旧请求收尾。解除后ShenBi重新读取当前计划，再按新的修改意图执行普通Edit。

此入口仅支持单个未发布新API和单份既有Markdown计划更新，不是通用强制忽略。历史被裁剪、原身份缺失、无权及证明错配时保持未解决；响应丢失后只查原operation，不再次确认或重发。此时可暂缓ShenBi对该文件的进度回写，在当前会话说明已完成工作并继续其它无依赖任务；不能通过清浏览器存储、改pending标志、改名另存或换会话绕过。没有证据时可忽略本次文档回写任务，不能把未知提交标成成功或未提交。
