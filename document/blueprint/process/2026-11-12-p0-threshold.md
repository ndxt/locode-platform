# P0 B 验收：在已有出库审批中调高二审阈值

2026-11-12，在「测试与演示」租户 `Toftxj8v` 的 `TestOnt01`，普通业务账号通过本机 `testLogin` 完成三笔实际审批。9,999 元和 10,000 元由 UserB 一审办结；10,001 元须由 UserD 二审办结。三笔在正式主表均为 `approved`，每张单据仅有一个第 2 版实例。

## 业务口径与样本

现有出库申请已经有正式保存、待办、审批办理和按申请人查询单据的接口。现有明细保存数量（升），没有单价或金额字段。本次内部样本约定单价为每升 100 元，发起接口按申请人的已存明细计算合计金额并写入流程实例变量 `requestAmount`。该单价限于本次验收，未修改业务表或控制表。[同题验收条件](../Description/direction.md#第一轮同题脚本) · [原出库办理记录](../../workflow/process/2026-11-03-approval-macro-ui-acceptance.md)

原应用中没有可以直接改阈值的金额审批流程。本次在公共模块单独准备两份同规则基线，B 和 C 都在第 1 版使用「大于 5,000 元需二审」，连同发起接口在工作区修订 `1253` 提交。该基线由本次测试准备，未采集客户原流程、原做法或客户人工制作样本。办理页、保存、待办、审批处理和单据查询沿用项目现有工件。

| 对象 | 标识 | 独立核对结果 |
| --- | --- | --- |
| B 流程 | `P0BReview261112` | 第 1 版发布摘要 `8f2efa7884ad3219eef43a6e84c5e2fda093ec5b1fb55781066cf44c1ae32210`；第 2 版 `01f9562d0fe20151367511bbc60c9b153bb919149205c4376ac4121ad9313735` |
| C 对照流程 | `P0CReview261112` | 保留第 1 版，发布摘要 `543b91f1246c74ca0e3c228e4f1b336fca0c05db96b768092303f6be36bb36ed`；修改 B 前后，C 编辑正文无差异 |
| 样本发起接口 | `P0AmountStart261112` | 发布摘要 `f91fb25597b064e9af4890f1335629a041233175b58d4c29532650342fe4d0a6`，修改 B 前后正文无差异 |
| 未选办理页 | `mw0j2zmphu67ta` | 发布摘要 `a28564b3b490e92306b4ea403267ed5d061a145e360eb123c2f69eef7fecd9d3`，修改 B 前后正文无差异 |

B、C 共用的新发起入口沿用原出库发起接口 `gateway-1793692506385` 的授权：TestOnt01 的「本体验收申请人」`Rt1nu6k7tu`，API 权限 `A`，数据范围 `all`。接口仍按当前登录人、单据主键及草稿状态查询，只允许这两个测试流程。授权操作 `locode-permission-stage-mwcw6bnz-bc558da9be7e28` 正常完成。再次读取角色权限，原有 25 项都在，第 26 项是新发起接口。人员角色成员关系未作调整。

## 实际改动和回执

读取 B 的第 1 版后，仅将分支 `above` 的 `transCondition` 从 `requestAmount > 5000` 改为 `requestAmount > 10000`。MCP 暂存并提交 `locode-stage-mwcvwa6k-d2594c3be5e3b8`，工作区修订 `1254` 只含 B。原生发布回执为 `published`、`flowVersion: 2`、`acknowledgment: observed`，草稿摘要与发布摘要一致。

独立回读的编辑正文仅 `/edges/2/properties/transCondition` 有异。人工文案样本「出库前核对领用部门」、节点位置、其他连线和办理页绑定均保留。服务器的工作区提交更新时间为 09:43:33，发布后回读的流程记录更新时间为 09:43:38，两条服务端记录相隔约 5 秒。此间未对阈值改动做人工纠正。尚无接单到三笔正式办结的总用时、独立接手耗时、模型用量或对照组工时。

## 三笔正式单据与独立回读

UserA 逐笔保存草稿、用已发布的测试接口发起，UserB 和 UserD 使用各自账号从本人待办办理。每次业务成功同时检查 HTTP 200 和业务码 0。随后按原单主键独立查询主表、明细和流程实例，再按实例号读节点图。

从回读的流程定义提取金额分支及两个出口，在本机调用与后台运行时相同的 `FlowRoutingServiceImpl.selectTransitions`。测试将两个实际出口作为 DAO 输入，把三个金额分别作为数值型单值流程变量传给 `FlowVariableTranslate`。两种出口返回顺序均得到下表结果，共 6 次断言通过。这项复核覆盖选线计算。对应的正式办理结果列在下表。[后台选线实现](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowRoutingServiceImpl.java)

| 数量 × 约定单价 | 新阈值下的预期办理 | 本机后台选线 | 正式单据与待办 |
| --- | --- | --- | --- |
| 99.99 升 × 100 = 9,999 元 | UserB 一审，直接办结 | `end` | 明细 99.99，B 办结，无二审节点实例 |
| 100.00 升 × 100 = 10,000 元 | UserB 一审，直接办结 | `end` | 明细 100，B 办结，无二审节点实例 |
| 100.01 升 × 100 = 10,001 元 | UserB 一审后单据仍为 pending，送 UserD 二审，随后办结 | `SECOND` | 明细 100.01，B 办毕后仍为 pending，D 办结 |

下列标识可在 TestOnt01 独立查回每笔单据和对应的审批历史。

| 金额（元） | 单据主键 | 单号 | 第 2 版流程实例 | 已实际办理 |
| --- | --- | --- | --- | --- |
| 9,999 | `b491558fc7294693aad75d6f7410bcd0` | `2063b039dd524a31af413a1cefe0e5dc` | `8c400ecf6c6140dfad5854fe4d8f84bb` | UserB 一审 |
| 10,000 | `8bde8b0a3a8c46b8b784dcf01dfed07b` | `527cbc1994164bc084d31c2df0d40a0d` | `b43a295713054e16ba0726fe2ef260ce` | UserB 一审 |
| 10,001 | `4bdbc9e00c334f59a7e2f375691a0100` | `5bb567c3eb43441eb9c5416783e55e72` | `3371ee1af09d43e48253977fb24fb2b1` | UserB 一审 → UserD 二审 |

三张单据均属申请人 UserA（`Urlk7ejo`），各有一行明细。正式实例状态均为 `C`。图中的实际一审节点办理人为 `Uscubjwi`；前两张的二审节点无实例号，第三张的二审节点实例由 `Uuxbgvbt` 办结。一审后第三张主表仍为 `pending`，二审回执写回一行。结束时两名审批人的待办均无这三张单。[办理与图谱合同](../../workflow/Description/testing.md)

第一次正式发起揭示测试接口误带互斥的查询深度和关系参数（业务码 800），修正后金额列别名又使条件分支无法选中（705）。每次均先按同一主键确认单据仍为草稿、关联实例为零，再修正并使用原单。修订 `1256` 对单头只读根对象，金额 SQL 用 `REQUEST_AMOUNT` 映射到 `requestAmount`，发布摘要 `4a5a69bdb40ace6d8e68292f7bd104edb93da726e9fa3426fc50f323f1779e5c`。两次修正均在测试 Gateway，B 流程仍为第 2 版。首单保存至末单回读约 4 分 25 秒，包含排错时间。此次未记录模型用量或人工对照工时。

初次样本发布成功后，实际业务调用才暴露上述问题。若后续在其他接口出现同类错误，可优先检查 Gateway 的静态校验能否在发布前指出互斥参数及金额别名。样本修复和成功发布记录各自保留，业务结论依据实际单据。

复验时为新样本使用独立取货人标记，先按标记检索。其他机器也可用相同的已发布 Gateway 复验。保存 `POST /dde/run/mw0expntbq3sqz` 后，由 UserA 以 `requestId` 和 `flowCode=P0BReview261112` 请求 `POST /dde/run/P0AmountStart261112`。UserB、UserD 在 `GET /dde/run/gateway-1793694803957` 选中对应实例和节点，向 `POST /dde/run/gateway-1793691843171` 提交该 `nodeInstId`、`approvalResult=agree` 和审批意见。UserA 按日期从 `GET /dde/run/mw0ezre73ev8mq` 回读单据。开发核验按同一 `requestId` 回读 `P2_PURPOSE_REQUEST`、`P2_PURPOSE_LINE`，按 `flowInstId` 回读第 2 版实例、审批节点和办理人。
