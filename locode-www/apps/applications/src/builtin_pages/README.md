# 内置应用页面目录

固定目录为 `login/<template>/index.tsx`、`framework/<template>/index.tsx`，每个模板包含
`styles.css` 和自身测试；文件夹用小写及 snake_case。当前目录：

- `login/default`：现有账号、企业目录及验证码登录页，稳定 ID `login-default`。
- `framework/default`：现有导航、用户区域与业务内容区布局，稳定 ID `framework-default`。
- `framework/assistant`：业务助手会话、对话与右侧业务工作区，稳定 ID `framework-assistant`。
- `shared`：实际共用的 `ApplicationChrome` 等展示组件及独立样式。
- `registry.tsx`：稳定 ID 到模板组件的唯一运行注册表。

认证、路由、运行菜单、页面读取、IM 连接和反馈状态由 `runtime/application_pages` 宿主提供。
模板负责外观和布局，不反向引用宿主组件实现；需要共用的展示元素放在 `shared`。
模板样式限定各自根节点，共用样式也只作用于其展示组件根节点。

新增模板时创建上述目录，在 `@shenbi/schema` 的 `types/application-runtime.ts` 增加
`id`、`role`、名称键及说明键，提供设置插件中英翻译，再在 `registry.tsx` 绑定组件。
同时更新后台 `ApplicationConfigurationFields.validatePageRef` 的内置 ID／角色校验；
前端注册和后台允许的目录必须一致，未注册的 ID 仍应被拒绝。
登录模板兑现 `LoginPageProps`；框架模板兑现 `BuiltinFrameworkProps` 或同等宿主参数合同，
且业务内容通过共用 `ApplicationOutlet` 挂载。补齐模板、运行选择及目录注册验证后更新本说明。
设置中的稳定 ID 取自 schema，运行注册表负责映射到组件目录。`source` 区分内置 ID 和平台页面 ID。

运行宿主向框架提供 `configuration`（原 `appSetUp`），包括可选 `powerLimit`、`heartbeat`。
`heartbeat: true` 表示禁用心跳。两个参数由所选页面自行决定如何消费，并非所有模板必须实现；
当前默认框架未主动消费这两个开关，宿主也不据此新增登录限制或心跳逻辑。
后台接口权限独立生效；登录是否展示仍由后台认证要求或用户主动登录决定。

平台页面使用同一 `ApplicationPageHostProvider` 合同，通过 PageSchema 运行组件或
React 白名单模块 `@shenbi/locode-runtime-components` 接入。React 页面模块必须与宿主
Provider 使用同一实例。框架必须有一个持续挂载的 Outlet，顶部 IM 必须有一个 IM 插槽；
不得把框架自身作为自己的业务入口或通过 Model 递归嵌套。

原 `src/login`、`src/admin` 目录代码已实际迁移，调用已更新；不保留旧路径转发文件、
兼容别名、资源副本或另一套默认页面实现。
