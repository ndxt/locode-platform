# Editor Core 本地可见错误国际化验收

## 完成范围

`packages/editor-core/src` 的前端本地保存冲突、文件/VFS 操作限制、资源身份解析、
跨标签维护限制、恢复 CAS 和副本归档限制通过 `editorCore` 命名空间的 48 个配对资源键显示。
新增依赖使用共享 `@shenbi/i18n/core`，不引入 Ant Design；依赖与冻结锁安装由主任务统一完成。

可见消费链包括：

- 保存冲突 → `file:externalConflict` / 保存失败 → `useWorkspaceHost` 通知与 Files 状态。
- IndexedDB 目录移动/复制、文件/目录不存在等限制 → 核心命令 → WorkspaceHost 通知。
- 核心批量删除失败 → WorkspaceHost 的批量结果或 filesystem service 聚合错误。
- 维护/资源身份/恢复限制 → UI 的错误格式化、同步检查与回收站状态。

Files 默认活动标签和主面板标题改为当前语言 getter；独立 Files hook 不传入默认翻译快照。
`reportError` 使用稳定回调，语言切换不会因 callback 身份改变重新读取文件列表。
WorkspaceHost 的同步检查、共享目录检查和回收站错误缓存保留源错误，在渲染时读取当前语言。

## 数据与协议边界

原始 `Error.message` 和事件/失败项的 `message` 保持 canonical 原文。
新增的 `displayMessage` getter 与私有 Symbol 均非枚举，JSON、对象展开与恢复记录不携带显示投影。
已有 `name`、`cause`、错误代码、会话过期标志、资源 ID、文件名与事务状态保持原值。
无任意原文替换、无服务端消息翻译、无语言切换触发保存/恢复/文件操作。

独立读审确认：核心 5 个错误源文件的 149 个原 Error 第一参数保持原值，
Outbox 与 Shell SyncedVFS 仅读取 canonical `.message`，没有读取显示 getter；
code/cause/session/generation/recovery 及事务判断保持。

`coverage-core.json` 覆盖整个 `packages/editor-core/src`：153 个 UI AST 候选，
补查 40 个中文源码字面量，形成 165 个按文件和原文精确记录的排除项，未分类 0。
排除项包含未展示的 command.label 技术注册表、命令/Schema 参数断言、底层事务/日志诊断，
持久化的业务模板名称/正文、保护原因与冲突证据，以及已由 display getter 显示的 canonical 原始错误。
AppShell 命令面板使用 host.title/plugin.title，不显示核心 command.label。

## 验证结果（2026-10-06）

全部通过：

| 检查 | 结果 |
| --- | --- |
| Editor Core 全套 Vitest | 24 文件，347 测试通过 |
| Files 全套 Vitest | 8 文件，125 测试通过 |
| WorkspaceHost hook Vitest | 1 文件，62 测试通过 |
| Editor Core / Files / Editor UI TypeScript | 通过 |
| Applications / Preview TypeScript | 最后 core 消费修改后均通过 |
| 修改的核心源文件与新增测试 ESLint | 通过 |

新增实质测试覆盖同一错误对象在中英文间切换：

- 实际版本化 VFS 的保存冲突保留未保存正文、dirty、历史、原始事件消息与事件 JSON；
  无再次保存、原子写入或事件重放。
- 实际 IndexedDB VFS 的目录移动/复制限制在切换后显示更新，调用各一次且目录树保持。
- `cause`、code、会话标志、用户 ID 插值、原始恢复 lastError 和 JSON 保持；未知外部错误不被误翻译。
- Files hook 已显示错误与原默认面板 getter 更新，保存与列表请求次数不增加。
- WorkspaceHost 已显示同步错误更新，同步检查不重跑，文档会话和历史保持。

命令均直接使用已安装的 Node/Vitest/TypeScript/ESLint CLI，未独立安装依赖或启动服务。
最终真实浏览器整体切换验收由主任务执行，本证据不把单元测试替代为浏览器操作结果。
