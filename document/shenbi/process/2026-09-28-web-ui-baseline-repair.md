# Web UI 验收基线与思考滚动修复

关联：[能力与效率实施计划](2026-09-28-agent-capability-efficiency-review.md) P0-1。

## 发现及处理

之前根测试记录的14项Web UI失败不能统一按“旧测试”忽略。将测试输入对齐当前组件合同后，区分出过期fixture与实际显示行为不一致：

- ChatTimeline用类型约束的统一fixture传入必需的pendingPermissions数组，删除旧单值permission输入；Composer补当前engineLabel、模式与回调。产品不增加旧参数兼容。
- Agent栏分别核对关闭且无run、启用但无run、关闭但有已完成run；原本关闭无run却期待DOM的断言不符合当前行为。
- 中文工作区工具分组实际仅Read、ReadAttachment两项；修正旧的四项计数断言，保留其它中文和未知工具名断言。
- 真正的滚动问题：idle时思考正文从11字符增至42字符，SSR两份HTML相同、正文均折叠，但auto-follow signature仍变化。运行中的末条思考则确实展开，正文变化应触发跟随。

修复将“当前正在工作且末条为thinking”的判定提为同一helper，渲染和滚动签名共享；仅该活动思考的正文长度参与签名。手动展开组件及交互保持原行为，本批不宣称覆盖手动展开后的滚动交互。新增运行/停止、非末条、等待授权的可见性与签名对应回归，未简单反转原失败断言。

## 验证

- Web UI定向38/38通过；UI包类型检查通过。
- 本批根测试快照62文件751项：750通过、1失败。Web UI全部通过，剩余失败是并行MCP批次的包入口测试仍加载旧core/dist，按仓库构建流程重建后单独复验；不修改期待值掩盖错误缓存统计。
- 修前反例保存在本机临时日志 `shenbi-web-ui-baseline-focused-20260928.log`；广域最终结果在主计划后续批次记录。本批不等于所有长任务现场验收完成。

改动限Web UI的ChatTimeline、timelineBlocks及其测试；不修改MCP去重或其它引擎逻辑。
