# 编辑器界面规则

所属领域：frontend。状态：当前实现边界和视觉原则。更新日期与代码核验：2026-10-14。
代码真源：[AppShell](../../../locode-www/packages/editor-ui/src/ui/AppShell.tsx)、[样式](../../../locode-www/packages/editor-ui/src/styles/preview-ide.css)、[共享画布控件](../../../locode-www/packages/editor-ui/README.md)。

内容优先、紧凑但可读，以边框/背景和选中状态建立层次。布局、颜色、间距与响应式断点以实际CSS和组件为准，旧参考稿中的shadcn/Radix/react-resizable-panels、固定像素尺寸和快捷键全集不是现行依赖或合同。

活动栏与主面板由插件贡献；上下文/组件/大纲随活动文件显示。任务、测试中心、版本与发布、运行与监控各有领域入口。顶部搜索支持文件与全文，命中上限和读取失败/截断明确提示，点击用真实fileId打开，搜索不保存用户工作副本。

Canvas controls的工具栏、缩放、鹰眼可从独立子入口加载；业务只读画布无须加载整个IDE。鹰眼viewportChange回传世界坐标左上角，宿主保持缩放并更新视口；拖动保留抓取偏移与固定投影范围。

共享ResizableSplitPane在浏览器视口小于640 CSS px时上下排列，非按侧栏挤窄后容器宽度判断。各领域内部表单、日志和JSON对比可有自己的断点。测试中心当前800px用例与workbench主分隔线行为的差异见 [FE-02](../backlog.md)。

平台固定文案国际化，文件名与业务标题保留原文；切换语言不重建Monaco model、插件或历史。查询区通用排版、弹窗和页面组件业务布局见 [page](../../page/README.md)。
