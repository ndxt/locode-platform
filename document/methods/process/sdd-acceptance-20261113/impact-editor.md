# 变更执行计划：P0BReview261112 二审阈值 5,000 → 10,000 元（租户 TestOnt01）

## 0. 变更范围一句话

仅 **B 流程 `P0BReview261112`** 的二审触发金额由「大于 5,000 元」改为「大于 10,000 元」；C 流程 `P0CReview261112` 保持 5,000 不变。阈值唯一落点在流程分支边条件，不在页面、不在发起 API。

---

## 1. 必改工件（1 个工件，1 处修改）

### P0BReview261112.flow.json

- **位置**：`edges[]` 数组中 `"id":"above"` 的边（`startNodeId":"gate"` → `"endNodeId":"SECOND"`），字段 `properties.transCondition`
- **现值 → 改为**：

```diff
- "transCondition": "requestAmount > 5000"
+ "transCondition": "requestAmount > 10000"
```

- **同边 `transName`**（现值「超过阈值」）：不含金额，可不改；如需可读性可改为「金额大于10000元」，非必改。
- **禁止联动修改**：
  - `edges[]` 中 `id:"within"` 的 `transCondition` 保持 `"else"`（above 不成立即走直结，逻辑自洽）；
  - `id:"second_end"`、节点 `APPROVE`/`SECOND` 的 `optParam`、`roleCode` 等一律不动。
- **可选（非必改）**：`attrs.flowDesc` 现文未写 5000 具体数值，无需改；如团队规范要求可在 flowDesc 追加「二审阈值 10,000 元」便于追溯。

---

## 2. 仅复验 / 直接沿用工件（3 个）

| 工件 | 处置 | 理由 |
|---|---|---|
| `P0CReview261112.flow.json` | **不改，仅复验** | 需求明确 C 阈值仍为 5,000；结构上只有 `above` 边的 `transCondition` 含阈值，与 B 完全同构，复验是为确认改动未串文件（见 AC-C 用例）。 |
| `mw0j2zmphu67ta.page.json`（审批宏办理-改进验收） | **沿用** | 纯办理表单 + 提交网关（`gateway-1793691843171`），不含任何金额阈值逻辑；B/C 的一审 `APPROVE`、二审 `SECOND` 节点 `optCode` 均指向它，改它反而影响两个流程。作为验收操作入口参与测试。 |
| `P0AmountStart261112.api.json` | **沿用** | 它只负责计算金额（`p0total`：`select sum(quantity) * 100`）并以流程变量 `requestAmount` 传入流程（`l9f0u1.variables.requestAmount`），阈值判断完全在流程分支边；分支节点 `lsrvsc` 条件只校验 `flowCode ∈ {P0BReview261112, P0CReview261112}`、`reviewState=='draft'`、本人申请，与阈值无关。作为验收发起入口参与测试。 |

---

## 3. 待核实依赖（材料无法确定）

1. **「五个验收流程」**：`P0AmountStart261112` 分支节点 `lsrvsc` 的 label 写「校验本人草稿与**五个**验收流程」，但条件只列 B、C 两个 flowCode。→ 核实是否存在未提供的 P0A/P0D/P0E 等流程工件，以及它们是否复制了 B 的 5000 阈值（若有需另行评估，不在本次范围）。
2. **`quantity` 精度与类型**：`p0total` 用 `sum(quantity)*100`，若 quantity 支持小数（升），边界用例可用 100.0；若仅整数则用 100/101。需确认 `P2_PURPOSE_LINE.quantity` 的数据类型，以及 `> 10000` 为严格大于（等于 10,000 应走「阈值以内」直结）。
3. **测试数据造数方式**：材料未含草稿造数 API/SQL。验收需自行向 `P2_PURPOSE_REQUEST`（`review_state='draft'`，`applicant_id`=测试登录人）和 `P2_PURPOSE_LINE`（指定 quantity）插数，造数工具待核实。
4. **流程定义发布机制**：`flow.json` 修改后是否需重新发布/部署才生效；对**在途实例**是否生效——建议只对新发起实例验证，不要求在途实例迁移。
5. **`unitCode` 取值**：`l9f0u1`（create-flow）的 `unitCode` 直接透传 `__request_body.unitCode`，验收请求应带什么值待核实。
6. **一审/二审账号**：`firstReviewer=Uscubjwi`、`secondReviewer=Uuxbgvbt` 需在租户内可用且能收到待办。
7. **`toStart`（退回发起人）行为**：页面把它映射为 `reject + rejectAction:'toStart'`，但 B/C 两流程 `optParam.approve.reject` 均为 `"end"` 且未显式配置发起人补正环节；页面 extra 文案称「返回首个办理环节」。此为既有行为，与本次变更无关，不强制复验，如复验结果异常属既有问题。

---

## 4. 验收用例（全部经 `POST /acceptance/p0-amount/start` 发起，单价固定 100 元/升）

**请求模板**（以申请人本人登录态调用）：

```json
{
  "requestId": "<草稿出库单ID，review_state='draft'，applicant=当前登录人>",
  "flowCode": "P0BReview261112",
  "unitCode": "<待核实>"
}
```

**前置**：每条用例独立草稿单 + 明细行（quantity 见表）；发起后以 `Uscubjwi` 办理一审（页面 `mw0j2zmphu67ta`，审批结果=「同意」提交）。

| 用例 | flowCode | quantity | 预期 requestAmount | 一审同意后预期 | 判定要点 |
|---|---|---|---|---|---|
| **AC-B1** 边界=新阈值 | B | 100 | 10000 | **直接到 end「完成出库审批」**，无二审待办 | 严格大于：=10000 不触发二审 |
| **AC-B2** 刚超新阈值 | B | 101 | 10100 | **生成「出库二审」待办**（Uuxbgvbt） | >10000 触发 |
| **AC-B3** 变更差异点 | B | 75 | 7500 | **直接 end，无二审待办** | 旧逻辑（>5000）会二审——本用例变更前后行为翻转，是阈值生效的核心证据 |
| **AC-B4** 低值（可选） | B | 30 | 3000 | 直接 end | 冒烟 |
| **AC-C1** C 回归-差异点 | C | 75 | 7500 | **生成二审待办**（Uuxbgvbt） | C 仍 >5000 触发，证明未波及 C |
| **AC-C2** C 边界（可选） | C | 50 | 5000 | 直接 end | =5000 不触发 |
| **AC-C3** C 高值（可选） | C | 101 | 10100 | 生成二审待办 | 冒烟 |
| **AC-B5** 拒绝路径（可选） | B | 101 | 10100 | 一审选「不同意」→ 实例直接 end（`reject:"end"`），不产生二审 | 页面/流程未改，回归即可 |

---

## 5. 可观察预期与核对证据

**发起时（API `end-1` 返回体，逐用例留存 JSON）**
- `requestAmount` = quantity × 100（金额计算证据）；
- `updatedRows` = 1（`rdam2b` 把 `P2_PURPOSE_REQUEST.review_state` 从 draft 改 pending 成功；=0 说明草稿状态/归属不符，用例作废）；
- `flowInstId`、`instState` 非空，作为后续查询句柄。

**一审同意后（核心判据）**
- 走二审用例（AC-B2、AC-C1、AC-C3）：Uuxbgvbt 待办列表出现 nodeName「出库二审」、`nodeCode=SECOND`、`optCode=mw0j2zmphu67ta` 的节点实例；页面内 `FlowInstanceView`（flowInstId 传入）显示当前节点停在 SECOND，实例未结束。
- 直结用例（AC-B1、AC-B3、AC-B4、AC-C2）：无 SECOND 待办；实例到达 end「完成出库审批」。
- 完成二审（AC-B2/C1/C3 可顺带做）：Uuxbgvbt 同意后实例到 end。

**静态核对证据**
- `git diff` 仅 `P0BReview261112.flow.json` 中 `edges[id=above].properties.transCondition` 一处常量变化（5000→10000）；
- 变更后 `grep -n "5000" P0BReview261112.flow.json` → **0 命中**；
- `grep -n "5000" P0CReview261112.flow.json` → **仍命中 1 处**（`above` 边）；
- `grep -n "10000" P0CReview261112.flow.json` → 0 命中（确认阈值未误写入 C）。

---

## 6. 执行顺序

- [ ] 1. 核实第 3 节待核实项（尤其造数方式、unitCode、发布机制）
- [ ] 2. 修改 `P0BReview261112.flow.json` 的 `above.transCondition`（仅此一处）
- [ ] 3. 发布/生效流程定义（按平台机制）
- [ ] 4. 造草稿数据，依次执行 AC-B1～B4、AC-C1～C3
- [ ] 5. （可选）AC-B5 拒绝路径回归
- [ ] 6. 归档证据：各用例发起响应 JSON、一审提交结果、待办/实例视图截图、grep 与 diff 输出