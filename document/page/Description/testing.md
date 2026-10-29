# 页面验证

所属领域：page。状态：当前验证入口。更新日期与代码核验：2026-10-29。
代码真源：[engine测试](../../../locode-www/packages/engine/src)、[schema测试](../../../locode-www/packages/schema/contracts)、[preview](../../../locode-www/apps/preview/e2e)。

| 变更 | 必要验证 |
| --- | --- |
| 描述与组件合同 | schema类型/契约/默认值/props结构，当前resolver存在 |
| 动作/生命周期/数据源 | engine对应行为测试，异步错误/取消，设计态无副作用 |
| Model/嵌套页 | 循环及32层边界、兄弟引用、fetcher继承、参数与子方法 |
| 事件/Setter/逻辑流 | 结构化与JSON同正文、嵌套子链、条件字段、隐藏reset、历史 |
| PC/mobile | 所选surface resolver、导航/返回、窄屏、真实控件交互 |
| React页 | compiler/runtime/外部依赖/宿主模块及原生draft回读 |
| 保存与发布 | 本地会话、原生草稿和正式定义分别验证；身份/代数/授权守卫 |

从locode-www执行对应包test与type-check；影响实际画布交互才运行preview现有Playwright场景。2026-10-14本轮路径迁移执行schema全包32文件/3,576项通过，未把既有9月engine/preview统计重述为本轮重跑。

审批样例此前73非空白证页面/接口的结构sandbox通过，与真实业务表查询分母不同，详见 [样例](../examples/approval-sample.md)与 [PAGE-01](../backlog.md)。测试输出和PDF输入归代码测试目录，document不承接截图或逐次回执全集。

## 草稿租户缺失时发布（2026-10-29）

TestOnt01 的 4 个页面草稿原 `topUnit=null`，发布时按所属应用补为 `Toftxj8v`。右侧浏览器重试显示成功 4、失败 0，最终待发布 0、已是最新 111。逐份比对确认草稿仅变更 `topUnit`、`publishTime`，正文摘要不变，正式版本正文摘要与草稿一致。

本机原有 6 份 `fs_content` 逐条完整一致，163 个节点 ID 全部保留；outbox 前后均为 0，冲突均为 0。本轮没有真实待同步请求，未同步内容的保留语义由代码与测试覆盖，不以本次空队列实测代替证明。

聚焦测试 38 项全部通过；跳过测试的打包不计作测试证据。生产修改限页面 controller、manager 两个文件，没有增加同步状态或新锁。

## 对话框关闭约定（2026-10-21）

页面 Skill、主题 Skill、Modal/Drawer 示例及生成器统一显式设置 `mask: { closable: false }`、`keyboard: false`、`closable: true`。只使用当前 AntD 已有属性，保留取消/关闭按钮、右上角 X 和成功提交后的关闭；没有增加自动保存、确认状态或运行时拦截。组件契约补齐实际属性说明，中英文展示和生成组件参考同步更新；SDK 的真实默认值不变。

现有 `test-crud-generation.mjs` 通过，并调用既有 API/Page 校验脚本；新增断言覆盖生成的 Modal 与 Drawer 关闭配置。展示资源与边界两个测试文件共 4 项通过，Skills 清单与内容检查通过（11 个技能）。独立审查对照实际安装的 AntD 6.4.5 类型及遮罩实现，确认对象形式的 `mask.closable` 生效。均在隔离区执行，未编辑当前业务页面或刷新当前表单；旧页面不会因 Skill 更新自动改变。
