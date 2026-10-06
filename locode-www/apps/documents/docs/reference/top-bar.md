# 顶部栏

顶部栏负责全局项目状态、布局切换和常用工具入口。

## 子目录

- [项目菜单](./top-bar/project-menu)：选择应用或项目，切换已打开项目和识别项目状态。
- [后台资源](./top-bar/backend-resource)：查看当前项目关联的后台资源入口。
- [布局开关](./top-bar/layout-switches)：显示或隐藏左侧栏、底部控制台、右侧栏和辅助面板。
- [命令、搜索、文档](./top-bar/commands-help)：打开命令面板、搜索入口和文档站。
- [本地数据库](./top-bar/local-database)：从文件面板的同步 Manifest 菜单清理本地 IndexedDB 数据。
- [语言、主题、用户](./top-bar/preferences-user)：切换语言、主题，查看用户和退出登录。

## 使用建议

临时需要更多画布空间时，用最大化按钮；只隐藏某个面板时，用布局按钮；不确定某个命令在哪里时，按 `Ctrl/Cmd+Shift+P` 打开命令面板。
