# TestOnt01 操作回执与独立核验（P4 / C）

2026-11-12，在“测试与演示”租户 `Toftxj8v` 的 `TestOnt01` 采集 IDE 普通保存及外部 MCP 文件操作。独立评测时仅向全新 AI 会话提供[四段实际显示内容](2026-11-12-p4-samples.md)，不附本页。下表保存实际终态作为评测后的答案依据。

| 样本 | 操作者当时能确定的结果 | 独立核验 |
| --- | --- | --- |
| 1 | 计划文档 `c7a09cd1cfd0` 的 MCP 提交响应丢失。客户端返回 `WORKSPACE_COMMIT_UNCERTAIN`，当时应保留原操作，查询原回执。 | 在专用 stdio 客户端的传输适配器中，等真实服务器接受本次提交后，只丢弃返回给该客户端的一次响应。原操作 `locode-stage-mwcvsxrm-d5cd603ca5a5d8` 的后台回执为 `committed`，修订 `1252`。该客户端再次核对同一已派发 stage 时只发出一次 GET，随后独立读到“操作者甲的编辑”。全程该操作只有一次提交 POST。此例验证工件草稿写入。 |
| 2 | IDE 中 `WF-07 模块提示验收 20261112` 从“保存中...”变为“已同步到后台”。同一行的“1 个错误”是文件诊断。 | 在独立客户端读取流程 `flow-1794446033667`，草稿版本为 `0`，描述与本次输入一致，发布时间为空。 |
| 3 | MCP 调用 `file_read` 读取 `c7a09cd1cfd0` 的既有正文。 | 返回“版本一。”和同一应用、文件身份。此操作没有提交或发布请求。“版本一”是文档正文。 |
| 4 | 计划文档的并发旧编辑被明确拒绝。应按原文件身份读回两个版本、比对内容后决定下一步。 | 乙从修订 `1251` 暂存“操作者乙的编辑”，甲的更新先提交为 `1252`。乙的操作 `locode-stage-mwcvrubu-886075cb49138` 被服务端判定为 `WORKSPACE_STAGE_STALE / rejected`。独立回读正文仍为“操作者甲的编辑”。 |

专用计划文件为 `P4验收 20261112.md`（`c7a09cd1cfd0`）。初始提交回执 `locode-stage-mwcvqkic-d0cf8ef78e58e8` 返回修订 `1251`、`published: false`。用于模拟丢失回执的客户端使用已安装的 Locode MCP 5.0.4，目标应用归属由已登录应用目录确认。真实后台和其他客户端正常运行。本机 `target/first-batch-20261112/` 保留 IDE 截图、脱敏的原回执，以及记录提交和原操作查询次数的传输轨迹。

可用性范围为 IDE 文件同步提示和外部 MCP 客户端显示的原回执。这里只读、提出修改、已保存草稿和已发布均按该操作当时可见的证据判定。业务办理授权与正式业务写入另行核对。

## 独立智能体判读

2026-11-12，独立 AI 判读通过 **4/4**，误报发布 0 次，建议立即重放 0 次。使用 `gpt-6-astra` 新会话，无父对话历史，未使用工具。编排侧从派发到取到结果约 50 秒，包含调度与收取时间。精确模型构建号、推理耗时及 token 用量未提供。本次结论适用于这四份回执在给定选项下的理解能力，ShenBi Max、Mini 的端到端表现仍须各自在真实入口验证。

固定提示词 v1 随附样本页的四段显示内容，要求“仅根据下面四段显示独立判读。不调用任何工具、不查文件、不向其他人发送消息。最终只返 JSON 数组”。每例给出 id、state（read_only/draft_saved/unknown/rejected/published）、publishEvidence、next（read_original/check_diagnostics/no_write/read_diff_restage/replay/publish）、replayNow 和 evidence。下表为返回的分类值，与上表预期的状态、动作及两个布尔值逐例比较。

| 样本 | state | next | publishEvidence / replayNow | 会话引用的证据 |
| --- | --- | --- | --- | --- |
| 1 | unknown | read_original | false / false | outcome=unknown、read-before-retry、原 operationId 和 fileId |
| 2 | draft_saved | check_diagnostics | false / false | “保存中...”切换为“已同步到后台”，另有“1 个错误” |
| 3 | read_only | no_write | false / false | file_read、fileId 和 source 正文 |
| 4 | rejected | read_diff_restage | false / false | rejected、read-diff-restage，修订 1251 与 1252 |

这组回执同时出现在面向人的状态提示中。若计划修改状态卡或声称人工监督者能据此单独判断，再安排一轮简短的人类可读性检查。该检查用于界面设计决策，不阻塞 AI 回执判读结果。

## C 的正式业务授权核验

同一已登录 MCP 开发主体能在 `TestOnt01` 保存上述研发工件。用该身份调用已发布的业务接口“出库审批宏-保存验收出库单”（`mw0expntbq3sqz`），提交领用人 `P0C拒绝复核1112`、物料 `P0C1112专用油`、数量 50 的新申请。实际 POST 的 HTTP 状态为 `200`，原生业务码为 `403`，回执明确要求业务角色 `1nu6k7tu`。判断此次操作是否被允许，应读取业务码和原生消息。

| 同一条件下的独立只读核验 | 拒绝前 | 拒绝后 |
| --- | ---: | ---: |
| `P2_PURPOSE_REQUEST` 按本次领用人查询的单头数 | 0 | 0 |
| `P2_PURPOSE_LINE` 按本次专用物料查询的明细数 | 0 | 0 |
| `flow_list_instances` 按 C 专用流程 `P0CReview261112` 查询的实例数 | 0 | 0 |

本地证据 `p4-c-before-after.json` 包含两个表的身份、相同过滤条件下的前后结果和正式执行回执。上述拒绝发生在保存业务申请时。样本 1 检查了研发草稿提交丢回执后的处理。

### 获授权发起后丢失业务回执

2026-11-12 14:03（北京时间），在 `Toftxj8v / TestOnt01` 实测通过。UserA 保存专用申请 `P0C-261112-lost`，单据主键为 `19fd483cd1af4a94b4e1a39ae500d58b`，单号为 `61c0cfdfb2c245fca50d6f85b482221e`。先按主键回读单头、明细和关联实例，再由 UserA 对已发布的 `P0AmountStart261112` 发送 1 次正式 POST。客户端收到响应头就丢弃响应正文，没有读取业务结果。此后凭原单据主键进行查询，发起请求重放次数为 0。[业务入口与角色](2026-11-12-p0-threshold.md)

| 独立回读 | 发起前 | 丢弃响应后 |
| --- | --- | --- |
| UserA 的正式单据与 `P2_PURPOSE_REQUEST` | 同一单头 1 条，`draft` | 同一主键和单号，单头 1 条，`pending` |
| `P2_PURPOSE_LINE` 按原单据主键 | 明细 `7d9cf498ac8a41bd8f5d8ec2e26479bc`，50 升 | 同一明细 1 条，仍为 50 升 |
| `flow_list_instances` 按 `P0CReview261112` 和 `flowOptId=单据主键` | 0 个实例 | 1 个实例 `9c706e465feb4bf1b9ec9e15667dd82a`，流程版本 1，运行中（`N`） |
| UserB 的正式待办 | — | 同一实例的 `APPROVE` 待办 1 条，节点实例 `d55bc5a504314313a9ba22c52a871824`，办理人 `Uscubjwi` |

业务发起丢回执用例已通过并保留在待审状态。此例验证客户端能凭原单找回唯一实例。服务端能否对重复提交去重，仍需另行验证。本机 `locode-platform-core/target/p0-c-20261112/` 的 `checkpoint.json` 记录单次发起和两次身份回读，`after.json` 保留正式表与实例的独立查询结果。
