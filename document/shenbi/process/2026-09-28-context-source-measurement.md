# 上下文来源归因交付

关联：[能力与效率实施计划](2026-09-28-agent-capability-efficiency-review.md) P0-0 / CONTEXT-2。

## 改动

复用 core 的实际出站投影和原六类 `breakdown`，没有新增另一套请求总量计数。`context_usage` / `context.analyzed` 新增来源字段 `sourceBreakdown`，将 message 与 tool result 两个父桶进一步分摊：

| 字段 | 来源 |
| --- | --- |
| skillEntryTokens | 宿主标记的 Skill 入口消息 |
| skillReferenceTokens | 内建工具成功读取的规范 skill://…/references/… 文本 |
| toolResultTokens | 其余已知工具结果 |
| historyTokens | 普通消息、工具调用与压缩后的历史摘要 |
| unattributedTokens | 无来源标记的投影、合并外壳与桶分隔符等 |

五项整数之和严格等于原 `breakdown.messageTokens + breakdown.toolResultTokens`，**不应再次加到 inputTokensEstimate**。沿用本地启发式或 adapter 计数后的父桶估算，来源权重分摊不代表提供方逐来源实测 token。

OpenAI 与 Anthropic 请求转换在旁路保留来源映射，后者正确对齐合并后的多个 tool_result block。提供方请求正文、原六桶的计数文本、countTokens 调用次数、压缩阈值和真实 usage 均不改变。被工具结果预算裁剪的内容只按实际模型可见部分归因；已被压缩掉的技能正文不会继续作为入口计数。

仅通过宿主标记识别技能，不用工具名、正文关键词或业务路径猜测。引用标记只接受已成功读取的规范引用；失败、非字符串资源、未知协议或自定义投影不会伪装成已测技能。新增事件字段仅有类别及数字，没有正文、完整资源 URI 或凭据。

## 验证和边界

- 定向7文件84测试通过，含新来源测试24项：跨provider、合并、裁剪、重复、压缩、adapter返回/异常/空投影、整数守恒、投影内容不变、事件不新增正文。
- core 类型检查、全工作区 `pnpm -r check`、浏览器边界、全工作区 `pnpm -r build` 与构建后的 exports 检查通过。
- 最终根测试61文件735项：721通过、14失败，新增cwd事件9项通过；14项失败与本轮首次726项测试逐名一致，仍仅位于 `web-ui.test.ts`。失败原因与后续独立处理边界见下文。
- cwd CLI 帮助检查通过，未调用模型。仓库指令中的 `example:basic -- --help` 在当前pnpm11把独立 `--` 传入CLI后报未知参数；改用 `pnpm --filter @local/claude-code-agent-cwd example:basic --help` 成功，不为该调用写法增加产品兼容代码。
- 仅覆盖 Claude/Max core 测量链。Pi 独立链、UI来源图表、MCP重复正文治理及真实模型成本比较未在本批完成。
- 相同 modelRequestId 的估算事件及后续provider usage更新应合并，不能加总成两个请求。旧数据缺此字段表示未采集，不计为零。

该批提供下一阶段去重的测量依据，本身不声称减少了多少实际 token，不以本地估算代替账单，也不作为业务生成质量提升证据。

## 既有 Web UI 验收缺口

来源观测加入后首次根测试为726项：712通过、14失败，失败全部位于 `test/web-ui.test.ts`，相比此前702项（688通过/14失败）增加的24项来源测试全部通过。旧基线未保存逐项错误，只能确认失败文件和数量一致，不能声称逐条错误完全相同。本批未修改该测试或 Web UI 组件。

当前失败清单：

1. keeps auto-follow stable for hidden thinking text updates
2. renders the timeline list for a non-empty running timeline
3. renders WebSearch status and source links
4. renders AskUserQuestion permission UI without generic allow controls
5. hides the running timer while a permission request is waiting
6. renders file read timeline items without opening controls
7. shows compact workspace operation error details
8. keeps workspace operation groups collapsed by default
9. renders subagent cards with activity and elapsed summaries
10. omits collapsed thinking body text during SSR
11. renders main chat timeline labels in Chinese and keeps unknown tool names raw
12. renders session and running labels in Chinese
13. renders the running composer and slash command menu in Chinese
14. renders ChatPanel, FileSidebar, SkillSidebar, InstructionsSidebar, and WorkbenchLayout without app-private imports

只读归因：11项时间线fixture没有提供当前必需的pendingPermissions数组（部分仍传旧单值字段）；1项Composer漏engineLabel；1项禁用且无run的子Agent栏却期望渲染；1项把运行中末尾自动展开的thinking误当隐藏。真实ChatPanel已传数组和label，不能为了旧fixture向产品添加兼容逻辑。后续P0-1独立校正fixture并分测活动/折叠thinking语义，不能简单反转断言宣称修复。以上分析不替代该后续批次的执行结果。
