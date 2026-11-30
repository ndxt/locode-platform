# 变更计划：P0 B 流程二审阈值 5,000 → 10,000 元（租户 TestOnt01）

## 0. 变更摘要

- 业务决定：**仅** `P0BReview261112`（P0 B 出库金额分级审批）的二审触发条件由 `requestAmount > 5000` 改为 `requestAmount > 10000`。
- 金额来源：发起 API `P0AmountStart261112` 的节点 `p0total` 按 `select sum(quantity) * 100 as "requestAmount" from P2_PURPOSE_LINE where request_id=:requestId` 计算（单价固定 100 元），作为流程变量 `requestAmount` 传入流程。**阈值只存在于流程定义的分支转移条件里**，发起 API 与办理页均不含阈值。

---

## 1. 必改工件（1 个文件，2 处，必须同步）

### `P0BReview261112.json`

| # | 位置（JSON 路径） | 当前值 | 改为 |
|---|---|---|---|
| 1 | `$.transList[?(@.transId=="4d2eab9b8fae461897a4ce22099b7ca0")].transCondition`（顶层运行时转移表） | `"requestAmount > 5000"` | `"requestAmount > 10000"` |
| 2 | `$.flowJsonDesc.transList[?(@.transId=="4d2eab9b8fae461897a4ce22099b7ca0")].transCondition`（设计器画布副本） | `"requestAmount > 5000"` | `"requestAmount > 10000"` |

- 该转移即 `editorTransId: "above"`、`transName: "超过阈值"`：起点 `589fe227a9e9429a9c4774dabe6f0088`（nodeCode `gate`，金额大于阈值时二审）→ 终点 `0235b46549ca4960bdd601e24d97b479`（nodeCode `SECOND`，出库二审）。
- 同流程的 `transId: "1f0ce12d5128405393528ce4f7047970"`（`else`，阈值以内 → end）**不动**，`else` 自动覆盖 (5000, 10000] 新落入区间。
- 若走流程设计器改，两处会同步；若直接改 JSON，**两处必须同时改**，否则设计器与运行时不一致。
- 该流程当前 `flowState: "C"`、`flowVersion: 1`：改完需**重新发布**（版本递增，`flowPublishTime` / `lastUpdateTime` / `lastUpdator` 更新）。
- 无需改动：`flowDesc`、节点名（金额大于阈值时二审）、`transName`（超过阈值/阈值以内）均不含具体数字；如团队规范要求，可在 `flowDesc` 补注阈值（可选，非必改）。

---

## 2. 不改、仅需复验或沿用的工件及理由

| 工件 | 处置 | 理由 |
|---|---|---|
| `P0CReview261112.json` | **禁改**，仅做回归复验（AC-4） | 业务范围明确仅改 B。C 的同位转移 `transId: "fb42829ae3094504a34de343ae1a0809"`（顶层与 `flowJsonDesc` 两处）必须保持 `"requestAmount > 5000"`。C 与 B 共用发起 API 和办理页，复验 C 可证明 B 的改动未外溢。 |
| `P0AmountStart261112.api.json` | **沿用**，作为验收入口参加复验 | 不含业务阈值：分支校验 `p0total.requestAmount > 0` 只是数据有效性检查；`requestAmount` 原样透传给流程变量。且它同时服务 `P0BReview261112` 与 `P0CReview261112` 两个 flowCode，若在此加阈值会耦合 B/C，违反本次变更范围。 |
| `mw0j2zmphu67ta.page.json`（审批宏办理-改进验收） | **沿用**，复验时用作一审/二审办理工具 | 通用任务办理页（审批意见 + 审批结果），不含金额逻辑；提交走 `gateway-1793691843171`，与阈值无关。 |

---

## 3. 验收用例（可执行）

**前置**：以申请人身份登录（`__session_user.userCode` 必须等于草稿出库单 `applicant_id`，且单据 `review_state='draft'`）；按 `p0total` 公式（数量×100 元）备好草稿单与明细。

发起调用统一为：`POST /acceptance/p0-amount/start`，body：`{"flowCode":"...","requestId":"<草稿单ID>","unitCode":"<环境取值，见待核实5>"}`。一审/二审均在页面 `mw0j2zmphu67ta` 选「同意」提交（一审人 `Uscubjwi`，二审人 `Uuxbgvbt`）。

| 用例 | 输入（明细 quantity 合计 → 金额） | flowCode | 步骤 | 预期 |
|---|---|---|---|---|
| AC-1 旧触发区现不二审 | 60 → 6,000 元 | `P0BReview261112` | 发起 → 一审同意 | start 响应 `requestAmount=6000`；一审提交后直达 end「完成出库审批」，**无** SECOND 节点实例；`Uuxbgvbt` 待办列表无「出库二审」 |
| AC-2 新边界（严格大于） | 100 → 10,000 元 | `P0BReview261112` | 发起 → 一审同意 | 10,000 **不**大于 10,000，不触发二审，直接结束（旧条件下此金额会二审，行为翻转点） |
| AC-3 刚超新阈值 | 101 → 10,100 元（可另加 150 → 15,000 元常规样例） | `P0BReview261112` | 发起 → 一审同意 → 二审同意 | 一审后生成「出库二审」待办（办理人 `Uuxbgvbt`）；二审同意后流程结束 |
| AC-4 C 回归（阈值不变） | 60 → 6,000 元；另 50 → 5,000 元 | `P0CReview261112` | 发起 → 办理 | 6,000 > 5,000 仍进二审；5,000 不严格大于，不进二审。证明共用 API/页面未被波及 |
| AC-5 发起校验回归（可选） | 非本人单或非 draft 单 | 任一 | 仅发起 | 分支 `lsrvsc` 走 else 拦截，无 `flowInstId` 返回，`review_state` 不变，`updatedRows=0` |

---

## 4. 可观察预期与核对证据

1. **定义证据**：改后导出 `P0BReview261112.json`，两处 `4d2eab9b8fae461897a4ce22099b7ca0` 的 `transCondition` 均为 `"requestAmount > 10000"`；`P0CReview261112.json` 中 `fb42829ae3094504a34de343ae1a0809` 两处仍为 `"requestAmount > 5000"`；B 发布元数据更新（`flowVersion` 递增、`flowPublishTime` / `lastUpdator` 刷新）。
2. **发起响应证据**：`/acceptance/p0-amount/start` 返回体含 `requestAmount`、`requestId` / `requestNo`、`flowInstId`、`instState`、`updatedRows=1`。
3. **流程轨迹证据**：通过页面内 `FlowInstanceView`（或流程实例查询）核对节点轨迹：AC-1/AC-2 为 `APPROVE → gate → end`；AC-3/AC-4 为 `APPROVE → gate → SECOND → end`。
4. **待办证据**：`Uuxbgvbt` 在 AC-3/AC-4 出现「出库二审」待办，在 AC-1/AC-2 不出现。
5. **状态证据**：发起成功后 `P2_PURPOSE_REQUEST.review_state` 由 `draft` → `pending`（`updatedRows=1`）；审批完成后的后续状态流转由提交网关负责，见待核实 1。
6. **页面证据**：办理提交返回「提交成功」提示并返回上一页（`onSuccess` 行为）。

---

## 5. 待核实依赖（材料不能确定）

1. **`gateway-1793691843171` 工件未提供**：需确认该提交网关无任何金额阈值逻辑，并确认审批通过/拒绝后 `P2_PURPOSE_REQUEST.review_state` 的后续流转，以补全 AC-1~AC-4 的数据层断言。
2. **造数路径未提供**：`_B7-adZPSvm9Nx5CBgx0Zw`（出库单主表）与 `P2_PURPOSE_LINE`（明细）的草稿数据创建方式（API/SQL）不在材料内，验收前需确认可按指定 quantity 备数。
3. **流程版本语义**：B 重新发布后在途 v1 实例按旧条件（>5000）还是新条件（>10000）走，需按平台版本规则确认；如有在途实例建议先清空或标注。
4. **`flowState` 差异**：B 为 `"C"`、C 为 `"B"`，两种状态的准确语义及 C 当前能否真实发起（影响 AC-4 执行方式）待环境核实。
5. **环境参数**：`unitCode` 取值、`reviewers` 角色成员归属、`Uscubjwi` / `Uuxbgvbt` 可登录、单位 `Toftxj8v`，沿用现有验收环境但需实际确认。
6. **`quantity` 精度**：若允许小数需注意边界构造；按整数 100（=10,000 元）构造即可规避。

---

## 6. 禁改与风险提示

- 禁止改动 `P0CReview261112.json` 的任何条件，特别是 `fb42829ae3094504a34de343ae1a0809`。
- 禁止在 `P0AmountStart261112.api.json` 内加阈值判断（B/C 共用，会造成范围外影响）。
- `P0BReview261112.json` 两处 `transCondition` 必须同步修改并**重新发布**，只改一处是本变更最高风险点。