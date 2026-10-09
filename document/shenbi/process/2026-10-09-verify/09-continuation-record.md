# 后续验收差量（2026-10-09）

本段从 `5a13228eb8b0ffb0d9d48cf2b6e0bc3c5550b186` 继续，使用公司 TestOnt01 / UserD 与原公司 ShenBi 会话。08报告保留当时封存结果；本段只登记新增观察，不改原固定分母或旧通过数。

## FORM 当前客户端负例

07:36～07:39Z 在正式入口 `http://localhost:8890/#/app/TestOnt01/page/6f947b7dd41af055cd4fd39061a87283` 补验。正式定义 GET HTTP200/code0，当前草稿的 page 与 methods 和正式定义逐字相同。没有使用 draft 预览参数。

| 输入 | 实际观察 | 结论 |
| --- | --- | --- |
| 名称空、数量1、用途非空 | 发出一次创建 POST，HTTP200/code403，要求 role `1nu6k7tu` | 客户端未阻断缺项；权限拒绝不算必填通过 |
| 名称非空、数量1、用途空 | 发出一次创建 POST，HTTP200/code403，同角色拒绝 | 客户端未阻断缺项；不能以服务器拒绝充当校验成功 |
| 数量输入1.5后失焦 | 可见值变成2；没有点击提交 | 当前页面进行了舍入，未满足“小数拒绝”的验收合同 |

定义中名称/用途只有 pattern rule，`required: true` 位于 Form.Item 展示 props；数量 InputNumber 设置 `precision: 0`，提交方法直接调用创建 API。本段不据此修改通用 renderer 或手工改业务 JSON。下一次允许的真实作者小批将优先修原 FORM 的缺项/数量校验这一目标。

两次创建请求均取得权限拒绝回执，成功写入回执0；没有另做 DB 查询，DB 实际变化保持未观测。测试输入已通过页面重置清空，没有提交流程、办理动作或新增实例。UserD 原业务授权不扩展，合法正向保存仍未完成。原 quantity/reset 局部历史证据继续独立保留。

私有真实回执：`C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/v03-form-client-negatives-20261009-01/`。

- `client-negatives.actual.json`：SHA256 `687391e7b8d0cfee1309f35516f57b2ca3276721c9cfc46bc75a8afc4f7b19b7`。
- `formal-definition.actual.json`：SHA256 `24df99f1be432e57c91376918e9e7a4d671c4dfaa3114828c8fcc4cef7c696c1`。
- `decimal-coercion.actual.jpg`：SHA256 `21db0109b219ad9a4b9d0cf0f61370f4c3d005ee98d5d55cb8a44b02798d53bc`。

本段新增原生模型请求0、Trace0、接受通过层0；不估算模型成本或总节省。公共停止门的实现/回归与真实作者抽验随后分别登记，准备状态不计执行成功。
