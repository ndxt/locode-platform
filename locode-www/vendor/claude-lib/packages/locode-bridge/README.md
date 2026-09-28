# Locode Agent 宿主边界

`LocodeWorkspaceAdapter` 将当前项目 VFS 映射到 `/workspace`。普通 Write/Edit
通过 `onDidChange` 刷新本地文件树；后台工具提交后通过现有
`LocodeRuntimeHostOptions.refreshWorkspace` 等待 `workspace.refreshAfterRemoteWrite()`。
该方法使用固定的项目/VFS，先请求新的远端增量，再使元数据缓存失效。
不能用仅刷新本地树的回调代替这一步，也不需要增加通用 `PluginContext` 服务。

文件列表与附件清理只应用当前工作区最新一轮结果。远端增量通过宿主现有
`changedFileIds` 通知更新干净标签；脏标签不强制重载，不清除撤销历史。
后端操作成功而同步或 UI 刷新失败时，工具保留成功回执并追加 `warnings`，
提示重试同步，不能将成功提交误报为失败并重复提交。

内置工具使用 `paths`，外置 stdio MCP 使用独立的 `artifacts/localFiles` 契约。
内置 `artifact.stage` 在读取正文前通过 `prepareArtifactStage` 等待已保存草稿同步确认并拉取最新目录。`resolveArtifactReference` 复核同次读取的正文和本地版本，使用 VFS 登记的远端身份及版本，不能用正文里的旧 `id` 或随后读取的新版本覆盖原基线。未解决冲突、结果未知请求或读取期间的新修改会阻止暂存；validate/diff 不触发同步写入。后台提交继续使用冻结的原操作和版本校验。

内置聊天关闭固定上下文摘要和事件数量文本，保留上下文计数、压缩及 `/context` 功能；浮动/停靠按钮由 editor-ui 标题栏呈现在最左侧。

调试抽屉通过 `chat.debug.visibility` 通知宿主可见性。后台周期读取仅在运行中且
抽屉打开时启用，并在上一轮结束后安排下一轮，避免慢查询堆积；关闭抽屉不关闭
Trace 采集或清理历史。有限 Trace 查询按索引逐条读取，只保留排序所需的结果窗口，
不先把事件全表及详情载入内存。该措施降低观测开销，不代表已定位所有 OOM 来源。

当前 Locode VFS 存储 JSON/Markdown，不存储 React TSX 文件，因此内置宿主明确关闭
`allowReactPageFiles`。自定义宿主必须具备实际文件存储能力才能显式开启；
`codePageUseCase` 仅代表用户意图，不能代替宿主能力。

文件操作和菜单提交与工件提交一样使用现有会话权限通道。拒绝时不得执行后端操作。

## 上下文预算

`/clear`（含 `/reset`、`/new` 别名）与新建会话入口使用同一条宿主切换路径：
创建新 sessionId、`resume: false`，旧会话的持久化历史保留。新会话清除待发送附件、
结构化任务和会话权限记忆，后续请求不携带旧消息；不能只清空界面时间线。
`/clear 名称` 可同时重命名旧会话。会话菜单中的“清空当前会话历史”仍是独立的删除历史操作。

宿主从 Agent API 的模型选项读取总上下文窗口和输出预留，按两者之差设置输入预算。
有明确模型窗口时不再封顶 200K；缺少窗口信息时回退为 200K 输入预算。
Max 默认在输入预算 70% 时提醒、80% 时自动压缩、98% 时达到硬阈值，
较大的 `autoCompactBufferTokens` 可提前触发压缩；自动压缩目标为预算的 60%。
Mini 保留自身更早的压缩策略。模型预算和 API 格式参与宿主缓存标识，变更后会创建新运行时。

模型 API 格式作为 `/api/agent/model/options` 的可选 `apiFormat` 字段传给浏览器代理，
用于选择与请求一致的上下文投影。上下文计数排除工具结果的存储副本，
界面分别展示估算分项及当前请求的供应商输入用量；这些数值均不代表会话累计账单。
压缩结果区分成功、跳过和失败，只有内容实际缩小时才报告成功。
