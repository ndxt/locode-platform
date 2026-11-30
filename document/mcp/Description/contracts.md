# 开发工具、提交与认证合同

所属领域为 MCP。本文记录当前工具合同，领域检索合同更新于 2026-11-25。[项目工具 Schema](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts) · [领域知识工具 Schema](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/specialtyTools.ts) · [共享包](../../../locode-www/vendor/claude-lib/packages/locode-mcp/README.md)

## 请求与结果

工具名、必填字段、最大值、effects和应用无关范围均取当前注册表，不从旧文档简称拼调用。CallTool按声明Schema校验后才进入handler；诊断给稳定错误码/字段路径、问题总数、截断标识与输入指纹，实际值沿用脱敏规则。

工具返回协议content/structuredContent及isError，内部HTTP还须核原生业务code；HTTP200可能是403/404/500业务错误。读失败/无权/未知与真实空结果分开；新建draft仅明确404认缺席，500/nullpointer不转成空base。读取完整内容、摘要、分页和LF/原字节hash分别声明。

file_search的moduleId精确筛选与query/docType求交集，实际分页计数一致；搜索成功不授予写权限。DB resource/schema/table/design/metadata身份不能互换，Long使用精确表示，不用JavaScript数值舍入后的ID执行。

ShenBi `gateway_run.body` 可省略；提供时统一是 JSON object，允许对象字段中嵌套数组，不接受 JSON 字符串、顶层数组/标量或 null。沿现有工具 Schema 校验，不自动解析字符串，不另读接口元数据实现重复参数校验。平台原生其它调用方式的 JSON 能力不变。

Gateway 响应声明非文本 MIME 或 `Content-Disposition: attachment` 时，成功附件按原始字节返回 `file:{fileName,mimeType,byteLength,sha256,encoding:"base64",base64}`，不经过文本解码，`data` 不再承载该附件。stdio 从 `structuredContent.result.file` 读取完整文件；嵌入式运行时从 `ToolResult.data.file` 读取，普通 `content` 只含元数据与 base64 位置。文件名只保留安全 basename，缺失或不可用时为 `download.bin`，不作为本地落盘路径。单次最多 1 MiB = 1048576 原始字节，实际流计数生效；超限取消读取，返回原 HTTP 状态与 `GATEWAY_RESPONSE_TOO_LARGE`，不返回部分文件，不自动重试或落盘。执行可能已完成，不能为补文件再次调用业务接口。

JSON/文本及未声明 MIME、附件头的响应保留既有 `data` 与空体语义。即使导出接口错误地保留二进制 MIME/附件头，JSON 业务错误仍按原业务码规则返回诊断，不附文件字节；成功 JSON 附件仍是文件。HTTP 错误保留原 HTTP/JSON 诊断，二进制错误体不回显为附件。验收须核对解码后的字节数和 SHA-256，并按文件格式检查内容；文件交付成功不等于业务结果通过。

## 生命周期

validate/diff用于正式候选及已选当前基线；stage只暂存审核范围，commit采用原生workspace/generation/CAS/稳定ID，返回实际状态、revision/identity和published事实。保存不自动发布，局部编辑保持无关内容与完整extProps/paramsSchema。

未知写入：首次POST前保存workspaceCommitPending。重建/再次调用仅GET原operation，核applicationId/operationId/transactionId；matched committed才收束，缺席/错配/403/暂时失败保持unknown且不POST。完成stage重放原回执；不能新stage/新ID/重跑业务补证。具体编排见[ShenBi契约](../../shenbi/Description/contracts.md)。

同应用的未知写保护错误提供原stageId及既有回执读取工具，凭据变化不再隐藏该引用；引用本身不授予权限，不披露原正文、认证指纹或凭据。artifact/file-operation的原commit仅在已派发原stage上读取原回执，原owner校验保留；artifact的显式核验/封闭入口仍限下述既有范围。不同应用的stage引用不返回，也不增加自动重试或恢复流程。

`artifact_resolve_uncertain` 复用原stage和原请求核对结果；显式修复授权下的 `confirmResolve:true` 只请求原生核验并封闭旧请求，不重发提交。支持范围限单个未发布新API或单份既有Markdown计划更新；服务器在原事务锁内复用完整历史及回执证明，并持久保存禁止迟到原请求的证明。仅严格匹配的原生证明才将stage收束为既有 `closed-not-committed`，不删历史或改冻结请求。计划核查使用当前服务器应用开发权限，凭证更新不改写历史认证指纹；其它写操作的owner校验不变。用户已经手改计划不影响旧操作收尾，此接口不核当前正文仍为旧版，也不写计划。响应丢失后只读原回执，证据不足时只暂缓该文件写入，不阻断无关任务。手工操作见[同步恢复](../../application/Description/sync-recovery.md#未确认计划写入的人工处理)。

菜单与角色权限分开：menu_commit不证明角色/API/data scope授权；原生权限快照、fingerprint、generation、CAS与未知回执恢复共同验证。不沿用早期深度级联非事务风险作为当前事实，现实现已替换。发布精确绑定当前合同/摘要，草稿/正式/物理执行状态分别表达。

`artifact_publish` 支持已保存的 `api/page/mobile/react-page/flow`。React 页面保留真实
`docType:"react-page"` 和原生 pageId，走现有 page 资源家族发布；预览读取已保存的 TSX、模块和
元数据并复用 React 项目校验，不改写草稿。默认预览只读，确认采用返回的精确原生 draftDigest 和
原项目 generation，由后台原子校验摘要。原生摘要覆盖完整页面、参数合同及默认值，不能以本地
TSX hash 替代。发布后独立读回状态，真实类型与已审摘要均匹配才算发布观察成功；已精确发布时
不重复写。响应或读回未知时保留原身份与意图，只读核对，不自动重放。发布观察不证明页面实际
渲染、参数预填或业务交互验收。

工具只读或写性质由合同决定，不以GET、名字或模型自报猜测。物理发布、元数据同步、数据写入、业务运行使用实际授权与原生确认合同；同步元数据不是只读检查。Skill 阅读记录不授予权限，也不作为执行许可。

## 项目 Git 与单文件版本

以下为公开 wire 名称；内部 `mcp__locode_project_version__*`、`mcp__locode_file_version__*` 由现有注册表转换，不另设别名。字段、支持类型和最大值仍以当前 tool Schema 为准。

| 工具 | 范围与结果 |
| --- | --- |
| `project_version_read` | 必填 `view`，可取 `status/config/history/releases/pending/operation`。`releases` 可用 `versionId` 查单个版本。`operation` 必须从 `operationId` 和原 `idempotencyKey` 中选一个。`config` 返回公开配置及 `hasCredential` |
| `project_version_save` | 默认预览后台已保存的全项目草稿及最新静态文件。确认时传 `confirmWrite:true` 和 `command`，在 development 形成 FULL 快照，可在 `command.note` 中填写说明 |
| `project_version_publish` | 预览时只需指定应用，返回冻结的正式快照计划和计数，包含最新静态文件。确认时传 `confirmWrite:true`，在原计划的 `command` 中填入 `idempotencyKey`、必填的 `versionLabel` 和可选的 `note`，服务端核验后创建 release 提交及 V 前缀 Tag |
| `file_version_read` | 必填 `view/kind/sourceId`。`view:history` 返回开发分支历史，`view:current` 返回后台已保存正文。`view:content` 还须提供 40 位小写十六进制 `commitId`，按清单读取该固定提交中匹配的对象 |
| `file_version_create` | 默认预览当前已保存对象与项目状态。确认时传 `kind/sourceId`、`confirmWrite:true`、预览的 `expectedGeneration` 及稳定 `idempotencyKey`，可选 `note`。该预览只读当前数据，没有冻结正文修订号。实际提交取同一项目代次下执行时后台已保存的正文 |
| `file_version_restore` | 必填 `kind/sourceId/commitId`。读取固定提交并保留当前目标身份、归属和目录，生成普通 artifact stage。用返回的 `stageId` 调用 `artifact_commit` 后才保存当前文件草稿 |

文件工具使用原生 `kind/sourceId` 定位对象。`kind` 为 `page/api/flow/document` 时，`sourceId` 分别为 `pageId/optApiId/flowCode/docId`。单文件恢复支持 `page`、`mobile`、`api`、`flow`、`requirement`、`plan`、`tableDesign`、`ontology`、`ontoCandidate`，不含 React TSX。外部编辑如需先保存新正文，再创建其 Git 版本，应先完成该正文的 `artifact_commit`。

项目保存和发布都从预览 `plan` 复制 `planId/fingerprint/expectedRevision/expectedGeneration/expectedHead/configRevision` 到 `command`，并添加稳定的 `idempotencyKey`。修订号是十进制字符串，`expectedHead` 保留原 SHA 或 null。计划过期或目标变化时须重新预览。

写入结果未知时保留原请求和幂等键，通过 `project_version_read` 查询原回执，不换键重复保存或发布。`state/phase/commitId/tagName/syncStatus` 分别反映实际进度，LOCAL_ONLY 与 REMOTE_VERIFIED 不能混称；noChange 也可能完成远程推送。文件恢复沿已有 artifact stage 的 CAS、generation 和未知提交处理，不新增恢复账本。

本组工具不开放 Git 配置写入、凭据输入、手动同步、force/reset/delete 或任意 Git 命令。平台按钮的刷新、服务器原操作核对和安全工作区重载也不等于 Git 保存或恢复，见[运行操作说明](../../application/Description/operations.md)。原生归档及文件边界见[项目交换](../../application/Description/workspace-exchange.md)与[归档合同](../../application/Description/archive-format.md)。

## Skills与API骨架

按任务需要读取 Locode/领域 Skills，实际工具按参数、权限、身份和版本执行，不要求已读 Skill 打卡。schema/resources 不是授权。浏览器`skill://`、stdio`locode://skills/`和skill_read消费同一bundle，省略reference分类导致404时按当前准确URI重新读，不恢复旧路径。

api skeleton接受已审create work_order，独立核应用/模块/workspace generation、目标缺席和依赖身份版本；Browser/stdio共用builder。输出nativeContextHash/workOrderHash/skeletonDigest和observed scope，authoringOnly=true/nativeSaved=false/businessLogic=pending。edit拒绝；骨架不读本地工作稿、不保存/stage/发布/执行业务，后续补图并按需要诊断，沿实际保存通道交付。

普通计划通过文件搜索/读取、既有 Markdown 保存及原生读回维护；不提供专用计划进度 review 或机器计划验收通道。领域 verification 只证明其实际对象、版本、检查和环境范围；进度文字、相邻成功或历史参数不能补造业务通过。具体工具和字段仍以当前注册表为准。

## 认证和配置

公开包doctor/serve是安装与诊断真源。LOCODE_AUTH_MODE为显式session或bearer；session使用x-auth-token，bearer使用Authorization，不能失败后静默降级。LOCODE_BASE_URL、LOCODE_API_PREFIX、LOCODE_AUTH_TOKEN及application/租户上下文按当前工厂与doctor校验。权限最终来自Java认证主体和应用/资源检查，不由客户端填写用户名/role或ToolSearch授予。

状态上报可配置LOCODE_MCP_STATUS_URL/TOKEN/SCOPE与CLIENT_NAME；它不改变工具认证。localFiles大文件模式使用显式LOCODE_MCP_LOCAL_ARTIFACT_ROOT，防路径逃逸/符号链接/大小越界，与artifacts的选择按tool Schema；状态scope、auth token和本地根不写文档实际值。

## 全局领域知识

外部项目开发与领域知识维护共用 `@locode2/mcp serve`。领域中心向导生成独立的 `locode-specialty` 连接，已有项目连接也可通过具名 PAT 委托获得领域权限。知识工具使用 `mcp__locode_domain_knowledge__*` 名称，MCP 服务向 8080 Java 主 API 请求 `GET /apis/specialty/capabilities` 获取权限，调用时再次核对。公开的 `search`、`facets` 和 `read` 查询已发行知识，无需选择项目或租户。[HTTP 与 MCP 合同](../../domain-knowledge/Description/domain-knowledge-design.md#6-http-与-mcp-合同)

研发中心内置的 ShenBi Max 与 Mini 通过同一公开接口执行 `search`、`read`，请求省略 Cookie 和令牌。项目整理使用普通工作区读取工具与会话附件。宿主工具 `submission_preview` 按稳定项号将建议或未成条说明保存到本轮项目草稿。开发人员在版本页申请对话框勾选提交，领域中心审核工作台逐项采纳并批量发布。[内置 ShenBi 合同](../../shenbi/Description/contracts.md#领域知识检索与版本投稿)

客户端通过同一 Java 服务读取公开知识。使用默认 API 前缀时，三个工具分别调用 `POST /apis/specialty/search`、`POST /apis/specialty/facets`、`POST /apis/specialty/read`。可在门户的「知识检索」页面按相同条件复核结果。

| 工具 | 输入及结果 |
| --- | --- |
| `search` | 按 `query` 检索每条知识最新公开正文的标题、别名、内容和来源，也可同时按行业、业务、来源地区、客户类型、知识类型、生成用途和业务日期筛选。`documentNumber` 精确匹配已引用来源的文号或标准号，加 `clause` 可定位该文件的条款。返回 `items`、精确总数 `total`、当前检索视图的发行批序 `watermark`、目录已确认的发行批序 `confirmedSeq`，有后续结果时返回 `nextCursor`。每项给出稳定 ID（`entry.entryId`）、本次命中的 `ref` 和 `contentHash`，以及标题、摘要、知识类型和标签。关键词命中可带 `matchReasons`。 |
| `facets` | 传 `{}` 获取当前公开条目的行业、业务、来源地区、知识类型、生成用途及三个客户维度的分类计数。 |
| `read` | 传入 `{"entryId":"条目ID"}` 精读最新公开正文、适用条件、例外及公开来源卡和锚点。使用本次读取返回的 `ref` 和 `contentHash` 核对编修基线。 |

`sourceRegion` 表示知识的来源地。传 `江苏省` 可以查到来源为该省或省内城市的条目，传 `江苏省/南京市` 则限定为南京市来源。具体的适用条件见条目正文和 `applicability`。客户维度可组合，例如查南京市国企案例传 `{"sourceRegion":"江苏省/南京市","customerType":"enterprise","customerOwnership":"state-owned"}`，还可按 `customerSize` 筛选。创建或修订候选时，在 `entry.customerContext` 中填写相应的客户分类。[公开条目字段及编码](../../domain-knowledge/Description/domain-knowledge-structure.md#2-公开条目的字段)

`search` 默认每页 100 项，每页最多 200 项。浅页可用 `offset`，其与 `limit` 之和最多为 10,000。读取下一页时保留原检索条件和页长，省略 `offset`，把上页返回的 `nextCursor` 填入请求字段 `cursor`。遇到失效游标（业务码 702）时，从首屏重新检索。`date` 或 `dateFrom`、`dateTo` 只筛选最新公开条目自身的适用期。需要追查改动原因时，可从网页详情打开 Git 变更记录。[检索与游标合同](../../domain-knowledge/Description/elasticsearch-index.md#6-影子建索引与换代)

具备发布权限的领域 Agent 使用 `release_publish_batch` 合批。请求为 `{operationId, items:[{candidateId, expectedRevision, contentHash}]}`，一次提交本次导入的全部待发行项，保留回读时的顺序。一项修订过期、无权处理或批内共用定义冲突时，整批不发布。成功响应为 `{releaseId, commit, items:[{candidateId, ref, contentHash}]}`。核对整批变更时，使用回执的 `commit` 打开知识仓主分支历史中的对应提交。各条目的来源和正文仍按稳定 ID 精读。若响应中断，仍按原操作号和原清单回查或重试。

具备编辑和发布委托的维护者可调用 `entry_source_region_publish`，提交 `entries[{ref,expectedHash}]`、`sourceRegion` 与 `operationId`，每批最多 100 条。成功后可按 `operation_read` 回读批次的后继版本、摘要和发行。

`candidate_list` 分页列出当前外部 Agent 获准处理的维护记录。传 `{"status":"draft","offset":0,"limit":30}` 可查第一页未发布草稿，省略状态则查全部。可选 `updatedFrom`、`updatedBefore` 为含起、不含止的 Unix 毫秒时间戳。返回 `items`、`total`、`offset`、`limit`，每次最多 200 条。用列表摘要中的 `candidateId` 调用 `candidate_read` 看该记录的快照。只有未发布草稿可以调用 `merge_preview`。若发布基准已更新，先按条目 ID 读取最新知识，调整或删除草稿。二期项目贡献审核另有申请流程。

发起写操作时，Agent 生成唯一的 `operationId` 并保存到调用记录。若返回中断，原操作者通过同一 MCP 渠道以该编号调用 `operation_read`。`release_publish_batch` 回执在完成后仍限原渠道查询。遇到 `status: "pending"` 时，先确认原请求已中断，再以原编号和完全相同的输入重试。收到 `result` 后核对发行结果。回读还校验原动作权限与材料许可。[回查写入结果](../../domain-knowledge/Description/operations.md#回查写入结果)

维护人员或受托 Agent 在创建候选前，先用 `search` 按业务问题、别名和适用范围查找相近条目，再按命中项的稳定 ID 用 `read` 比较最新正文，比较业务对象、触发条件、结论和来源。已有条目足以回答问题时复用其稳定 ID；覆盖清单可记录实际采用的版本。同一问题需要补充证据或修正结论时，沿用 `entryId`，以当前最新版本的 `ref` 作为 `baseRef` 起草后继版本。确有可独立引用的新问题时才新建条目，有细化、例外或引用关系时，在 `relations` 中关联相应固定版本。在整理清单中记录比对依据与去向。[领域知识成条标准](../../domain-knowledge/Description/authoring-standard.md) · [Locode Skill 整理指引](../../../locode-www/skills/locode-domain-knowledge-curation/references/authoring.md)

发行前重新检索，比较此次响应的 `watermark` 与 `confirmedSeq`。两者相等时，当前命中已覆盖该次响应时确认的全部发行批次；若前者较小，待索引追平后重查，或逐项核对未覆盖批次。遇到服务暂不可用（业务码 503）时稍后重试。完成此项检查后，精读相关条目的最新版本，同时核对本批尚未发布的候选。发现新增的同题知识或基线已更新时，重新判定复用、修订或新建，再用 `candidate_read` 和 `merge_preview` 核对实际差异与来源。由维护人员或受托 Agent 判断语义是否重复，Java 服务校验基线、候选修订及内容摘要。[一期运行与授权](../../domain-knowledge/Description/operations.md)

领域工作台通过现有令牌签发接口 `POST /sys/mcp/tokens` 申请 `scope: "locode:specialty"`。签发和调用时 Java 都复查令牌持有人当前是 `system` 租户的 `tenantOwner`、`tenantAdmin` 或 `resourceAdmin`。领域令牌可编修、删除未发布候选和直接发行，HTTP 访问范围限领域接口。原项目 PAT 可经显式 `tokenId` 委托获得领域编辑或发布权限。两种令牌都需遵守材料许可。发行使用 `candidateId`、`expectedRevision` 和 `contentHash`，写入结果未知时以原 `operationId` 查询回执。当前发布的条目可在工作台具名撤回。普通 `release_publish` 每次操作一个候选。多个已核准候选可合批并保留整批操作号。二期内置 ShenBi 的项目结项投稿须由 `system` 租户三类资源管理角色之一具名审核；该审核权限与领域 MCP 发布委托分别校验。[一期运行与授权](../../domain-knowledge/Description/operations.md)

原P1后端metadata/结构校验提案已经进入DDE/Flow/资源合同和工具，不再把全部旧未实施列表当新待办；剩余候选以[backlog](../backlog.md)核定。
