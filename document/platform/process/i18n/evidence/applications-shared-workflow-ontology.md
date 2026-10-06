# Applications、共享控件与流程/模型国际化验收

本批使用共享 `@shenbi/i18n` 实例及 `zh-CN` / `en-US` 资源。平台标签、按钮、说明、本地错误、校验和可访问性文字进入稳定语义键；用户名称、应用 PageSchema、公式源码、后端原始错误、AI 回复及日志正文保留原值。

## 完成范围

| 模块                       | 结果与边界                                                                                                                                                                                                                                                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Applications               | 331 个自有资源键；登录、管理、运行器控件、上传、选择器、Agent 和 Swagger 页面固定文字双语。浏览器偏好 `locode:applications:locale` 启动恢复，嵌套 Ant Design Provider 跟随共享语言；业务页面不增加新的应用国际化协议。默认 Agent 欢迎语和本地中断包装在展示时翻译，自定义欢迎语、AI 正文及原始错误不改写。 |
| Preview 管理宿主           | 44 个宿主自有键；公共管理成功提示直接复用 `@shenbi/editor-plugin-admin` 的 `adminText`。本地 reason 读取时解析当前语言，API 返回原文保持原值。字典类型保持 canonical `L` / `T`，显示由共享管理组件负责。                                                                                                   |
| IM / runtime components    | 各 61 个资源键；操作、提示、ARIA、运行图平台状态与时间格式双语。会话名称、聊天正文、用户名称与业务节点名称保留原值。                                                                                                                                                                                       |
| Expression / Formula tools | 145 / 89 个资源键；分类、函数帮助、选择器、提示与操作双语。函数调用名、公式语法及业务角色字面量不翻译；中文大写金额示例输出保持公式真实结果。                                                                                                                                                              |
| Monaco                     | 1,607 个官方 NLS 键及包装控件资源；Vite 构建 helper 按 module + key 转换，固定 Monaco 0.38.0 来源版本并检查英文原文漂移。已挂载 action、widget、菜单实时更新；编辑器及模型不销毁。官方来源及 MIT 许可见包 README。                                                                                         |
| Documents                  | 115 个资源键；导航、搜索、主题、提示和可访问性文字双语，偏好 `locode:documents:locale`。文章正文、路径、章节内容不翻译。                                                                                                                                                                                   |
| Mobile agent               | 原生平台固定页面双语，核心入口不引入 Ant Design。SecureStore 偏好 `locode.mobileAgent.locale`；后端、AI 与 WebSocket 协议原文保持。                                                                                                                                                                        |
| Schema mobile display      | 仅英文显示资源；95 个组件 ID、2,085 条显式 metadata 路径、1,124 条原文。canonical contracts、默认值与 source inventory 未改写。                                                                                                                                                                            |
| LogicFlow                  | 63 个资源键；动作选择、生命周期、参数、摘要及本地 JSON 校验双语。动作显示使用 `resolveActionPresentation`，插入仍使用 canonical `defaultTemplate`。                                                                                                                                                        |
| Workflow                   | 844 个资源键；编辑、布局、节点设置、实例、日志包装、表单校验及表达式帮助双语。原始定义、流程名称、宏生成数据、办理 PageSchema 和持久化默认值保留。当前已有错误的表单在语言切换时重新校验，字段值不改动。                                                                                                   |
| Ontology                   | 605 个资源键；创建、属性、图、规则、审核、发布及本地错误双语。领域名称、语义 ID、基数标识、复制默认名称及模型 body 保留。仅 display 投影随语言变化；语言切换不重复业务请求、不重建文档会话。                                                                                                               |

## 验证证据

以下命令通过直接 Node CLI 执行，避免本机 pnpm wrapper 触发安装。依赖及锁文件由根任务统一恢复。

| 验证                                | 结果                                                                                                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Applications 全量 Vitest            | 29 个测试文件、247 项通过。包含 language bootstrap/恢复、业务 Schema 原值、Agent 默认及自定义文字边界。                                                              |
| Preview `src/features/admin` Vitest | 13 个测试文件、70 项通过。包含已返回本地 reason 的实时语言投影、无重复执行、字典原始类型及业务名称保持。                                                             |
| Shared IM / runtime components      | 20 / 7 项通过；对应类型检查通过。                                                                                                                                    |
| Monaco Vitest                       | 10 项通过；含固定版本、module/key、原文漂移与 862 个安装 ESM 模块检查。                                                                                              |
| Monaco Playwright                   | 1 项通过：同一个编辑器与模型、打开菜单/Find 实时切换、选区与 undo 保持、文档无额外修改。                                                                             |
| Documents                           | 类型检查及 VitePress 构建通过；1 项 Playwright 通过，语言恢复和平台 chrome 更新，文章/路由保持。                                                                     |
| Mobile agent                        | 类型检查通过；Android Metro export 通过（856 模块，Hermes 输出）。未执行实体设备 UI 验收。                                                                           |
| Mobile display 资源/边界            | 5 项通过；资源 shape、非空、无遗漏、英文展示与 canonical/default/sourceguard 边界。                                                                                  |
| LogicFlow                           | 3 项通过；类型检查通过。                                                                                                                                             |
| Workflow 全量 Vitest                | 27 个测试文件、209 项通过；类型检查通过。                                                                                                                            |
| Ontology 全量 Vitest                | 18 个测试文件、143 项通过；类型检查通过。新增测试覆盖已显示本地错误的语言切换、原始后端消息、业务 graph/defaults 及请求次数。                                        |
| 最后一批文件                        | Admin host、Ontology model-link、Workflow i18n/layout/node helpers ESLint 通过；新增 Applications helper、Agent/capability 文件、Admin host 和覆盖清单格式检查通过。 |

Agent 最终语言切换检查另有 18 项通过；增强已挂载会话测试，确认切换语言不重新读取列表或历史，保留未发送输入、当前回复及已加载的较早会话。默认欢迎语初始化与显示投影分开，语言切换不重启恢复 effect。只有前端创建的 welcome 标记使用平台资源；已恢复消息即使 ID 为 `welcome` 也保留原 AI 正文。

独立仅读复核中，共享 TitleBar 的组件 identity / 模式切换 / 偏好恢复和共享表单错误 hook 的两个测试通过；管理与 IDE 使用同一 LanguageSwitcher，字典/校验规则/权限表达式页面直接复用管理组件。

JSX 文件在根 ESLint 配置中没有匹配规则，不能将此处命令解释为 JSX lint 已执行。Applications capability-store 的既有三处 `any` 和两处 caught-error cause 问题已与 HEAD 核对为原有基线，未借本批国际化改动扩展重构。

## 覆盖与例外

`coverage-apps.json` 包含 13 个完成目录和 392 条精确 `file + text + reason` 例外。增强 UI AST 扫描得到的 332 条候选全部核对，未分类数为 0；另对 113 条中文源码字面量检查业务默认、意图匹配词和生成模板边界。例外包含资源键和属性名等静态扫描误判，也包含必须保持的公式/协议值与用户应用数据，不能用整目录豁免替代。

共享 Shell 类型问题修复后，Applications 与 Preview 两入口最后一轮 TypeScript 检查均通过（`tsc --noEmit`）。最后一批 Agent 源码、测试及本验收/覆盖文件 Prettier 检查通过。
