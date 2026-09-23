# 工作区同步恢复接口补充（2026-09-23）

本次修复保留工作区提交的应用权限检查、原子事务、节点/正文版本校验及幂等操作标识。没有数据库结构变更，也不通过删除浏览器草稿或强制覆盖解决冲突。

## 旧模块归属

API 和流程保存时仅兼容本应用精确的 `applicationId_files`、`applicationId_flow` 历史标识。若后台现有草稿已经归属有效业务模块，优先保留该归属；否则采用本应用已有的固定通用模块 `applicationId_common`，并验证其应用及 C 类型。不存在的通用模块不会在保存过程中自动创建。

普通无效模块、其他应用的模块继续报错。新流程省略业务模块仍然报错。API 省略模块保留已有归属，新 API 才使用通用模块。兼容路径不修改旧请求字节或操作 ID；提交结果可增加 `artifacts: [{nodeId, remoteId, fileType, moduleId}]`，记录实际采用的业务归属，幂等重放与回执查询均保留该结果。

## 正文版本绑定

`POST /app/workspace/{applicationId}/contents:batch` 保持数组请求，支持原有 `contentRevision` 条件。响应增加顶层 `revision`，已登记文件增加 `nodeId`、`nodeRevision`、`contentRevision`：

- `ok`：返回与上述版本一致的 `draft`。
- `version_changed`：请求指定的正文版本已经变化，只返回当前版本及身份，不返回正文；客户端刷新目录后重新读取。
- `not_found`：不存在活动目录节点、类型不匹配、草稿不存在或已删除，不返回正文。

未指定正文版本的旧请求仍可读取当前版本。读取现有 workspace 行锁后，在同一事务读取草稿；与保存/删除使用相同行锁，避免将新正文标成旧目录版本。不存在 workspace 时不会因读取创建行。

## 提交回执与失败定位

新增 `GET /app/workspace/{applicationId}/operations/{operationId}`，执行与其他工作区接口相同的开发者权限检查：

- `{status: 'committed', applicationId, operationId, currentRevision, result, fileTree}`：`result` 是原提交结果，`fileTree` 是当前目录快照。
- `{status: 'unknown', applicationId, operationId, currentRevision}`：当前未找到回执。回执有保留上限，此结果不能证明请求未提交，也不能作为丢弃发送记录的依据。

接口不返回原始请求负载或内部指纹。请求结果不明时仍须保留原操作标识与原负载；相同请求重试沿用原有幂等机制。

提交中确定的参数/业务校验失败继续回滚整个事务。原业务码保持不变，错误附加数据位于现有响应封装的 `data.object`：`status: rejected`、`code: WORKSPACE_ARTIFACT_VALIDATION_FAILED`、`category: validation`、`retryable: false`，以及应用、操作、事务、基准/当前版本、实际失败节点/远端对象/文件类型、`businessCode`、`message`。模块错误同时提供 `moduleId`、`field` 和原始 `cause.code`，客户端可以定位真正阻塞的文件。

前端须区分 HTTP 状态和业务码：例如业务码 611 是确定的校验失败，不应因为数值大于 500 被当作网络错误无限重试。409 的并发冲突语义保持原样。

## 验证边界

定向测试覆盖旧模块兼容、跨应用拒绝、通用模块缺失、业务归属保留、正文读取版本变化、混合提交失败事务回滚、独立回执查询、精确幂等重放和文件 CAS。并发读取与回滚使用本地 H2 事务测试，不需要访问业务数据库。

历史数据库清理脚本的已有执行记录只证明对应环境执行过；本次没有执行存量迁移或线上部署。兼容代码用于处理离线旧请求，并不替代各部署环境的存量数据核验。

## 本次验证与上线状态

前端定向验证覆盖连续保存、提交丢回包、跨标签会话保护、失败文件定位、版本绑定比较、两种冲突选择、备份失败回滚、身份别名、远端删除及 React 页面完整模块恢复；相关 TypeScript 检查通过。MCP 定向回归和技能包校验通过，仓库技能已通过既有安装器更新到本机；未发布 Cloud 服务。

浏览器验收使用本地恢复面板及模拟同步结果，验证了阻塞原因、版本比较、错误反馈和恢复副本入口。后台事务验证使用本地 H2。这些结果不代表 Cloud 上现有草稿队列已经恢复。

2026-09-23 对 Cloud 编辑器入口的只读检查返回 HTTP 200，页面引用 `main-B_rkFRYQ.js`；入口响应 Last-Modified 为当日 14:42:24（Asia/Shanghai）。应用 `P5r46zx8` 的 MCP 上下文读取因应用目录刷新 `fetch failed` 未能完成，因此尚未确认线上后台版本、历史模块归属或用户浏览器中的待同步队列。上线后仍需按上述顺序核验，并使用恢复入口处理存量队列。

同日后续已按用户要求发布 `@locode2/mcp@2.0.1` 和 `@locode2/skills@2.0.1`；18:01 回读确认两包 `latest` / `next` 标签均为 `2.0.1`。官方 registry 的精确版本隔离安装、完整性摘要、CLI 提交回读及三客户端技能安装复验通过，本机 Codex Skills 也已更新。此步骤仅发布 npm 包，没有部署 Cloud 后台或编辑器。完整记录见仓库 `locode-www/packages/locode-mcp/VALIDATION-2.0.1.md`。
