# 前端遗留工作

所属领域：frontend。唯一遗留入口。更新日期与代码核验：2026-10-14。

## FE-01 用户现场内存与完整IDE覆盖

类型/状态：待验收，等待现场复现条件。目标是验证大应用与长期编辑的实际内存边界。现有启动/长期编辑探针覆盖真实模块、IndexedDB及合成文档，不覆盖完整IDE画布、GPU/RSS、真实网络和用户现场Chrome OOM。

未完成原因：现场OOM未复现，现有隔离场景分母较小。前置/重开：获得实际文件规模、操作轨迹、浏览器/机器信息和同步模式，遵守用户数据保护；不要清用户缓存绕过问题。

下一步：用apps/locode-shell/scripts两内存探针先建立对照，再增加实际AppShell/renderer DOM场景，检查搜索/选择器缓存、关闭后的资源释放与队列读取。验收分别报告采样堆、GC后、释放后、进程内存、DOM、正文读取次数和业务数据完整性；不得以模块探针关闭现场分母。

来源：2026-09-11 frontpage/process/ide-memory两报告（Git可恢复）；其旧V1与类型错误结论应先查当前代码，不能当作仍开放缺陷。

## FE-02 测试中心窄屏断言与布局核定

类型/状态：待验收/修复。2026-10-14既有Playwright三项中拖动与语言切换通过；800px窄布局用例在第277行expect主workbench分隔线隐藏失败。

未完成原因：当前CSS在<640px隐藏主分隔线、<=980px只隐藏detail内部线，旧用例800px对全部首线的预期与源码不同；本轮仅迁输出路径，未改变布局/断言，未重跑旧提交确认历史起点。

下一步：核定640/800/980px产品规则，再更新恰当布局或断言，验证JSON面板堆叠、实际拖动、横向溢出与最小宽度。代码入口：apps/preview/e2e/test-center-workbench.spec.ts、packages/editor-plugins/test-center/src/styles/test-center.css。验收：三个既有场景及明确断点通过，输出仅在test-results。

## FE-03 多文件分屏与新服务面的候选设计

类型/状态：暂缓研究，按真实需求重开。TabManager当前单activeTabId；多个pane需独立tab组、canvas document/runtime/surface与持久布局，历史分析未实现这些合同。独立navigation/clipboard/overlay服务也缺少稳定跨插件样本。

未完成原因：只有分析/可选增强，未成为平台必需交付。重开条件：明确多文件并行场景，或至少两个插件真实共用服务并证明commands不足。下一步先在api提交最小协议和生命周期/焦点/关闭/保存/历史隔离用例，再讨论实现；不得以旧方案恢复兼容alias。验收要求每pane身份/dirty/撤销不串文件，布局恢复及插件清理可靠。

来源：旧entry-ui-refactor分析、plugin-platform准入/roadmap；已完成的alias删除和宿主迁移不再列待办。
