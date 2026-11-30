# P0B 出库二审阈值 5,000 → 10,000 元 变更执行计划

**范围**：TestOnt01 租户，仅 `P0BReview261112` 二审分支阈值调整为「大于 10,000」；`P0CReview261112` 维持「大于 5,000」不变。工作区基线 1253。全量材料中 `5000` 仅出现在 B、C 两条流程的 `above` 边条件里，发起 API / 提交网关 / 办理页 / 查询 API 均无阈值引用，**必改集合封闭为下述 1 个工件**。

---

## 一、必改工件（1 个）

| 项 | 内容 |
|---|---|
| 工件 | `P0BReview261112.flow.json`（当前发布 flow v1 / SHA `8f2efa78…`） |
| 修改点 | `edges[]` 中 `id:"above"` 元素的 `properties.transCondition` |
| 改法 | `"requestAmount > 5000"` → `"requestAmount > 10000"`（保持严格大于） |
| 明确不动 | `within` 边 `transCondition:"else"`；`transName:"超过阈值"`、gate 节点 `nodeName`、`attrs.flowDesc`（均不含金额数值，不无证据强化）；APPROVE/SECOND 的 `optCode:"mw0j2zmphu67ta"`、角色、`optParam`（firstReviewer/secondReviewer 由发起 API variables 注入，与阈值无关） |
| 后续动作 | 保存 → **发布为 flow v2**。运行时实例绑定已发布定义，仅改草稿不生效 |

---

## 二、复验或沿用工件（5 个）

| 工件 | 变更前版本证据 | 处置 | 可复用理由 |
|---|---|---|---|
| `P0CReview261112.flow.json` | flow v1 / `543b91f1…` | 沿用 + 复验 | 业务方限定「仅 B」；其 `above.transCondition` 保留 `>5000` 是预期而非遗漏。复验 = 发布 preview 确认仍 v1 + 用例 A5 行为对照 |
| `P0AmountStart261112.api.json` | 变更前发布 / `f91fb255…` | 沿用 | 分支仅校验 `requestAmount > 0` 与 flowCode 白名单，无阈值；`l9f0u1.variables.requestAmount` 只透传金额。所有验收用例的发起动作本身就是复验 |
| `gateway-1793691843171.api.json` | 内容修订 1247 / `01c9cce0…` | 沿用 | 无金额逻辑；回写（clsxjo）绑定 `flowState='C'` 与审批结论，与阈值解耦。A1/A2 的回写结果即复验 |
| `mw0j2zmphu67ta.page.json` | 内容修订 1247 / `a28564b3…` | 沿用 | 纯表单 + 转发提交，无金额逻辑；`toStart` 选项不在本次闭环（见第七节） |
| `mw0ezre73ev8mq.api.json` | 内容修订 1247 / `dc64c3f5…` | 沿用 | 查询无金额逻辑；兼作 review_state 的取证通道 |

**统一前提**：上表版本证据均为变更前快照，且修订号 1247 < 基线 1253。动手前须 fresh read 逐一核对哈希/修订未漂移；漂移则重开对应复验映射后再继续（见待核实⑦）。

---

## 三、前置动作

1. 发布 B v2；随后用只读 `artifact_publish` preview（`docType:"flow"`）读取当前发布版本，须为正向原生版本 **2**，冻结进验收 `expected.flowVersion`。preview 失败或版本异常 → 重新审查，禁止猜测版本或重放发布。
2. 同法 preview C，确认仍为 v1。
3. Fresh read 第二节 5 个沿用工件，比对上表哈希。
4. 确认造数通道：`P2_PURPOSE_REQUEST`（`review_state='draft'`、applicant=测试申请人）+ `P2_PURPOSE_LINE.quantity`；金额 = `sum(quantity)×100`（p0total SQL 固定样本单价 100 元/升），登记测试单据 ID 备清理。

---

## 四、验收用例（逐节点、同一业务记录）

**共同输入**
- 发起：`POST /acceptance/p0-amount/start`，body `{requestId, flowCode, unitCode}`（unitCode 取值待核实①），会话 = 申请人；
- 办理：经页面 `mw0j2zmphu67ta` 或直调 `POST /acceptance/approval-macro/submit`，body 含 `flowInstId / nodeInstId / userCode / approvalOpinion / approvalResult:"agree"`；
- 一审办理人 `Uscubjwi`（firstReviewer），二审 `Uuxbgvbt`（secondReviewer）。

### A1 · B 流程，6,000 元（变更区间代表，行为翻转正例）｜quantity=60

| # | 节点 | 记录 R（P2_PURPOSE_REQUEST）预期 | 实例 / 待办预期 | 取证方式 |
|---|---|---|---|---|
| 0 | 造数 | `draft`，明细 60L → 6,000 元 | — | `mw0ezre73ev8mq` 查询 `reviewState=draft` |
| 1 | start→q1w3z3 | `draft` | — | 网关节点日志（logLevel info） |
| 2 | p0total | — | — | 发起响应 `requestAmount=6000` |
| 3 | lsrvsc | 允许发起（flowCode=P0B 在白名单、金额>0） | — | 分支命中日志 |
| 4 | l9f0u1 | — | 实例创建；APPROVE 待办=Uscubjwi；变量 `requestAmount=6000` | 响应 `flowInstId` 非空、`instState`=进行中 |
| 5 | rdam2b | `draft→pending`（1 行） | — | 响应 `updatedRows=1`；查询 `reviewState=pending` |
| 6 | vn85kc（一审 agree，Uscubjwi） | `pending` | APPROVE 完成 | 提交响应 |
| 7 | **gate（v2：6000>10000 假）** | `pending` | 走 `within`→end；**不产生 SECOND 待办**；`flowState='C'` | 网关返回 `flowState='C'`；Uuxbgvbt 待办列表为空 |
| 8 | i9acsh / tc2c7s | `pending` | `approvalResult='agree'` | 网关返回字段 |
| 9 | clsxjo | `pending→approved`（1 行） | 实例终态 C | `updatedRows=1`；查询 `approved`；`verify_approval`（见第五节） |

### A2 · B 流程，10,100 元（新阈值以上，二审保留）｜quantity=101，#0–#6 同 A1（金额 10,100）

| # | 节点 | 记录 R 预期 | 实例 / 待办预期 | 取证方式 |
|---|---|---|---|---|
| 7 | **gate（10100>10000 真）** | **`pending` 不变** | 走 `above`；SECOND 待办=Uuxbgvbt；`flowState`=进行中（非 'C'，原生值待核实④） | 网关返回 `flowState≠'C'`、`updatedRows=0`；记录二审 `nodeInstId` |
| 8 | tc2c7s / clsxjo | 不回写 | — | `updatedRows=0`；查询仍 `pending` |
| 9 | vn85kc（二审 agree，Uuxbgvbt）→end | `pending→approved`（1 行） | 实例终态 C | 二审提交响应、查询 `approved`、`verify_approval` `nodeCode=SECOND` |

### A3 · B 流程，10,000 元（新边界闭端点）｜quantity=100
路径与 A1 相同：一审 agree → 直通 end → `approved`，无二审。变更前（v1 定义推断，10000>5000 为真应进二审，不回测 v1）——本例确认边界收窄为开区间 (10000, ∞) 且未误用 `>=`。

### A4 · B 流程，5,000 元（旧边界回归）｜quantity=50
变更前后行为一致（v1 推断 5000>5000 为假不进二审）：一审 agree → 直接 `approved`。用于捕获 `>` 误改 `>=` 或 else 边误改。

### A5 · C 流程，6,000 元（对照，证明「仅 B」）｜quantity=60，`flowCode=P0CReview261112`
一审 agree 后**仍进二审**（C 保留 >5000）：SECOND 待办=Uuxbgvbt、`pending` 不回写；二审 agree 后 `approved`。取证同 A2，另加 C 发布版本仍 v1。

---

## 五、核对证据与工具

- **API 层**：发起/提交响应体逐用例留档：`requestAmount / flowInstId / instState / flowState / approvalResult / updatedRows`。
- **记录层**：`mw0ezre73ev8mq`（GET `/acceptance/approval-macro/requests`，`fromDate<toDate`）读 `reviewState`；必要时原生读 `P2_PURPOSE_REQUEST`。
- **流程层**：`mcp__locode_flow__verify_approval`，`expected` 冻结 `{flowCode, flowVersion:2, nodeCode: APPROVE/SECOND, approvalResult:"agree", reviewerUserCode: Uscubjwi/Uuxbgvbt, applicantUserCode: 测试申请人, recordKey: requestId, business:{resourceId, tableId, keyProperty, stateProperty, terminalState}}`；business 五元组与表元数据的对应待核实③。工具只核对、不写入。
- **版本层**：发布 preview 读得 B=v2、C=v1；沿用工件 fresh read 哈希与第二节一致。

---

## 六、待核实依赖（不阻塞编辑，阻塞对应断言）

1. 发起 body `unitCode` 合法取值（材料未给样例）。
2. `P2_PURPOSE_LINE.quantity` 类型/精度：若仅整数，则 10,001 类样本不可造，以 10,100 代表「略高于阈值」。
3. verify_approval 的 business 五元组（resourceId/tableId/keyProperty/stateProperty/terminalState）需对照表元数据；`_B7-adZPSvm9Nx5CBgx0Zw` 与 `P2_PURPOSE_REQUEST` 的映射未证。
4. 进行中实例 `flowState` 原生值（非 'C' 的具体值），A2#7 断言用。
5. `_approveResult_APPROVE` 在「一审同意转入二审」时的取值：预期被 `flowState≠'C'` 拦截、不影响回写，观察记录即可。
6. 拒绝路径疑点：节点策略 `reject:"end"` 时实例终态若为 F 而非 C，clsxjo 的 `:flowState='C'` 将使 `rejected` 回写不触发——本次变更不依赖该路径，列为疑点交业务确认，不作本次验收门槛。
7. 修订 1248–1253 区间是否存在未列出的其它工件变更（第二节前提核对项）。
8. 分支表达式数值比较类型：v1 已实际求值 `requestAmount > 5000`，同形式仅换数值风险低；以 A3 边界用例兜底确认。
9. 发布时点是否存在绑定 v1 的在途 B 实例：若有，需业务决定按旧阈值走完或作废，材料无法确定。

---

## 七、范围外 / 显式未验证

- 页面 `toStart`（退回发起人）：B/C 节点策略为 `reject:"end"`，route/toStart 不在当前语义验收闭环，保持未验证，不阻塞本次变更。
- L 模式会签合并、并发/重复提交保护等：本次未触碰，不复测。
- 发起 API 分支标签「五个验收流程」与白名单实际两个 flowCode 不一致：仅备注，不无证据强化规则。

---

## 八、测试数据与清理

- 专用测试申请人会话；单据 R-A1…R-A5 及对应 `P2_PURPOSE_LINE` 行登记备删；流程实例 ID 留档按租户策略处理。
- 全程 `TestOnt01:H2` 隔离库，不触生产数据。