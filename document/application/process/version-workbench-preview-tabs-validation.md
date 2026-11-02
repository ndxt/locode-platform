# 版本工作台预览页签纠正记录

日期：2026-10-29。

本文记录页签交互纠正及对应验证，不作为业务操作合同。现行说明见
[版本与模块交换](../Description/workspace-exchange.md)和
[插件说明](../../../locode-www/packages/editor-plugins/app-settings/README.md)。

## 纠正原因与范围

[2026-10-28 记录](version-workbench-pages-validation.md)中的四个独立工作台页面仍然有效，但侧栏打开时显式传入 `preview: false`，导致单击即固定，与其他导航的临时页签规则不一致。用户确认应单击临时、双击顶部页签固定。

本次仅移除 `VersionSidebar` 的 `preview: false`，让 `workbench.openView` 使用宿主默认预览规则：

- 单击侧栏入口打开临时页签，切换另一入口替换尚未固定的临时页签。
- 双击顶部页签通过既有 `tab.pin` 命令固定保留；随后打开其他入口时，固定页签与一个临时页签可以并存。
- 已打开页面沿用同一个 viewId，重复打开激活原页签，不重复创建，也不自动固定。
- 四个独立页面、侧栏跟随当前页面、后台命令与原操作处理保持原有语义。

没有新增页签状态、缓存或专用固定逻辑；2026-10-28 的实际验证记录保留，并新增指向本次纠正的说明。

## 自动验证

- `pnpm --filter @shenbi/preview test src/project-version-workbench.test.tsx --maxWorkers=1 --testTimeout=15000`：36 项通过，无失败或跳过。
- `pnpm --filter @shenbi/preview type-check`：通过。
- `pnpm --filter @shenbi/editor-plugin-app-settings type-check`：通过。
- 变更的 TSX 文件已格式化，`git diff --check` 通过。

导航测试使用实际 `EditorTabs`、`createEditor` 和 `TabManager`。点击侧栏执行原生 `workbench.openView`；双击真实顶部页签组件执行原生 `tab.pin`；点击已打开页签执行 `tab.activate`。断言覆盖四个入口依次只保留一个临时页签、固定后的保留与临时替换、同名复用、斜体预览标识以及侧栏选中状态同步。其余工作台用例继续验证发布、导出、导入和原操作恢复界面逻辑。

自动测试使用模拟后台命令，不代表真实项目导出或导入验收。本次未修改后台、数据库或业务流程；服务通过现有前端热更新加载改动。

## Computer-use 界面验证

在 Codex 内置浏览器的 TestImport01 实际执行：单击 Git 保存显示斜体临时页签；再单击版本发布，替换该临时页签；双击顶部版本发布页签，斜体消失并固定；再单击导出内容，版本发布保留且导出内容作为临时页签出现。结果与宿主通用规则一致。

![固定的版本发布与临时导出内容同时存在](assets/2026-10-29-import-acceptance/preview-and-pinned-tabs.jpg)

上述仅验证页签交互；TestOnt02 全量导出和 TestImport01 两次导入的结果另行记录。
