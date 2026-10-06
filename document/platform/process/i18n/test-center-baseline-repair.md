# TestCenter 8 项基线失败修复记录

日期：2026-10-06。按用户确认的建议逐项处理。范围为测试中心现有界面功能、失效的测试断言及相关文档；不改后端、执行器、用例存储格式、业务 JSON 或日志正文。

## 基线与原因

国际化提交为 `239f6acbd99c7d434e3890587ce02abda360fe9a`。此前 8 项失败已在国际化前的 `baffbdb61bd7b65305a20a1e97f46d2192da527c` 组件上复现。`09aee58e613b2670ddefb82ccacc5300ea7ae135` 的工作台重构主要更新了 View，测试和样式没有同步更新，既留下真实界面缺口，也留下旧交互断言。

历史证据保留在 [test-center-baseline.json](evidence/test-center-baseline.json)。该文件的 `current` 指国际化交付时的检查快照，不能当作后续修复后的当前结果。

## 逐项处理

8 项原始用例均在 `locode-www/packages/editor-plugins/test-center/src/__tests__/TestCenterWorkbenchView.test.tsx`。

| 原始失败用例                                                               | 原因                                                                                 | 处理与验证重点                                                                                             |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `shows API summary in header with input, actual output and assertion rows` | 测试查找已移除的顶部 summary；新的结果卡已存在，但日志逐条时间显示确实缺失。         | 验证当前结果卡的状态、通过率、断言数和耗时；恢复日志时间列，保留时间戳及日志正文。                         |
| `shows dynamic and static check type badges in the case list`              | 工作台重构移除了分类徽标；静态 API 还可能走入页面动态预览分支。                      | 按 `api`、`api-static`、`page`、`page-static` 显示双语类别；静态检查不加载页面 DOM 预览。                  |
| `shows configured assertions before the case is executed`                  | 仅从执行结果取断言，未执行时数量为 0，无法预览配置。                                 | 从配置生成只读“未执行”显示行；执行后展示实际结果。预览不创建执行结果、不写入 store 或文件。                |
| `resizes API panels with drag separators`                                  | 测试沿用旧分隔条名称和 CSS 变量；新 JSX 布局缺少样式与变量消费者。                   | 接通目录宽度、顶部高度、预期/实际比例、断言区域高度；用真实 CSS 与 Monaco 的浏览器边界框验证尺寸变化。     |
| `shows actual output area when expected.response is missing`               | 测试要求移除 Expected，但现行设计始终提供可编辑预期区。                              | 验证缺少预期时编辑区为空且可用，实际输出继续显示；保持当前对照编辑设计。                                   |
| `shows failed assertion details with expected and actual values`           | 详情默认折叠，测试未展开就读取内容；还有重复读取同一文本的断言。                     | 先点击展开，分别核对预期值、实际值及失败说明，再验证折叠。                                                 |
| `hides fake create, preset and refresh actions from the case header`       | 新增、预置、刷新已有实际处理逻辑，测试仍要求按钮不存在。                             | 核对入口及原处理逻辑；验证新增取消不写入、预置实际生成及刷新重新读取，保留有效入口。                       |
| `deletes a test case directly from the case list`                          | 测试点击不存在的行内删除/Popconfirm，未触发保存；`window.confirm` spy 也未可靠清理。 | 按当前交互选择用例→删除当前用例→确认→验证 VFS 保存；补充取消不写入、保存失败保留用例与选择，统一清理 spy。 |

## 行为与数据边界

- 中文和英文复用 `pluginTestCenter` 的配对资源；类型和来源仅翻译显示标签，不改变 `kind`、`source`、用例名称和正文。
- 执行前预览是显示投影，配置和执行结果分别保留。静态检查类别使用 Schema 的公共定义。
- 语言切换保留当前选择、未保存输入、Store 和 Monaco 实例，不引起重新加载或保存业务数据。
- 删除沿用详情工具栏及 `window.confirm`，仍先保存成功再更新 Store。VFS 本地保存路径保留，后台草稿接口行为不变。
- README 修正实际草稿 GET/PUT 接口及 VFS 行为说明，不为旧文档中的不存在接口增加兼容实现。
- 移除重构后不再使用的旧 summary / IO 布局样式和 Popconfirm 测试替身，不保留仅为旧测试服务的界面或别名。

## 验证结果

| 检查                   | 实际结果                                                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 完整 TestCenter Vitest | 12 个测试文件、94 项全部通过；0 失败，15.97 秒。                                                                                                                                                  |
| 工作台定向 Vitest      | 29 项全部通过；原 8 项均已逐项处理，3.50 秒。                                                                                                                                                     |
| 类型                   | TestCenter、Preview、Locode Shell 检查通过。Preview 额外纳入本轮新增的 Vite/Playwright 配置和浏览器用例。                                                                                         |
| 双语资源               | 59 组检查通过。                                                                                                                                                                                   |
| UI 文字来源门禁        | 44 个完成目录、1587 条精确排除，未分类候选 0；本轮新增两条 fixture 保护异常排除。                                                                                                                 |
| Preview 生产构建       | 20332 模块，2 分 19 秒，通过；保留既有大 chunk 提示。                                                                                                                                             |
| 真实浏览器             | 3 项全部通过，20.1 秒；使用独立内存 fixture、生产 CSS、真实 Monaco 与共享 LanguageSwitcher；尺寸上下限、折叠/展开、窄屏及中英文状态保留验证，详见 `evidence/test-center-layout-validation.json`。 |

执行器在工作台交互单元测试中使用明确 mock，验证真实运行按钮、结果替换与保存动作；不能把这类测试当作后台接口端到端验收。浏览器 fixture 的业务网络请求、保存和执行次数均为 0。没有重启后台或修改用户应用数据。

完整回归命令在 TestCenter 包中运行 `node node_modules/vitest/vitest.mjs run --reporter=verbose`；定向运行追加 `src/__tests__/TestCenterWorkbenchView.test.tsx`。浏览器命令在 Preview 中运行 `node node_modules/@playwright/test/cli.js test --config playwright.test-center.config.ts`，使用独立 5192 端口。验证配置复用生产模块/Monaco 解析，移除应用后台探测和全部 proxy；不更改原服务配置。

新证据见 [test-center-repair.json](evidence/test-center-repair.json) 与 [test-center-layout-validation.json](evidence/test-center-layout-validation.json)。根全仓库 ESLint 的内存限制和原生端无实体设备验收仍是原专项限制，不影响本轮已通过的定向检查。

![测试中心英文、实际 Monaco 对照区和恢复后的日志时间](evidence/test-center-repaired.jpg)
