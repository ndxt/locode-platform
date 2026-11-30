# 页面架构与执行链

所属领域：page。状态：当前实现。更新日期与代码核验：2026-10-14。
代码真源：[PageSchema](../../../locode-www/packages/schema/types/page.ts)、[engine](../../../locode-www/packages/engine/README.md)、[运行宿主](../../../locode-www/apps/preview/src/runtime/ScenarioRuntimeView.tsx)、[后台页面服务](../../../locode-platform-core/src/main/java/net/locode/platform/page)。

## 描述、编译、执行和渲染

PageSchema是页面业务正文；body/dialogs、state/params/computed、methods/watchers/dataSources/lifecycle描述结构与行为。schema负责类型/契约，engine编译表达式和节点、构建PageRuntime，ComponentResolver映射实际React组件，ShenbiPage/NodeRenderer渲染。UI库适配留resolver，不写入通用编译器。

设计态只挂useDesignRuntime，用默认state/params布局，不执行生命周期、自动数据源与watcher。运行态使用usePageRuntime并由宿主注入fetcher、navigation、Gateway等能力；ShenbiPage.fileId携真实文件身份。嵌套Model继承宿主fetcher，并以祖先引用链防循环，默认最多32层，兄弟可复用文件。

页面内ActionChain是嵌套动作数组，由logic-flow插件编辑；它不同于独立workflow引擎图，也不同于Gateway的DAG和callParams。调用业务API/审批的授权始终由服务端重新核验，页面隐藏按钮不能提供权限。

## PC、移动和React

PC/mobile共享PageSchema结构，以surface选择契约与resolver；移动组件真源为schema/contracts/mobile，ScenarioRuntimeView已构建antd-mobile resolver，不再仅用于属性配置。运行门户applications维护移动路由缓存、导航动画和返回数据，具体行为以当前App和runtime adapter为准。

React页由react-page插件保存TSX模块/依赖与其独立project格式，编译/runtime/允许宿主模块位于该插件；Locode backend adapter将它与原生page draft关联。React源文件不是PageSchema.body，不能直接套Schema节点patch。

## 草稿与正式页面

PageController提供/page/info/draft创建/更新/查询与草稿正文、/publish/{pageId}发布、/definition/{pageId}正式正文、publication-status，以及回收/恢复。草稿可视化编辑、本地会话保存、原生草稿同步和正式发布是不同阶段，读取草稿不等于读取业务运行页面。

正式定义响应的顶层 `pageName` 来自已发布的页面记录。应用工作区用它显示默认页签名称，即使页面正文省略了 `name`，从助手打开或刷新恢复的页面也能显示正式名称。

workspace身份、应用代数、版本导入恢复与模块权限链接 [application](../../application/README.md)。页面领域保存正文与发布规则，不在前端根据目录或标题猜测资源授权。
