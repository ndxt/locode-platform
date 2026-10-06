# 平台前端文字国际化实施验收

日期：2026-10-06。对应 `frontend-visible-text-i18n-plan.md` 的 P00—P13；本轮只处理平台前端可见文字，后端国际化和开发出的业务应用国际化仍按原范围保留到后续专项。

## 管理平台与 IDE 的复用

管理模式标题栏增加语言按钮，顺序为“打开文档 → 语言 → 切换主题”。两种模式由同一个 `TitleBar` 渲染同一个 `LanguageSwitcher`，使用共享 i18n 实例和宿主偏好回调；切换模式不重新创建语言组件。

管理页面和 IDE“配置与管理”共用 Admin 组件与 `pluginAdmin` 资源。字典插件直接复用字典、校验规则、权限表达式页面，以及 `ApplicationResourcesSection` 资源表格。包装导航仅保留自己的语义资源，并引用 Admin / Permission 的公共标签；没有复制管理页面或建立第二套语言配置。

包的 `./i18n` 出口、Vite / Vitest 子路径别名与调用方一并接线。本地宿主 reason 的归一化保留 getter，避免在两个入口间传递时提前缓存文字。字典列表与请求仍使用 `L` / `T` 等原始类型值；显示标签由共享组件统一负责。

实测管理页面的表头、资源类型、空态、分页和语言菜单可即时切换，业务应用名称和资源名称保留原文。英文 Actions 列适当加宽，避免窄列把单词拆行。

加载偏好期间新选择的语言优先于晚到的旧偏好。真实集成用例阻塞偏好读取后切到英文，再返回旧中文配置，确认语言仍为英文并保存新偏好；语言按钮、插件、用户标签和草稿保持，业务请求不增加。最终相关 2 项用例及 Preview / Shell 类型检查通过。

![管理页面英文与共享语言菜单](evidence/admin-language-en.jpg)

## 展示机制与数据边界

- `@shenbi/i18n` 统一提供语言实例、订阅、Web Ant Design locale 和显示消息工具；`@shenbi/i18n/core` 供非 Ant Design / 原生入口使用。
- 平台贡献标题、选项、后台任务固定描述采用读取时显示 getter；固定工作台标题采用显式显示投影。业务文件名、字典名和资源名不写入翻译值。
- 语言变化只更新显示。插件、编辑器、文档会话、Store、VFS、回调、选区和撤销历史保持稳定；不会因 locale 重放保存、发布或业务请求。
- 表单只重新校验已有错误的本地字段，保留值和 touched 状态；不提交表单。后台校验与接口原文不进入此重校验流程。
- 本地暂存错误和操作结果在展示时解析当前语言。涉及同步、恢复和日志的原始错误仍保留 canonical message，显示层单独读取翻译描述。
- Editor Core 增补 48 对显示资源，采用非枚举 getter / 私有 Symbol 标识；149 个原始 Error 参数经独立复核保持原值。未知后台错误不会因含有同名字段而被当作本地翻译错误。
- Schema 使用组件 ID / 语义路径的显示解析器；页面、移动端、Gateway 属性名、说明与枚举 label 双语，默认值、枚举 value、模板、代码、AI 提示和序列化文档保持原值。
- Monaco、Vditor 保持同一编辑器实例更新控件语言；Monaco 官方 NLS 源码版本固定为 0.38.0，并检查 module / key / 英文原文漂移。

## 已执行验证

下表是各范围的实际验证结果，包含部分定向复测，不应把不同批次的数量相加当成互不重复的总测试数。

最终专项门禁通过：59 组双语资源检查、44 个完成目录的 UI 候选检查、1587 条精确排除记录，未分类候选为 0。TestCenter 后续修复增加 2 条独立测试 fixture 的诊断异常排除。59 组同时统计资源 JSON 与声明配对，不是 namespace 数量；候选数也不代表人工翻译覆盖率。

| 范围                             | 实际结果                                                                                                                                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 共享资源 / UI 检查器             | 10 项测试通过；覆盖双语配对、插值、复数、中文漏入英文、重复 key，以及中英文 JSX / getter / 提示候选                                                                                     |
| 外壳与生命周期                   | TitleBar 23 项、Admin/IDE 切换与偏好恢复集成用例通过；真实搜索和未保存输入保留                                                                                                          |
| Issues / Vditor                  | Issues 32 项通过；真实 Vditor 同实例语言更新，正文和编辑历史保持                                                                                                                        |
| Editor Core / Files / 页面编辑器 | Core 347 项、Files 最后完整 125 项、WorkspaceHost 62 项通过；另有 Files 引用 19 项、真实 hook→factory 生命周期 8 项及画布/Markdown/JSON 双语验证                                        |
| Setter / expression-input        | Setter 151 项通过；真实 Lexical 输入/选区/引用和 onchange 边界用例通过                                                                                                                  |
| Gateway / LogicFlow              | Gateway 216 项、LogicFlow 3 项通过；切换语言保留图草稿、撤销重做及 canonical 节点数据                                                                                                   |
| Workflow                         | 27 个测试文件、209 项通过                                                                                                                                                               |
| ER / Ontology                    | ER 45 个文件、460 项；Ontology 18 个文件、143 项通过                                                                                                                                    |
| 设置、版本与发布                 | 文件版本 21 项、项目版本/Git 27 项及发布面板真实双语用例通过；草稿和请求次数保持                                                                                                        |
| Admin / Permission / Dictionary  | Admin 17 项、Permission 89 项、Dictionary 最后整批 12 项通过；管理宿主 13 文件、70 项通过                                                                                               |
| 前端表单与面板                   | Root 最后定向 3 文件、40 项通过，含表单错误重显、touched、发布选择和管理应用数据边界                                                                                                    |
| 监控、统计、Agent 与 IM          | 14 项真实双语 UI 集成用例、50 项 editor-ui 相关回归通过；Agent 会话请求/正文边界最终补测 18 项通过                                                                                      |
| Applications                     | 29 个文件、247 项通过                                                                                                                                                                   |
| Shell                            | 46 个文件、832 项完整单 worker 回归通过；同步/恢复协议与保存队列原值保持                                                                                                                |
| 共享 IM / runtime                | 20 / 7 项通过                                                                                                                                                                           |
| Monaco                           | 10 项单元测试及 1 项真实 Playwright 通过；模型、Find、菜单、选区与 undo 保留                                                                                                            |
| Documents                        | TypeScript、VitePress 构建及 1 项真实 Playwright 通过；平台帮助导航更新，文章/路由保持                                                                                                  |
| Mobile Agent                     | TypeScript、Android Metro export 通过；856 模块与 Hermes 输出。实体设备 UI 尚未验收                                                                                                     |
| Schema 显示资源                  | Gateway / 页面 / 移动契约的资源路径完整性与 canonical/default/sourceguard 测试通过                                                                                                      |
| 构建                             | Preview 最终 Vite 生产构建通过（2m34s）；Shell 通过（3m）；Applications 通过（3m29s）                                                                                                   |
| 依赖                             | `pnpm install --frozen-lockfile` 通过；复用原 lockfile 版本解析，仅补必要 importer 与 Monaco 固定版本声明                                                                               |
| 类型与边界                       | 全工作区顺序 `pnpm -r --workspace-concurrency=1 run type-check` 通过；三个 Web 入口最后 direct TypeScript 通过；React singleton、PluginContext boundary、DDE operator manifest 检查通过 |
| Lint                             | Admin / Permission / Dictionary / i18n / 检查器及各 owner 改动范围 lint 通过；根配置未覆盖 TSX，不能将 TS lint 当成 TSX lint                                                            |

## 基线修复与验证限制

TestCenter 在国际化提交 `239f6acbd99c7d434e3890587ce02abda360fe9a` 交付时的目标测试为 33 项：25 通过、8 失败。相同 8 个失败曾在国际化前 HEAD `baffbdb61bd7b65305a20a1e97f46d2192da527c` 的原始组件隔离复现；原测试 11 通过、8 失败（另 1 skipped）。该历史快照保留在 `evidence/test-center-baseline.json`，不能当作后续修复后的当前结果。

用户随后确认逐项修复。现已补齐四种类别、只读未执行检查预览、实际拖拽布局和日志时间；其余断言更新为当前结果卡、折叠详情、可编辑预期区、真实入口及详情工具栏删除交互。完整 TestCenter 12 个文件、94 项全部通过，其中工作台 29 项全部通过。删除取消、写入失败、静态用例预置 Schema 来源与语言切换保留草稿均有回归。真实 Monaco 浏览器验证及逐项对应详见 `test-center-baseline-repair.md`、`evidence/test-center-repair.json` 与 `evidence/test-center-layout-validation.json`。

根全仓库 `eslint . --cache` 在 Node 默认约 4GB heap 下耗尽内存，未产生完整报告；随后改动范围以 8GB heap 执行并通过。此处不宣称全仓库 lint 通过。部分 jsdom / Ant Design 用例输出未实现伪元素样式或未绑定隐藏表单等告警，测试断言仍通过。

构建有既有的大 chunk 提示，未把性能拆包纳入文字改造。原生端没有实体设备截图；桌面重点页面与自动化覆盖不能代替所有设备、弹窗和业务数据组合的人工语言校对。

## 证据与后续维护

`frontend-visible-text-i18n-inventory.md` 记录最终范围与检查数；`coverage-*.json` 保存 owner 的精确文件/原文/原因，合并到 `locode-www/scripts/ui-i18n-scope.json` 后执行非空范围的严格检查。AST 候选不是覆盖率，品牌、协议、业务模板和开发诊断需要结合消费者逐项判断。

详证据：`evidence/final-checks.json`、`evidence/architecture-ui-validation.json`、`evidence/applications-shared-workflow-ontology.md`、`evidence/editor-core-i18n.md`、`evidence/test-center-baseline.json`、`evidence/test-center-repair.json`、`evidence/test-center-layout-validation.json`、`evidence/test-center-repaired.jpg`、`evidence/issues-en.jpg`、`evidence/admin-language-en.jpg`。

后续新增平台界面文字应在所属 namespace 同时添加中英文，复用已有公共页面和语义标签。独立考虑业务应用国际化与后端消息/日志，不将当前平台 locale 写入业务文档、保存默认值或 API 的新语言协议。
