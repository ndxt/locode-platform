# 变更执行计划：TestOnt01 · B 流程二审阈值 5,000 → 10,000 元

**范围**：仅 `P0BReview261112` 的二审金额判断由 `requestAmount > 5000` 调整为 `requestAmount > 10000`；`P0CReview261112` 与其余全部工件不改。基线 1253。

## 1. 必改工件（1 件）

| 工件 | 类型 | 具体位置 | 修改内容 | 完成判据 |
|---|---|---|---|---|
| `P0BReview261112` | workflow-flow（现 v1） | `edges[]` 中 `id: "above"`（`gate` → `SECOND`）的 `properties.transCondition` | `"requestAmount > 5000"` → `"requestAmount > 10000"` | 保存回读确认该字段为新值且 diff 仅此一处；重新发布后用只读 `artifact_publish` preview（docType flow）实读 `flowVersion`（预期 ≥ 2），并把该版本冻结进验收 `expected`（draft v0 与旧实例版本不算）；发布摘要记录新 SHA-256 |

**同文件明确不动**：`transName: "超过阈值"`、`within` 边的 `"else"`、`gate` 节点属性、`flowDesc`（均不含阈值数值）；节点 `nodeCode`（APPROVE/SECOND）与 `optCode: mw0j2zmphu67ta` 绑定保持不变。

**最易误伤**：`P0CReview261112` 存在完全相同的 `above.transCondition`，必须保持 `"requestAmount > 5000"`。

发布顺序：编辑保存 → 发布 B → preview 实读版本 → 再跑 §3 验收。

## 2. 沿用 / 仅复验工件（5 件，交付后 hash 均应不变）

| 工件 | 角色 | 不改理由 | 复验方式 | Hash 应保持 |
|---|---|---|---|---|
| `P0CReview261112`（flow v1） | 回归对象 | 业务方仅调 B；C 阈值仍 5,000 | 用例 C1（6,000 元仍触发二审）；版本仍 v1 | `543b91f1…` |
| `P0AmountStart261112`（api） | 验收入口 | 只算金额（sum(quantity)×100）并白名单 B/C 两个 flowCode，不含阈值；作为全部用例的发起通道 | 经 `/acceptance/p0-amount/start` 发起，断言返回 `requestAmount`、`flowInstId`、`updatedRows=1` | `f91fb255…` |
| `mw0j2zmphu67ta`（page） | 办理界面 | 一审/二审共用办理页，提交逻辑不含金额判断 | 每次审批经该页 + gateway 提交 | `a28564b3…` |
| `gateway-1793691843171`（api） | 提交与回写 | submit-flow、状态读取、`review_state` 回写均不含阈值 | 断言每次提交响应 `flowState`、`approvalResult`、`updatedRows` | `01c9cce0…` |
| `mw0ezre73ev8mq`（api） | 业务终态旁证 | 查询仅按申请人与日期过滤，与阈值无关 | 终态后查 `reviewState` 复核 | `dc64c3f5…` |

既有问题不处理（避免扩散）：`P0AmountStart261112` 分支标签写“五个验收流程”但白名单仅 B/C 两个 flowCode，属既有文案，本次不动。

## 3. 验收用例

前置：申请人本人会话；草稿出库单（`review_state='draft'`）+ 明细，金额 = 数量合计×100 元；审批人由发起 API 注入：一审 `Uscubjwi`、二审 `Uuxbgvbt`。

| 用例 | flowCode | 数量合计 | 金额 | 动作 | 可观察预期 |
|---|---|---|---|---|---|
| A1 变更生效 | P0B | 60 | 6,000 | 一审同意 | **无** `SECOND` 待办；实例 `flowState='C'`；`review_state: pending→approved`；提交响应 `updatedRows=1` |
| A2 上沿 | P0B | 105 | 10,500 | 一审同意→二审同意 | 一审后实例仍运行、产生 `SECOND` 待办（Uuxbgvbt）；二审同意后 `C`、`approved` |
| A3 边界 | P0B | 100 | 10,000 | 一审同意 | 严格大于不成立：直接结束、无二审（可观察项同 A1） |
| A4 下沿回归 | P0B | 40 | 4,000 | 一审同意 | 直接结束（原行为不变） |
| A5 拒绝路径 | P0B | 60 | 6,000 | 一审不同意 | 按 `reject:"end"` 终止；verify_approval F 路径通过；业务回写断言见 §5-4 |
| C1 C 不回归 | P0C | 60 | 6,000 | 同意×2 | 仍触发 `SECOND`（6,000 > 5,000）；两审后 `C`、`approved` |

可选补充：C 流程 50 数量（5,000 边界，直接结束）。

**每用例步骤**：
1. `POST /acceptance/p0-amount/start`，body `{ requestId, flowCode, unitCode }`；记录 `flowInstId`、`requestAmount`；DB 前值 `draft → pending`。
2. 办理人打开 `mw0j2zmphu67ta`（params：`flowInstId/nodeInstId/userCode`），选择审批结果提交（走 `gateway-1793691843171`）。
3. 终态后 `GET /acceptance/approval-macro/requests?fromDate&toDate` 复核 `reviewState`。
4. 对每个实际办理节点（APPROVE/SECOND）调用 `mcp__locode_flow__verify_approval`，`expected`：`flowCode`、preview 实读 `flowVersion`（B 用新版本、C 用 v1）、`nodeCode`、`approvalResult`（agree/reject）、`reviewerUserCode`（Uscubjwi/Uuxbgvbt）、`applicantUserCode`、`recordKey=requestId`、`business={resourceId:"TestOnt01:H2", tableId:"_B7-adZPSvm9Nx5CBgx0Zw", keyProperty/stateProperty 以表元数据实读为准, terminalState:"approved"}`。

清理：登记全部 `requestId/flowInstId`，验收后按授权清理或复位草稿。

## 4. 核对证据

| 层 | 证据 | 判定 |
|---|---|---|
| 定义编辑 | B 流程保存回读：`above.transCondition` 为新值，diff 仅 1 处 | 与需求一致 |
| 发布 | preview 实读 `flowVersion ≥ 2`；发布摘要新 SHA-256 | 版本冻结进 expected |
| 邻接不变 | C 流程 hash 仍 `543b91f1…`（v1）；page/两 api hash 不变 | 仅 B 被改 |
| 运行时 | 各用例 `flowInstId/nodeInstId`、提交响应、`P2_PURPOSE_REQUEST` 前后值、待办列表、查询接口返回 | A1/A3/A4 无二审待办；A2/C1 有 |
| 验证器 | verify_approval 逐用例通过（原生身份/记录/业务终态一致） | 与原生回读一致 |

## 5. 待核实（材料不能确定）

1. 工区内是否另有工件引用 `5000`（仅提供 6 件工件）：发布前全局检索 `5000` 与 `P0BReview261112`，确认无第二处阈值。
2. `P2_PURPOSE_REQUEST` 原生 `keyProperty/stateProperty/resourceId`：SQL 显示列为 `request_id/review_state`，仍需实读表元数据后填入 verify_approval。
3. 在途实例语义：B v2 发布后，已按 v1 发起的实例按哪个版本继续执行不确定；建议发布前清空验收环境在途实例，否则记录并接受其按原语义办结。
4. A5 业务回写：`clsxjo` 的 WHERE 限定 `flowState='C'`，拒绝即终止时 `flowState` 实际取值材料无法确定；本次仅要求拒绝路由与 F 路径不回归，`review_state` 断言以变更前同数据基线观测为准。
5. `unitCode` 取值来源材料未给样例；验收使用租户内有效单元代码即可。

## 6. 回退

将 `P0BReview261112` 的 `above.transCondition` 还原为 `"requestAmount > 5000"` 并重新发布（或按运行时能力回退到 v1），重跑 A1 确认 6,000 元恢复触发二审。