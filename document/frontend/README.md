# 前端宿主与编辑器

`locode-shell` 提供接入真实工作区的 IDE，`preview` 提供编辑器预览与隔离场景，`applications` 承载业务应用。Expo 移动应用壳 `mobile-shell` 通过原生登录、可见菜单和 WebView 打开 H5 页面；当前构造的 URL 选择已保存的设计稿。手机开发助手 `mobile-agent` 保留客户端和 relay，IDE 配对入口已移除。[宿主分层](Description/architecture.md) · [移动应用壳](../../locode-www/apps/mobile-shell/README.md) · [手机助手范围](Description/mobile-agent.md)

| 任务 | 阅读入口 |
| --- | --- |
| 扩展或维护编辑器插件 | [宿主、插件与文件会话合同](Description/contracts.md)、[开发步骤与源码入口](Description/development.md) |
| 调整编辑器界面、属性面板或条件显示 | [界面规则](Description/ui-guidelines.md)、[Setter 条件](Description/setter-conditions.md) |
| 排查打开、保存、同步和恢复 | [工作区同步与备份](../platform/Description/workspace-file-sync.md)、[前端验证记录](Description/testing.md) |
| 查运行内存、读取开销和实测边界 | [性能机制与探针](Description/performance.md)、[现场核验与候选设计](backlog.md) |

控制台文件问题列表、定位与 AI 按路径读取报告已接入。日常开发查[问题报告合同](Description/contracts.md#ai-按路径读取文件问题)，回溯方案与场景验收查[控制台问题页签](process/editor-problems-design.md)和[AI 读取报告](process/ai-file-problems-design.md)。FE-03 的独立分屏编辑是暂缓的候选，业务门户多页签已有自己的运行机制。

页面、Gateway、工作流和 ER 插件的业务含义分别由[页面](../page/README.md)、[接口](../dde/README.md)、[工作流](../workflow/README.md)和[资源](../resource/README.md)定义。包内 API 从[前端工作区](../../locode-www/README.md)及[插件协议](../../locode-www/packages/editor-plugins/api/README.md)进入。
