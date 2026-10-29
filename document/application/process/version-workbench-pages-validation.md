# 版本管理独立工作台页面验证记录

日期：2026-10-28。

本文件记录一次界面调整及验证结果，不是当前操作合同。现行说明见
[版本与模块交换](../Description/workspace-exchange.md)及
[插件说明](../../../locode-www/packages/editor-plugins/app-settings/README.md)。

2026-10-29 补注：下文的“点击打开固定页签”及对应测试描述是当时的实际行为，用户随后指出这与普通导航不一致，现已改为单击临时、双击顶部页签固定。纠正范围和验证结果见 [预览页签纠正记录](version-workbench-preview-tabs-validation.md)；以下 2026-10-28 记录保留，不作为当前页签固定规则。

## 调整范围

- Git 保存、版本发布、导出内容、导入模块分别注册独立工作台页面，复用宿主顶部页签。
- 侧栏沿用与运行监控、配置管理共用的导航组件；点击打开固定页签，重复点击激活已有页签。
- 删除单一版本工作台内部的标签切换及独立导航状态，四页复用公共布局和原操作处理。
- 保留后台命令、操作互斥、原操作核对、工作区重载和持久导入会话流程。

宿主只挂载当前活动页面；离开页面后未提交的本地表单不会保活。已保存的导入会话可从原有会话列表重新打开，来源与已保存映射仍由服务端保存。本次没有另建页面缓存或修改宿主生命周期。

## 自动验证

- `pnpm --filter @shenbi/editor-plugin-app-settings type-check`：通过。
- `pnpm --filter @shenbi/preview type-check`：新增测试完成后重新运行，通过。
- `pnpm --filter @shenbi/preview build`：通过；Vite 保留现有的大块输出警告。
- `pnpm lint:plugin-context-boundaries`：通过。
- preview 的 `project-version-workbench.test.tsx`：36 项通过。
- preview 的 `preview-plugin-registry.test.tsx`：26 项通过。
- preview 的 `hooks/usePreviewPlugins.test.tsx`：8 项通过。
- 上述共 70 项测试，无跳过。首次运行发现两条旧单页断言，调整为独立页签与从服务端重新打开会话的行为后，相关测试通过。

导航测试使用真实 `createEditor` 与 `TabManager` 验证四个固定页签同时存在、重复打开复用、原生页签激活同步侧栏；其余测试验证原有发布、导出、导入和原操作恢复界面逻辑。模拟命令测试不等于真实项目导入验收。

## 真实界面验收状态

计划通过 Computer-use 从 TestOnt02 全量导出，并连续两次导入 TestImport01，记录阻塞项和两次目标 ID 映射是否一致。

本轮 Computer-use 在读取 Chrome 当前窗口时被自动安全检查停止，原因是无法可靠确定当前浏览器 URL。本轮未执行真实导出、上传、导入或 ID 对比，也未通过接口或数据库替代界面操作。这部分仍待恢复可识别的浏览器窗口后完成。
