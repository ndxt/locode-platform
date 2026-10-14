# 页面验证

所属领域：page。状态：当前验证入口。更新日期与代码核验：2026-10-14。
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
