# P3 网络恢复后的实际运行验证

2026-09-14。阶段状态只在[开发计划第4节](../process/ontology-development-plan.md#milestone-progress)维护。本记录是技术证据，不替代最终业务签认。

## 审批详情 API

VPN恢复后，真实testLogin、MCP validate/diff/stage/commit/read恢复。审批详情API `77d4ab11d98e`已保存、独立回读并发布到TestOnt01，仅为现有审批角色 `Rpw57xz326`增加该API权限。

第一次提交因说明超过数据库 `OPT_DESC varchar(256)`失败；Agent缩短说明后，通过第二次stage `locode-stage-mu0dxxy3-0302d2dd8e9858`提交。此问题属于生成契约与存储限制未提前对齐，不归因于VPN，也不通过扩大数据库字段绕过。

07:14共享Gateway静态校验已补齐 `meta.optDesc` 256字符限制：超限明确报错，不截断内容。边界回归覆盖256/257中文字符和Unicode字符计数；页面/DDE共32项、MCP工件60项通过，Schema类型检查和构建通过。

真实执行图先校验会话UserB、单据pending及禁止自审，再读取节点（review/N）与流程实例，核实流程编码、单据ID、发起人及活动状态，最后返回detail/lines。它是审批前的只读辅助，不能表述为申请人“查询本人申请”的实现。06:42已由Agent修正modelBasis并提交，独立比较确认nodes、edges、params及后台执行图全文不变，模型来源/评审标识保持一致，随后重新发布。证据：`p3-detail-basis-published.json`。

运行 `node document/model-design/scripts/ontology-purpose-review-detail-acceptance.mjs`，7项全部通过：

- UserB可读取真实活动任务的单据、领用用途和对应明细。
- 申请人和无权限用户均被403拒绝。
- 不匹配单据、缺失任务参数均被701拒绝。
- 申请人伪造userCode不能取得办理人身份，仍为403。
- 调用前后业务记录及任务状态完全一致。

使用既有已恢复的待办fixture，没有新建申请或推进审批。证据：`locode-platform-core/target/ontology-purpose-review-detail-latest.json`、`p3-review-detail-readback.json`、`p3-review-detail-published.json`。当前明细查询上限200条，尚未验证大明细量；不将该上限视为已确认业务规则。

## 查询页的事后 writer 修复

这是[首轮对照](./ontology-p3-comparison.md)结束后的修复，原先两组失败及成本记录保持不变。

Max/kimi/k3通过真实 `mcp__locode_page__delegate` 调用页面writer（`agent_7f4f588e-c223-48d3-92bc-d170d953a75c`），修改原页面 `5afe4a603eda`；trace为 `trace_4bcc6a42-315c-4792-898b-df601a9dac3a`。独立回读后台草稿确认：按钮使用children、返回绑定response、合法message/resetForm、真实Form字段重置。没有以父级手写页面替代此次委派。

将该实际草稿交给平台ScenarioRuntimeView，以真实UserA及已发布查询API执行，9项通过：无自动查询、按钮文字可见、空日期不请求、倒置日期不请求、返回数据实际呈现、有效查询仅一次请求、通过状态保留“未出库”含义、重置清空日期、重置清空行。实际返回4条本人记录。

另注入一次受控HTTP500验证失败提示和loading结束；解除注入后再次调用真实后台，恢复显示4行。失败样本是测试注入，不冒称真实后台故障。证据：`p3-query-repair-readback.json`、`p3-repair-repaired-interaction.json`、`p3-repaired-error.json`。

## 审批页生成过程（历史）

已有页面writer开始生成审批办理页草稿，尚未取得实际办理UI通过证据。继续核对平台任务参数、页面绑定、流程新版本与新实例，再验证通过/驳回及查询回写。不得把详情接口通过当成完整UI闭环完成。

审批页首轮trace `trace_fb4807ae-debe-421f-9bda-65402a393564`耗时18分27秒，在委派缺失work_order.primaryKey时结束（含一次定向重试），writer未执行；不能算成页面生成成功。已核对单据主键requestId、明细主键lineId，以及平台task-page-link.ts的nodeInstId标准上下文、objectKey从flowOptId映射契约。后续重试遇到开发页重新载入并回到登录状态，未取得新工件证据；恢复真实登录后，以完整需求和这些已核实契约启动新的Max生成。失败与环境恢复成本保留。

第二轮trace `trace_41c2da1d-50a4-4439-a8a1-270962955463`先生成了完整合法工单，但双对象、approve/reject、生命周期、关系和办理权限的真实投影共9461字符，超过旧8000上限而未启动writer；缩减重试再次漏主键，结束失败。共同委派入口现将模型上下文上限调整为16000，保留完整语义和超限拒绝，不丢弃规则。MCP/技能两通道验证超过旧上限的完整规则可交付且更大载荷仍拒绝，相关64项通过，bridge构建通过。重新使用Agent原始完整工单（页面ID `8828ec67f847`）继续；这是显式工单指导的修复，不算首次自主成功。

## 实际审批页的只读与错误恢复

分工：页面JSON由平台内置ShenBi Max（Kimi k3）委派locode-page-writer生成和修正，Codex没有手写该页面替代生成器。Codex负责操作内嵌对话、补充已核实的技术契约、修复共享平台缺口、独立回读、测试发布和真实用户验收。失败后曾显式提供主键/任务参数，并重新提交神笔此前生成的完整工作单，因此属于有技术指导的生成修复，不是从一句业务需求开始的无人干预成功。人工指导与成本必须保留在收益判断中。

07:37，页面 `8828ec67f847` 已由现有writer `agent_3d65d8a1-a006-45d9-9885-cde098821c18`生成，经过一次聚焦修复通过validate/diff，父级stage `locode-stage-mu0gaw26-e316ca8cba1b08`提交并回读。第一版错误的setState参数、callMethod名称等被静态校验拦截并修复，未把它计为成功。原完整modelBasis随工作单传给writer，后台页面实际归属同一GF目录，保留工作区修订证据。

独立回读确认页面只调用详情/通过/驳回三个既有API，均为POST且传objectKey/nodeInstId。发布到测试项目后，在8890实际门户使用UserB登录（非请求桩），以下5项通过：

- 对应待办的真实单据、领用用途和明细显示；只发详情请求。
- 打开通过确认弹窗再取消，不产生办理请求。
- 缺少任务参数时显示错误、无API请求且不显示办理按钮。
- 注入受控详情HTTP500时，通过按钮禁用。
- 解除注入，点击“重新加载”可从真实后台恢复详情及办理能力。

此处复用旧待办但未办理，仍保留其pending状态。证据：`p3-review-page-readback.json`、`p3-review-page-published.json`、`p3-review-live-initial.json`、`p3-review-live-checks.json`。以下补记后续实际办理结果。

## 08:23 实际页面业务闭环

用户确认：通过神笔对话补充信息、指导及局部修正，属于可接受的交互生成方式。本轮业务页面由神笔生成和修改；Codex没有以手写页面JSON替代生成。原始对照失败继续保留，交互生成可用与模型相对收益已证明是两个结论。

流程 `de59e0c34e0e` 已发布版本2。独立比较原稿和提交后全文，唯一变化为review节点的页面绑定：`optCode=8828ec67f847`，objectKey取flowOptId，保留原办理规则、UserB角色及节点/连线。真实任务的nodeInstId由平台标准映射传入。首次Agent误提议在根目录新建流程已拒绝；改为既有路径Edit后实际草稿已保存，父级后续遇到MODEL_STREAM_NETWORK_ERROR，不能称其整段编排成功。发布依据是独立回读、差异核对和真实新实例结果。证据：`p3-flow-before-binding.json`、`p3-flow-after-binding.json`、`p3-flow-published.json`。

先以API新建并提交两笔单据、UserB页面分别通过和驳回，数据库/流程及申请人查询均正确；但发现审批页详情仍显示“待审核”。通过神笔对话委派既有页面writer局部修正：按response.state更新结果及detail状态，保留三个API和任务参数。提交后独立检查并重新发布；以下使用全新单据复验，未拿已结束记录重复办理。

| 路径 | 申请ID | 流程实例 | 核验结果 |
| --- | --- | --- | --- |
| 页面录入→查询→确认提交→UserB确认通过→申请人查询 | `ce3b5862a22046a98c73934f39f1d06c` | `c604691379d04f588547ebd1267c4033` | 通过；业务approved，流程C，办理节点C/agree |
| 页面录入→查询→确认提交→UserB确认驳回→申请人查询 | `054487a583444b7085975584ceb8abae` | `b6ffeb96731741a19a394b60934e264b` | 通过；业务rejected，流程F，办理节点C/reject |

两笔均真实testLogin，在8890应用门户操作；手填产品/规格、数量1.25升、独立领用用途。流程版本均为2，办理人均为Uscubjwi。审批确认前没有写请求，确认后相应审批API仅一次请求；成功后办理按钮消失，详情不再显示待审核。UserA查询显示对应终态且无提交按钮，通过文案明确“未出库”。无库存扣减或FIFO扩展。测试中补正了带图标查询按钮的定位及提交确认弹窗步骤，属于测试脚本修正，未据此改业务代码。

办理页通过读取真实任务并调用平台`extractNodePageBinding/buildTaskContextQuery`构造链接后打开；尚未验证用户从门户待办列表点击进入这一导航步骤。已结束任务的详情API仍按pending守卫拒绝读取，不能将完成页当作历史详情页重开。旧只读专项的pending单据保持不变。

本地证据位于`locode-platform-core/target/`：`p3-form-saved.json`、`p3-form-submitted.json`、`p3-full-ui-result.json`、`p3-full-ui-query.json`；驳回对应`p3-reject-form-saved.json`、`p3-reject-form-submitted.json`、`p3-reject-full-ui-result.json`、`p3-reject-full-ui-query.json`。早期两笔的证据为`p3-business-ui.json`及`p3-applicant-query-retry.json`。target不入库且clean会删除；本节保留关键ID和断言，复测步骤见专用测试环境。P3仍须完成收益复核与集中业务确认；200条明细边界尚未验收。
