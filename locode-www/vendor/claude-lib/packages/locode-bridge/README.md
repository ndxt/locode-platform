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
当前 Locode VFS 存储 JSON/Markdown，不存储 React TSX 文件，因此内置宿主明确关闭
`allowReactPageFiles`。自定义宿主必须具备实际文件存储能力才能显式开启；
`codePageUseCase` 仅代表用户意图，不能代替宿主能力。

文件操作和菜单提交与工件提交一样使用现有会话权限通道。拒绝时不得执行后端操作。
