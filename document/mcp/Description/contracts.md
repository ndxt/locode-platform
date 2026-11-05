# 开发工具、提交与认证合同

所属领域：mcp。状态：当前合同。更新：2026-11-05。唯一Schema：[toolDefinitions](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts)及[包README](../../../locode-www/vendor/claude-lib/packages/locode-mcp/README.md)。

## 请求与结果

工具名、必填字段、最大值、effects和应用无关范围均取当前注册表，不从旧文档简称拼调用。CallTool按声明Schema校验后才进入handler；诊断给稳定错误码/字段路径、问题总数、截断标识与输入指纹，实际值沿用脱敏规则。

工具返回协议content/structuredContent及isError，内部HTTP还须核原生业务code；HTTP200可能是403/404/500业务错误。读失败/无权/未知与真实空结果分开；新建draft仅明确404认缺席，500/nullpointer不转成空base。读取完整内容、摘要、分页和LF/原字节hash分别声明。

file_search的moduleId精确筛选与query/docType求交集，实际分页计数一致；搜索成功不授予写权限。DB resource/schema/table/design/metadata身份不能互换，Long使用精确表示，不用JavaScript数值舍入后的ID执行。

ShenBi `gateway_run.body` 可省略；提供时统一是 JSON object，允许对象字段中嵌套数组，不接受 JSON 字符串、顶层数组/标量或 null。沿现有工具 Schema 校验，不自动解析字符串，不另读接口元数据实现重复参数校验。平台原生其它调用方式的 JSON 能力不变。

## 生命周期

validate/diff用于正式候选及已选当前基线；stage只暂存审核范围，commit采用原生workspace/generation/CAS/稳定ID，返回实际状态、revision/identity和published事实。保存不自动发布，局部编辑保持无关内容与完整extProps/paramsSchema。

未知写入：首次POST前保存workspaceCommitPending。重建/再次调用仅GET原operation，核applicationId/operationId/transactionId；matched committed才收束，缺席/错配/403/暂时失败保持unknown且不POST。完成stage重放原回执；不能新stage/新ID/重跑业务补证。具体编排见[ShenBi契约](../../shenbi/Description/contracts.md)。

同应用的未知写保护错误提供原stageId及既有回执读取工具，凭据变化不再隐藏该引用；引用本身不授予权限，不披露原正文、认证指纹或凭据。artifact/file-operation的原commit仅在已派发原stage上读取原回执，原owner校验保留；artifact的显式核验/封闭入口仍限下述既有范围。不同应用的stage引用不返回，也不增加自动重试或恢复流程。

`artifact_resolve_uncertain` 复用原stage和原请求核对结果；显式修复授权下的 `confirmResolve:true` 只请求原生核验并封闭旧请求，不重发提交。支持范围限单个未发布新API或单份既有Markdown计划更新；服务器在原事务锁内复用完整历史及回执证明，并持久保存禁止迟到原请求的证明。仅严格匹配的原生证明才将stage收束为既有 `closed-not-committed`，不删历史或改冻结请求。计划核查使用当前服务器应用开发权限，凭证更新不改写历史认证指纹；其它写操作的owner校验不变。用户已经手改计划不影响旧操作收尾，此接口不核当前正文仍为旧版，也不写计划。响应丢失后只读原回执，证据不足时只暂缓该文件写入，不阻断无关任务。手工操作见[同步恢复](../../application/Description/sync-recovery.md#未确认计划写入的人工处理)。

菜单与角色权限分开：menu_commit不证明角色/API/data scope授权；原生权限快照、fingerprint、generation、CAS与未知回执恢复共同验证。不沿用早期深度级联非事务风险作为当前事实，现实现已替换。发布精确绑定当前合同/摘要，草稿/正式/物理执行状态分别表达。

工具只读或写性质由合同决定，不以GET、名字或模型自报猜测。物理发布、元数据同步、数据写入、业务运行使用实际授权与原生确认合同；同步元数据不是只读检查。Skill 阅读记录不授予权限，也不作为执行许可。

## 项目 Git 与单文件版本

以下为公开 wire 名称；内部 `mcp__locode_project_version__*`、`mcp__locode_file_version__*` 由现有注册表转换，不另设别名。字段、支持类型和最大值仍以当前 tool Schema 为准。

| 工具 | 范围与结果 |
| --- | --- |
| `project_version_read` | 必填 `view`，可取 `status/config/history/releases/pending/operation`。`releases` 可用 `versionId` 查单个版本。`operation` 必须从 `operationId` 和原 `idempotencyKey` 中选一个。`config` 返回公开配置及 `hasCredential` |
| `project_version_save` | 默认预览后台已保存的全项目草稿。确认时传 `confirmWrite:true` 和 `command`，在 development 形成 FULL 快照，可在 `command.note` 中填写说明 |
| `project_version_publish` | 预览时传 `versionLabel` 和可选 `note`，确认时传 `confirmWrite:true` 和原计划 `command`。服务端沿用冻结的版本号与说明，归档现有发布来源并创建 release 提交及 V 前缀 Tag |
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

原P1后端metadata/结构校验提案已经进入DDE/Flow/资源合同和工具，不再把全部旧未实施列表当新待办；剩余候选以[backlog](../backlog.md)核定。
