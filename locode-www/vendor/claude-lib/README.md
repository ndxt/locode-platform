# Claude Code Agent Runtime Lib

用于 Claude Code 风格 Agent 循环的可嵌入 TypeScript 运行时。宿主应用提供模型、工作区、权限、存储、Agent 和 Skill 适配器；运行时则暴露面向会话的流式 API，可接入任意聊天 UI。

批次独立回读失败的适配器可返回结构化 `httpStatus` 和非负有限 `retryAfterMs`。
429 会暂停本轮回读扫描；账本持久保存不早于服务端 Retry-After 的下次截止时间，
重建会话不绕过退避。当前失败保留为 unknown，历史成功仅留档；明确暂停立即取消
模型重试等待。Locode HTTP 客户端保留此合同，不把限流回执转换为成功。

## 安装与构建

```powershell
pnpm install --no-frozen-lockfile
pnpm -r build
pnpm check
pnpm check:browser
pnpm test:exports
pnpm test
```

当前部分 `check` 和导出检查会重建共享依赖并清空旧产物。`pnpm check` 已将递归检查设为单包并发，
构建、导出检查与测试顺序执行，避免在另一进程读取依赖时清空 `dist`。

## Locode 集成严格检查

在宿主 `locode-www` 运行 `corepack pnpm --filter @shenbi/locode-shell type-check`。
该完整检查覆盖 IDE 源码、测试以及它们引用的本包源码，沿用宿主的 `strict`、
`exactOptionalPropertyTypes` 和 `noUncheckedIndexedAccess`。IDE 的生产构建保留同一检查门禁。
包自身的常规 `check` / `check:browser` / `build` 与这个集成检查分别运行和报告。
修复可选字段时按字段合同处理省略与显式清空；可变账本和 stage 的 `undefined` 槽位必须保留
已有对象键存在性、结构克隆与指纹语义。原生回读正文缺失仍返回实际结构校验诊断。

## 子代理预算与结果

Max/Mini 的角色目录与协调器使用同一预算解析；目录显示默认值，run/result 的 `budget` 记录实际值、默认值和显式覆盖。许可等待仍按原规则暂停执行计时，不把预算到限当作任务完成。

前台 Agent、后台通知、AgentList/AgentWait 共用有界预览，保留原状态、错误和文件活动；专用 API/Page 委派保留各自交付语义并附同一预览，不重复复制全文。被省略的结构字段可通过 AgentWait 的 `result_field` 从原结果续读，摘要和 JSON 文本统一按 Unicode 码点分页，不重新委派或新建存储。完整合同见 [子代理协议](packages/core/src/protocol/subagents.ts)；文件变化不证明原生保存或业务验收。

## 入口拆分

根入口保持 Node 兼容，继续导出本地文件系统相关默认实现：

```ts
import {
  createClaudeCodeAgentRuntime,
  createNodeWorkspaceAdapter,
} from '@local/claude-code-agent-runtime';
```

浏览器或其他非 Node 宿主应从 core/browser 入口导入，只提供协议、运行时和 browser-safe 默认实现；workspace、持久化、附件、WebFetch 等能力由宿主通过 adapter/service 注入：

```ts
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser';
```

Node 专用能力也可以显式从 `@local/claude-code-agent-runtime/node` 导入。`package.json` 的 exports 为根入口提供了 `browser` condition，浏览器 bundler 误用根入口时会优先落到 browser-safe 产物；但浏览器宿主仍应显式导入 `@local/claude-code-agent-runtime/browser` 或 `@local/claude-code-agent-runtime/core`，不要从根入口依赖 Node 默认实现。`npm run check:browser` 会验证 `core` / `browser` 入口在无 Node types 的 TypeScript 配置下可导入并运行最小 smoke。

### API 稳定性

推荐稳定入口：

- `@local/claude-code-agent-runtime/browser`：浏览器宿主首选入口。只导出 browser-safe 的运行时、协议类型、模型/权限/内存存储适配器、workspace 协议和工具扩展类型，不导出 Node workspace、本地存储或文件系统 provider。
- `@local/claude-code-agent-runtime/core`：与 browser 入口同属 browser-safe 层，适合非浏览器但也不希望绑定 Node 文件系统的宿主。
- `@local/claude-code-agent-runtime/node`：Node convenience layer，包含 `createNodeWorkspaceAdapter`、`createLocalStorageAdapter`、文件系统 Agents/Skills provider，以及按需加载的附件、memory、WebFetch Node 实现。
- 根入口 `@local/claude-code-agent-runtime`：保持 Node 兼容，等价于 Node convenience layer；浏览器代码不要依赖根入口。

### IDE 模型连接重试

`createProxyModelAdapter({ networkRetryPolicy: 'continuous-5-10-20' })` 在同一模型请求尚未输出文本、
思考、工具调用或 WebSearch 内容时，对临时网络错误依次等待 5 秒、10 秒、之后每次 20 秒重试。
`message_start` 与调度状态不算内容；失败握手不产生重复的空助手消息。调度事件用
`retryReason: 'network'`、稳定的 `requestId`、从 1 开始的 `attempt` 与绝对时间 `retryAt` 表达等待，
重试发出前为 `resumed`；原请求的 AbortSignal 立即停止等待与请求，不另发用户消息或重放工具。

该策略由 ShenBi IDE 的 Max/Mini 共享宿主启用，普通和计划会话一致。上游关闭叠加的有限网络重试，
429/Retry-After 保持原有限调度策略；认证、协议解析与业务错误不进入连续重试。已出现语义内容的
流中断保持 incomplete/error 终态。其他调用者不传此选项时保持原策略。子 Agent 的既有执行时限仍生效。

模型服务返回 HTTP 错误时，OpenAI 与 Anthropic 适配器会在错误消息中保留 JSON 错误码和
限长、脱敏后的原因，例如 `HTTP 401. [api_key_expired] This API key has expired.`。
同一摘要用于界面、代理回传和服务端 Trace；仍保留 `http_401` 等分类及原重试规则。
已配置凭证、URL 敏感参数、路径和回显 JSON 正文会被清除，不传递原始错误响应体。
非 JSON、HTML 或超过 65,536 字符上限的响应仅显示 HTTP 状态。

### 上下文来源观测（Claude / Max 引擎）

`context_usage.breakdown` 仍是实际出站投影的六类估算：system、tool schema、message、tool
result、reasoning、image。`sourceBreakdown` 进一步分摊 message + tool result 两类，含
`skillEntryTokens`、`skillReferenceTokens`、`toolResultTokens`、`historyTokens` 和
`unattributedTokens`；五项之和等于这两个父桶，不能再加到原总量。它们是估算分摊，不是
供应商逐来源计费或实测 token。

来源只来自宿主标记及已成功读取的 `skill://.../references/...`，不从正文猜测。工具结果只
计入实际投影的内容；合并的外壳、缺少来源的自定义投影等归未归因。来源标记不进入提供方请求，
观测事件不新增正文、资源路径或凭据。系统/工具 schema 等仍使用原六桶，压缩阈值和计数调用不变。

同一个 modelRequestId 的估算事件与后续 provider usage 更新应合并，不能累加成两个请求。
Pi 引擎有独立测量链，尚未接入这项来源统计；旧记录没有来源字段时是未采集，不代表零。

### MCP 资源正文去重（Claude / Max 引擎）

资源发现 `ListMcpResources` 默认每页 25 项，`limit` 最多 100；可用 `uriPrefix` 精确前缀、
`query` 忽略大小写的全部关键词筛选 URI/name/description。返回当前 server 范围的完整 `total`、
`matchedTotal`、`offset/limit/hasMore/nextOffset` 和当页 URI/name/server/mimeType；描述参与搜索，
不随目录自动加载。翻页须保留筛选条件；已知 URI 可直接 `ReadMcpResource`，无需先列目录。
每次重新枚举并按稳定身份排序；目录在翻页期间发生变化时应重新查询，这不是冻结快照。
该限制作用于模型工具返回及 metadata；适配器仍读取完整目录，不宣称减少网络或宿主内存用量。

`ReadMcpResource` 每次真实读取。运行时只在当前模型请求的完整相邻工具组中，对相同URI/server且
成功、完整、相同的字符串正文使用短确认；存储仍保留原预算后的结果。正文更新、错误、裁剪、
参数不同或压缩后前文缺失时重新提供正文，不依据“本run曾经读过”跳过执行。
上下文估算与实际出站使用同一投影；这不减少读取IO、不替代权限或distinct资源预算。
对象资源和Pi的ReadSkillResource不在该规则范围内。

### 持久化批量任务（共享账本，Claude / Pi 引擎）

需要持久记录选定目标时，可通过 `TodoWrite.batch` 登记：

```json
{
  "batch": {
    "id": "describe-contracts",
    "objective": "补齐全部接口描述",
    "targets": ["/workspace/a.api.json", "/workspace/b.api.json"]
  }
}
```

按当前委托处理依赖就绪的目标。`updates` 按 `path` 更新，`status: "in_progress"` 表示开始处理；
核对实际实现后登记 `checks`（JSON Pointer 的 `equals` 或文本 `contains`），保存后用
`status: "verify"` 显式请求宿主回读。普通 todos 无需登记批次；账本状态不控制工具执行、
会话启动或当前任务结束，也不能代替业务验收。
目标集合只追加，不会因为一次更新遗漏目标而缩小。
后续阶段可以登记不同的稳定 batch ID；`scopes` 保留各阶段范围，旧目标的状态、约束、预期内容和
回读证据继续保留。显式操作账本时，会核对阶段 ID、活跃目标说明及阶段目标并集与完整清单的一致性；
不再推断或迁移缺少 `scopes` 的旧格式。不一致时明确报错并保留原存储快照，不重置或覆盖进度。
活跃阶段优先提示，不会缩小总范围。该检查不能代替需求到目标清单的完整性验收。
需求、目标与完成条件来自当前用户委托和实际材料；普通 Markdown 计划不解析为机器要求或分配表。
按当前工作使用真实目标 checks/dependencies，已有历史记录保留为事实，不控制无关的新请求。
跨成果等值检查使用 `equalsFrom:{target,pointer,source}`，目标必须在 `dependencies` 登记。
`source` 默认 actual，identity 选择宿主回读的真实身份字段。缺省不等于 null/false/0，双方缺失不算相等；
仅使用本轮验证通过的上游值，不复用历史正文。宿主身份与内容共同计算版本，身份替换需要重新审阅。
常驻上下文不携带这些字段正文，存储快照保留谓词、真实身份和上游版本；不同资源的读取不构成原子快照。
`updates.dependencies` 追加已登记的上游路径或原生资源 URI，拒绝循环、自依赖和悬空身份。
复核按依赖顺序进行，并保存上游内容指纹；版本改变、证据不可用或未决疑点只重新打开相关依赖闭包，
历史成功保留但不能复用为当前完成。显式核验下游会先回读其祖先，每个身份本轮最多一次；
等待依赖或需要决策的目标保留原记录，不影响其他工作。
运行中的 `completionScope` 明确顶层计数只对应本次send已选择目标；可选 `ledger` 单列包含本次的历史账本总计，
不表示全部历史重新核验，也不推断整份Markdown计划完成。独立账本摘要则明确是已登记目标范围。
`remaining` 排除blocked，用户报告的未完成项包含blocked；上下文只带相关计数与少量待办/疑点。正文预览有截断标记，约束仅报数量，
不会把冻结内容或历史成功证据反复注入。`TodoWrite.list` 按 `kind: targets/scopes` 分页，默认 25；
目标支持 `scopeId`、`status` 筛选，返回完整及匹配分母和 `nextOffset`。分页是当前视图，状态变化后应从
首页重新核对。用 `inspect` 读取一个目标的完整约束/预期内容/审计；list/inspect 与更新互斥。
`verify` 同步返回 `requestedVerification`，逐项列出本次请求目标的状态、回读与重试时间，
即使目标不在 `nextBatch` 前三项中也不会省略。退避的读取不会在后台排队；旧 `checkedAt`
仅是历史证据，须遵守批次与目标的重试时间，不能把工具成功当作验收通过。
增量核验先排除冷却中或仍无宿主验证器的目标，再选择最多三项；尚未核验和较旧证据优先。
`nextBatch` 不推荐冷却中的读取，`deferredVerification` 保留等待数量与最早重试时点；
完整 `total/remaining` 仍包含这些目标。全局限流也约束显式核验，未开始的实现工作仍可显示。
这是验证调度及反馈治理，不是对任意重复工具调用的完整反循环检测。
`checks` 默认追加。写错指针、类型或字面值时，先 `inspect` 并核对实际结构，再通过
`updates.reviseChecks: [{previous: <原检查>, replacement: <修正检查>}]` 和必填 `reason`
逐条修订；旧检查及原因保存在 `checkRevisions`，不会清空其他约束、目标或冻结内容。
不存在的原检查会拒绝整次更新。修订后仍须 `status: "verify"` 请求正常后台回读与校验，
不能用改批次 ID、删除目标或改验收条件掩盖实际内容缺失。
`TodoWrite.allocateDatabase` 仅由根 Agent 修正一个未保存 `.db.json` 加三个同资源 pending DB
层规划项。宿主两次只读确认真实 draft/metadata ID、resource 和 tableName，完整账本 fingerprint
CAS 后原子绑定三层 URI。已有同一真实层可合并，冻结 expected、checks、依赖和历史证据均保留；
规划项、原有真实项、范围映射和计数变化记入 `databaseAllocations`。冲突身份/意图/检查、歧义引用、
循环依赖整批拒绝。全部受影响证据必须正常重新核验，不创建/发布
业务资源，不复制 actual 为 expected，不赋予完成；详见活动 `locode-db` validation-rules 合同。
`concern` 单独记录语义疑点，不妨碍当前描述任务和其他目标；`blocked` 必须写明 `reason`，
在最终报告中仍计为未完成。不要为解决描述中的疑点而修改业务逻辑。

显式请求复核后，只有已登记约束、实际回读与预期内容匹配、结构校验和全部约束通过，
才把该目标的账本状态标记为完成。普通 todos 的 `completed` 不算完成证据。
模型正常结束不会因账本未完成而被强制续跑或合成 `task_verified` / `needs_decision` 终态。
已登记约束与结构校验也不能证明 SQL／脚本的全部业务语义。

普通进度更新和技术存储不停止运行。持续完成当前委托的就绪工作，不固定每批目标数，
不在每个文件或诊断次数后结束当前轮。实际用户停止、许可等待与运行限制仍有效。

执行账本的存储快照通过现有 `StorageAdapter.writeAgentMetadata/readAgentMetadata` 独立保存，键为
`batch-progress-<sessionId>`，包含范围、逐项证据、预期内容和疑点，不依赖聊天摘要。
该快照是内部持久化，不是模型可调用的暂停命令，不要求用户因保存快照而再次继续。
仅当该storage最近成功owner仍是同一SID和账本对象、原始结构未变时省去重复快照写入；
归属切换、失败、重叠写及恢复竞态不能沿用旧快照。
普通 todos 不复制完整账本；`Write/Edit` 不自动生成账本意图、触发核验或更新完成状态。
只有显式账本操作才读取、更新和持久保存这份记录；损坏记录的错误局限于该操作，
普通聊天和其他会话仍可恢复，原存储值不会被自动重置或覆盖。
宿主可用 `taskVerification.intentNormalizer` 提供纯、幂等的预期内容投影；显式核验时，
已存意图使用该投影，不读取实际保存内容来替换意图。旧意图的形状纠正保存在
`intentNormalizations`，含原值、规范化值、规则身份和时点；仍须正常回读与全部约束通过。
Locode 本体意图包装为 `definition`，只剔除后台管理的版本和审批字段，保留全部业务字段。
若压缩后需要恢复遗漏字段，可用 `TodoWrite.inspect` 读取单个目标的预期快照，避免重新载入整个目录。
用同一 `sessionId` 和 `resume: true` 重建会话后，按当前请求继续工作；账本仅在显式请求时读取或核验。
保存结果不明时不会自动重放写入。浏览器关闭或 HMR 之后不在后台自行发起新的模型请求。
HTTP 402、取消等中断保留存储快照；暂时性模型请求失败沿用现有模型适配器的重试策略。

宿主关闭运行时之前须等待 `session.dispose()`；它中断当前请求、关闭暂停在事件上的
流迭代器，并等待已启动的宿主操作及内层清理完成，最后 flush trace。重复 dispose
共享同一个完成 Promise。消费者提前 return 也会关闭所拥有的模型和工具迭代器；
已启动的模型和运行各记录一次终态，尚未启动的模型不会生成调用或 usage。
已经确定的工具结果先记录原生终态再交给 UI；未决写入不伪造失败或已保存，不能靠
取消跳过仍在执行的 I/O。浏览器 trace recorder 的重复 close 同样等待当前排空和
flush 完成，宿主随后才能关闭存储。该清理只处理当前活动流，不补写历史运行终态。

同一 runtime 内相同 `sessionId` 的创建请求按身份串行执行：先等待旧会话的活动流、
宿主操作及 trace flush 完成，再读取恢复状态并替换会话；不同身份的创建仍可并发。
`runtime.dispose()` 缓存同一清理 Promise，等待已接纳的创建请求和全部归属会话完成
清理后才返回。清理开始后拒绝新建会话，创建中途遇到清理也不能返回可用的新会话。
任一会话清理失败仍会尝试其他会话的清理，并向调用方保留失败。

推理请求复用相同入参、版本和完整内容的重复Read/MCP文件读取正文，保留当前调用的
身份/版本/完整计数及正文引用；原始工具结果和审计transcript不改。部分、截断、错误结果、
内容/版本变化及未知工具或写入后的回读保留全文；删除旧历史后留下的实际结果重新提供
全文。它只减少重复上下文，不缓存执行、不代替新鲜验收、不改变Read/Edit写入前置条件。

宿主通过 `RuntimeTool.taskVerification` 提供只读的 `supports/prepare/read` 适配。
`read` 返回本地预期内容、真实已保存内容、结构校验结果及诊断；模型不能自行提交这些证据。
`TodoWrite` 的 `status: "verify"` 请求使用这些适配器回读；普通工具写入没有自动账本副作用。
Locode 已接入 API、PageSchema、移动页面和流程 JSON 工件，使用后台草稿回读与现有校验服务；
仅在明确需要核验整篇 Markdown 保存结果、并将该文档登记为目标时，比较完整本地文本与独立后台 `source`，约束使用空 JSON Pointer。
普通计划读取、局部编辑或进度维护不自动成为整篇账本验收任务；全文匹配也不代表业务语义验收。
不支持的类型显式记录为验证能力缺失的 blocked/unknown，仍计为未完成；宿主增加验证器后可重新复核，
不会自动解除用户登记的业务或权限阻塞。Max/Mini 共用显式核验合同。已登记目标完成也不能替代
当前用户委托范围核对；仅在本次明确委托包含后续阶段时继续，历史计划不自动扩大新请求。

### 重复工具调用退避（Claude / Pi）

两引擎使用同一个 `ToolLoopGuard`。规范化工具名、完整参数和结果后，三次相同失败或
五次相同的成功只读结果会使下一次同请求短暂退避 30 秒；退避明确返回未执行，不重放
缓存成功，也不完成任务。读取原结果仍保留，诊断只记录本轮加盐指纹、计数和时间。
只读判定来自宿主 `effects`，不凭名称或模型描述猜测。写操作、权限/交互类控制工具、
没有声明副作用的成功工具不按读取空转拦截；任何实际写入尝试（包括错误/结果不明）或
未知副作用工具执行都会解除读取退避，以允许独立回读。已有结果发生变化、冷却到期、
新一轮用户请求也允许再读，首次见到另一个结果不冒充变化。

只读工具的失败退避也随实际写入尝试失效：修正文档后可用同一路径重新验证；新的失败
从一次开始计数。此规则只依据宿主的只读副作用声明（含输入限定的只读预览），不把写入
失败、未知回执或未声明为只读的工具当成可重放的读取，不自动重试写操作。

证据按每次调用更新、空闲五分钟过期，最多 128 项；超大或不可可靠 JSON 规范化的值不
猜测等价。已经在途的并发调用不撤销。动态时间戳、跨参数/工具语义循环、模型无工具
空转及全局有效进展预算仍属其他治理项。宿主自己的验收回读不通过该工具退避路径。
旧 `ToolFailureGuard` 导出与实现名删除，没有兼容别名。

### 高级扩展点

- `ToolRegistry`、`RuntimeTool`、`ToolExecutionContext`、`ToolServices` 和 `createToolPool` 用于宿主插入或替换工具装配逻辑。它们是公开的 advanced API，但比基础 runtime/adapters 更靠近内部执行协议；升级时宿主需要关注 changelog。
- 工作区写工具默认由运行时自动获取短租约；需要先完成人工审批或内部契约校验的工具应声明 `effects.workspaceLease='manual'`，并仅在最终写入前通过 `ToolExecutionContext.acquireWorkspaceWriter(targets)` 获取、在产生流式事件前释放租约。
- `RuntimeServiceFactories`、`RuntimeAttachmentService`、`RuntimeMemoryService` 和 `RuntimeWebFetchService` 用于替换附件、memory、WebFetch 实现。浏览器宿主可以用这些接口接入自己的服务，但本库不会在浏览器入口内置 OPFS/IndexedDB/远程 workspace 实现。
- `createSkillToolDefinitionFromManifest`、`SKILL_TOOL_MANIFEST_SCHEMA`、`skillToolRuntimeName` 和 `SkillToolDefinition` 系列类型用于 Skill provider 解析声明式 Skill 工具。它们从 `./browser`、`./core` 和 `./node` 显式导出，可在 Node 或浏览器宿主中复用。
- 未从 `./browser` / `./core` / `./node` 显式导出的源码文件都视为内部实现，不应直接 import。

### 可选 Node 能力依赖

核心运行时没有必需的第三方 runtime dependencies。以下 Node-only 能力依赖声明为 optional peer dependencies，并且只在功能启用或处理对应文件类型时加载：

- `webFetch.enabled=true`：需要安装 `lru-cache` 和 `turndown`。
- 附件文档文本提取：`.docx` 需要 `mammoth`，`.doc` 需要 `word-extractor`，`.pdf` 需要 `pdf-parse`。

本仓库把这些包放在 `devDependencies` 中用于测试和构建。只使用 `./core` 或 `./browser` 的浏览器宿主不需要安装这些 Node-only 可选依赖。

### 浏览器宿主实现清单

浏览器入口只提供运行时协议和 browser-safe 默认实现，不提供文件系统、网络抓取缓存、附件解析或持久化工作区。宿主需要把这些能力接到自己的应用层。

最小必需项：

- `ModelAdapter`：把模型供应商的流式输出转换为 `ModelStreamEvent`。可使用 `createOpenAICompatibleModelAdapter`，也可以自己实现。浏览器中应由宿主决定 API key 放在前端、后端代理，还是用户本地配置。
- `WorkspaceAdapter`：唯一的文件读写入口。`Read`、`Write`、`Edit`、`Glob`、`Grep`、计划文件写入都会走它。浏览器宿主可以基于 OPFS、IndexedDB、内存文件表、远程 workspace API 或沙箱文件系统实现。
- `PermissionAdapter`：决定写入、进入/退出计划模式等敏感操作是立即允许、拒绝，还是返回 `ask` 交给 UI 再调用 `session.resolvePermission(...)`。
- `cwd` / `currentDirectory`：`createSession({ cwd })` 仍是兼容字段；浏览器宿主可以传虚拟路径，例如 `/workspace`。内部会优先使用 `currentDirectory ?? cwd`。

强烈推荐项：

- `StorageAdapter`：用于恢复会话、列出历史会话和保存 transcript。浏览器可先用 `createMemoryStorageAdapter()`，生产环境可换成 IndexedDB、远程存储或宿主状态管理。
- `WorkspaceAdapter.writeTextAtomic` 的并发判断：优先支持 `expectedVersion` 或 `expectedContentHash`，这样 `Edit` / `Write` 能可靠拒绝过期提交。`mtimeMs` 在浏览器里不是必需语义。
- `WorkspaceAdapter.isSamePath`：建议实现，用于计划模式判断“当前写入是否就是计划文件”。如果不实现，运行时只做简单路径规范化比较。

`WorkspaceAdapter` 方法语义：

- `cwd()`：返回宿主的当前虚拟工作区根路径。
- `resolvePath(path, cwd?)`：解析绝对路径或相对路径。路径规则、大小写敏感性、沙箱边界都由宿主决定。
- `stat(path)`：返回文件或目录元信息。`mtimeMs`、`mode` 可选；`version` 推荐。
- `readTextRange(path, { offsetLine, limitLines, maxBytes, signal })`：按行读取，供 `Read` 使用。行号从 1 开始。
- `readTextWithMetadata(path)`：完整读取文本和元数据，供 `Edit` / `Write` 的过期检查和 diff 生成使用。
- `writeTextAtomic(path, content, options)`：原子写入或等价的事务写入。需要尊重 `expectedVersion`、`expectedContentHash`、`expectedMtimeMs` 中宿主支持的字段。
- `listDir(path)`：列目录。当前默认工具较少直接使用，但这是 workspace 协议的一部分。
- `glob(pattern, options)`：返回匹配文件路径，供 `Glob` 使用。
- `grep(pattern, options)`：返回 `{ path, line, text }`，供 `Grep` 使用。
- `deleteFile(path)`：可选。当前默认工具不依赖删除能力。

可选扩展 adapter/provider：

- `AgentDefinitionProvider`：提供项目或宿主内置 agents。配置后 `Agent` 工具可以按 agent 定义筛选工具、模型和提示词。
- `SkillProvider`：配置后会注册 `Skill` 工具，用于按名称加载宿主提供的技能内容。
- `McpAdapter`：配置后会注册 `ListMcpResources` / `ReadMcpResource`。
- `LspAdapter`：配置后会注册 `LSP` 诊断和符号查询。
- `TelemetryAdapter`：接收运行时 debug/error/event。不是功能必需项。

可选 service factories：

- `RuntimeAttachmentService`：如果浏览器宿主要支持上传附件，应通过 `services.createAttachmentService` 注入自己的附件索引、文本提取和搜索实现。默认浏览器入口不会解析 PDF/DOC/DOCX。
- `RuntimeMemoryService`：如果需要 CLAUDE.md、项目规则或用户 memory，应通过 `services.createMemoryService` 注入。浏览器入口不会读取本地文件系统。
- `RuntimeWebFetchService`：如果要在浏览器中启用 `WebFetch`，应通过 `services.createWebFetchService` 提供 fetch、HTML 转 markdown、缓存和模型摘要逻辑。默认浏览器入口不会注册 WebFetch。

`RuntimeWebFetchService.applyPrompt` 的可选第四个参数 `sessionId` 标识调用工具的会话（包括子代理会话）；内置浏览器代理和 Node 实现将它传给摘要模型请求，供供应商保持会话路由。现有只接收三个参数的自定义实现仍兼容。

默认工具与启用条件：

- 默认 browser-safe 工具：`Read`、`Edit`、`Write`、`Glob`、`Grep`、`TodoWrite`、`Agent`。
- 计划模式默认启用时还会注册：`EnterPlanMode`、`ExitPlanMode`，并支持聊天输入 `/plan`、`/plan <prompt>`、`/plan off`。
- `Skill` 只有配置 `adapters.skills` 才注册。
- 目录型 Skill 声明的 `tools/*.tool.json` 不会在会话启动时暴露；模型先成功加载对应 Skill 后，这些声明式工具才会加入后续模型回合。
- `ListMcpResources` / `ReadMcpResource` 只有配置 `adapters.mcp` 才注册。
- `LSP` 只有配置 `adapters.lsp` 才注册。
- `ListAttachments` / `ReadAttachment` / `SearchAttachments` 只有 `attachments.enabled=true` 且提供附件 service 才注册。
- `WebFetch` 只有 `webFetch.enabled=true` 且提供 WebFetch service 才注册。

浏览器 UI 需要处理的关键事件：

- `session_init`：展示当前模型、权限模式、工具、agents、skills。
- `assistant_text_delta` / `thinking_delta`：渲染助手正文和可选推理内容。
- `tool_use_start` / `tool_result`：展示工具调用过程和结果。
- `file_read`、`file_edit_preview`、`file_edit_applied`、`file_write_applied`：展示文件读取、diff 预览和写入完成状态。
- `permission_request`：暂停等待用户确认。宿主应展示 `message`、`input`、`preview`；之后调用 `session.resolvePermission(requestId, decision)`。
- `permission_resolved`：展示确认结果。
- `subagent_start` / `subagent_event` / `subagent_result`：展示子 agent 进度。
- `runtime_error`：展示可恢复错误。
- `result`：一次 `session.send(...)` 的最终状态。

运行中的用户补充通过 `session.enqueueUserInput({clientMessageId,text,createdAt?,attachments?,metadata?})` 保存到本会话持久队列，不再调用 `send()`。宿主收到回执后才清草稿；相同 ID/内容可核回执，不同内容不得复用 ID。附件沿原服务 prepare 并保存为消息块/附件记录；入队失败保留原草稿和附件。slash 控制及 `trace`/`executionPolicy` 不能通过补充消息修改当前运行。

`session.listUserInputQueue()` 返回本会话/引擎的 `queued`/`applied` 记录；`user_input_status` 事件带原始 message、真实 `appliedRunId` 和 `appliedModelRequestId`。`applied` 只表示“已加入本轮请求”，不表示模型采纳或业务完成。补充在在途工具结束后的安全模型边界加入同一 run，不重派发工具或代替权限决定；同请求网络重试不再次注入。Stop、失败或运行结束保留未消费内容，刷新不自动发送，下次用户手动继续时再使用。正常结束有已确认队列才在原 run 内继续；结束竞态入队只保存。

队列使用独立 `user-input-queue-<sessionId>` 元数据记录，正文先持久追加稳定 message ID，请求实际开始后再确认 applied。两次保存之间中断时按原消息 ID 复用；未确认的消息在 Max/Mini 压缩时保留原文，不从摘要重建队列。宿主沿原 Session、owner 和写保护调用这两个方法，不重入计划 continuation、不授予权限或创建新 run。

计划模式的浏览器要求：

- 计划文件默认位于 `.agent-runtime/plans/<sessionId>.md`，但这是虚拟 workspace 路径，必须由 `WorkspaceAdapter` 解析和写入。
- 计划模式下普通源码文件的 `Write` / `Edit` 会被运行时拒绝；计划文件写入会跳过普通写入审批。
- `ExitPlanMode` 会发出 `permission_request`，`preview` 包含 `{ planFilePath, plan }`。浏览器 UI 应把计划内容展示给用户再允许退出。
- 如果宿主提供自己的 `plansDirectory`，应保证 `isSamePath` 或路径规范化能稳定识别该计划文件。

### 最小浏览器宿主骨架

浏览器环境不内置 OPFS、IndexedDB 或远程文件系统适配器。宿主必须实现自己的 `WorkspaceAdapter`，运行时只通过该协议读写文件和计划文件：

```ts
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type ModelAdapter,
  type PermissionAdapter,
  type WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser';

const workspace: WorkspaceAdapter = {
  cwd: () => '/workspace',
  async resolvePath(path, cwd = '/workspace') {
    return path.startsWith('/') ? path : `${cwd}/${path}`;
  },
  async stat(path) {
    // 查询宿主的文件索引、OPFS、远程 workspace 或内存文件表。
    return { exists: false, isFile: false, isDirectory: false, size: 0 };
  },
  async readTextRange(path, options) {
    // 返回指定行范围，并带上 version/contentHash 更利于并发写入判断。
    throw new Error('Implement readTextRange in the host app.');
  },
  async readTextWithMetadata(path) {
    return { exists: false, content: '', encoding: 'utf8', lineEndings: 'LF' };
  },
  async writeTextAtomic(path, content, options) {
    // 只在宿主确认 expectedVersion/expectedContentHash 后提交。
    return { version: crypto.randomUUID() };
  },
  async listDir(path) {
    return [];
  },
  async glob(pattern, options) {
    return [];
  },
  async grep(pattern, options) {
    return [];
  },
};

const model: ModelAdapter = yourBrowserModelAdapter;
const permissions: PermissionAdapter = {
  async decide(request) {
    return request.toolName === 'Write'
      ? { behavior: 'ask', message: 'Confirm workspace change?' }
      : { behavior: 'allow' };
  },
};

const runtime = await createClaudeCodeAgentRuntime({
  adapters: {
    model,
    workspace,
    permissions,
    storage: createMemoryStorageAdapter(),
  },
});

const session = await runtime.createSession({
  cwd: workspace.cwd(),
  permissionMode: 'default',
});

for await (const event of session.send('/plan 先阅读代码并制定修改计划')) {
  if (event.type === 'permission_request') {
    // 对 ExitPlanMode，event.preview 会包含 { planFilePath, plan }。
    await session.resolvePermission(event.requestId, { behavior: 'allow' });
  }
}
```

`/plan` 使用的计划文件也会走同一个 `WorkspaceAdapter.writeTextAtomic`，默认路径为 `.agent-runtime/plans/<sessionId>.md`。测试夹具 [test/browserHarness.ts](test/browserHarness.ts) 提供了一个完整的内存 workspace 示例，可作为浏览器宿主实现的参考。

## 最小聊天集成

```ts
import {
  createClaudeCodeAgentRuntime,
  createNodeWorkspaceAdapter,
  createModelAdapter,
  createFileSystemAgentProvider,
  createFileSystemSkillProvider,
  createLocalStorageAdapter,
} from '@local/claude-code-agent-runtime';

const runtime = await createClaudeCodeAgentRuntime({
  defaultModel: 'your-model',
  thinking: { mode: 'provider-blocks' },
  adapters: {
    model: createModelAdapter({
      apiFormat: 'openai',
      baseURL: 'https://your-provider.example/v1',
      apiKey: process.env.OPENAI_API_KEY,
      model: 'your-model',
    }),
    workspace: createNodeWorkspaceAdapter(process.cwd()),
    permissions: {
      async decide() {
        return { behavior: 'ask', message: 'Confirm workspace change?' };
      },
    },
    storage: createLocalStorageAdapter({
      rootDir: '.agent-runtime/sessions',
    }),
    agents: createFileSystemAgentProvider(),
    skills: createFileSystemSkillProvider(),
  },
});

const session = await runtime.createSession({
  cwd: process.cwd(),
  permissionMode: 'default',
  resume: true,
});

for await (const event of session.send('Read package.json and summarize it')) {
  if (event.type === 'assistant_text_delta') {
    process.stdout.write(event.text);
  }

  if (event.type === 'permission_request') {
    await session.resolvePermission(event.requestId, { behavior: 'allow' });
  }
}
```

## 运行基础 CLI 示例

该示例使用真实的 OpenAI 兼容 Chat Completions 流式接口，并将运行时事件打印到终端。

在宿主前端工作区 `locode-www` 根目录创建共享 `.env.local`；前端与 Web API Agent 使用这一份配置：

CWD 示例也读取这份配置，运行目录和 `--cwd` 只影响工作区与会话路径。
`ENV_FILE` 和 `--env-file` 不再选择另一份环境文件；用户已保存的供应商/模型选择继续保留。

```dotenv
AI_PROVIDERS=centit,deepseek,qwen,anthropic,ofox,tencent,n1n
AI_PROVIDER=centit

CENTIT_BASE_URL=https://cloud.centit.com/locode/api/llvm
CENTIT_API_KEY=replace-me
CENTIT_PLANNER_MODEL=qwq
CENTIT_BLOCK_MODEL=qwq
CENTIT_MODELS=qwq
CENTIT_MAX_TOKENS=8192

QWEN_BASE_URL=https://coding.dashscope.aliyuncs.com/v1
QWEN_API_KEY=replace-me
QWEN_PLANNER_MODEL=qwen3.6-plus
QWEN_BLOCK_MODEL=qwen3.6-plus
QWEN_MODELS=qwen3.6-plus,qwen3.5-plus,glm-5,glm-4.7,kimi-k2.5,MiniMax-M2.5

ANTHROPIC_API_FORMAT=anthropic
ANTHROPIC_BASE_URL=https://api.anthropic.com
ANTHROPIC_API_KEY=replace-me
ANTHROPIC_BLOCK_MODEL=claude-sonnet-4-20250514
# Provider-native thinking controls.
# MODEL_THINKING_EFFORT=medium
# MAX_THINKING_TOKENS=4096

AGENT_CWD=C:\path\to\workspace
AGENT_MAX_TURNS=80

# 可选诊断。将供应商流式摘要打印到 stderr。
# MODEL_DEBUG=1
# MODEL_DEBUG_RAW=1
```

然后运行：

```powershell
pnpm run example:basic --cwd C:\path\to\workspace
```

CLI 启动后，在聊天窗口输入创建项目的提示词。例如：

```text
请阅读 @"油料仓库管理系统软件需求说明书.docx"，并基于 Vue 3、Element Plus、Node.js 和 SQLite 创建项目。
```

这会让 Agent 先阅读引用的需求说明书，然后根据指定的前端、后端和数据库技术栈搭建并实现项目。

所选供应商由 `AI_PROVIDER` 决定。当 `AI_PROVIDER=centit` 时，示例会读取 `CENTIT_BASE_URL`、`CENTIT_API_KEY`，并按顺序从 `CENTIT_BLOCK_MODEL`、`CENTIT_PLANNER_MODEL`、`CENTIT_MODEL` 或 `CENTIT_MODELS` 的第一项中解析模型值。已有的 Shell 环境变量优先级高于 `.env.local`。

也可以通过命令行切换供应商或模型：

```powershell
pnpm run example:basic --provider qwen --model qwen3.6-plus
pnpm run example:basic --model qwen3.5-plus
pnpm run example:basic --max-turns 120
```

选择结果会保存到 `.agent-runtime.local.json`，该文件已被 git 忽略。后续运行会复用该供应商和模型，除非再次传入其他 `--provider` 或 `--model`。如果只想临时运行一次，可使用 `--no-save-selection`。

运行示例所在的目录只是运行时包目录。Agent 会在 `--cwd` 选定的工作区中读取和写入文件；如果省略 `--cwd`，则依次回退到 `AGENT_CWD` 和 `./agent-workspace`。默认的 `agent-workspace/` 目录已被 git 忽略。

示例默认将可恢复会话存储在 `./.agent-runtime/sessions` 下。再次运行 `pnpm run example:basic` 时，会恢复所选工作区的最新会话。如需显式控制，可使用以下参数：

```powershell
pnpm run example:basic --list-sessions
pnpm run example:basic --new-session
pnpm run example:basic --resume session_...
pnpm run example:basic --session-store C:\path\to\sessions
```

旧版 `OPENAI_*` 变量仍可作为回退配置：

```powershell
$env:OPENAI_BASE_URL="https://api.openai.com/v1"
$env:OPENAI_API_KEY="sk-..."
$env:OPENAI_MODEL="your-model"
$env:AGENT_CWD="C:\path\to\workspace"
pnpm run example:basic
```

`OPENAI_BASE_URL` 默认值为 `https://api.openai.com/v1`。必须提供供应商专用模型或 `OPENAI_MODEL`。对于不需要认证的本地供应商，可以省略 API key。

供应商默认使用 OpenAI-compatible wire format。若要接入 Anthropic Messages API 或 Anthropic-compatible 网关，设置 `<PROVIDER>_API_FORMAT=anthropic` 或 `MODEL_API_FORMAT=anthropic`。Anthropic 格式下默认 base URL 为 `https://api.anthropic.com`，API key 会从 `<PROVIDER>_API_KEY` 或 `ANTHROPIC_API_KEY` 读取。

Provider-native thinking 可通过 `MODEL_THINKING=auto|enabled|off`、`MODEL_THINKING_EFFORT=low|medium|high|max` 和 `<PROVIDER>_*` 前缀变量控制；`CLAUDE_CODE_EFFORT_LEVEL` 作为兼容别名也会被读取。Anthropic 格式发送 `output_config.effort`，并自动附加 `effort-2025-11-24` beta header；`max` 在非 Opus 4.6/4.7 模型上会降级为 `high`。OpenAI-compatible 格式按 profile 分流：Qwen Chat/DashScope 发送 `enable_thinking` 和可选 `thinking_budget`，Qwen Responses 发送 `reasoning.effort`，DeepSeek V4 官方 OpenAI 格式发送 `thinking.type` 和 `reasoning_effort`。`MAX_THINKING_TOKENS`、`MODEL_MAX_THINKING_TOKENS` 或 `<PROVIDER>_MAX_THINKING_TOKENS` 只会在支持显式 budget 的路径上作为 thinking token 上限；值为 `0` 表示禁用 provider thinking。

`zhipu` / `zai` 的 `glm-5.3` Anthropic Coding 通道将原 thinking 开关发送为 `thinking.type`；启用 thinking 时，将 effort 原值发送为 `output_config.effort`，关闭时不附 effort。不发送 Claude 的 `budget_tokens`、`adaptive` 或 effort beta header，前述 Claude 的 `max` 降级规则也不适用。按[供应商 Coding 协议](https://docs.z.ai/devpack/latest-model#switch-effort-thinking-intensity)，`medium` 在供应商端映射为 `high`，关闭 thinking 在供应商端转换为轻量推理，GLM-5.3 仍会思考。此映射限定 Coding 通道，不适用于只接受 `low` / `high` / `max` 的标准 GLM API；未知 provider/model 组合不会自动注入这些参数。

基础示例会在每次请求中发送模型输出 token 上限。如果未设置供应商专用值，则默认使用 `8192`。可通过 `<PROVIDER>_MAX_TOKENS`、`OPENAI_MAX_TOKENS` 或 `MODEL_MAX_TOKENS` 覆盖；如果你的 OpenAI 兼容供应商要求使用 `max_completion_tokens` 而不是 `max_tokens`，请设置 `MODEL_MAX_TOKENS_FIELD=max_completion_tokens`。

模型原生联网搜索可通过 `MODEL_WEB_SEARCH=auto` 开启，或用 `<PROVIDER>_WEB_SEARCH` 覆盖单个供应商。当前自动映射支持 `qwen3.6-plus` 走 Responses API `web_search` 工具，`qwen3.5-plus` 走 Chat Completions `enable_search`，DashScope/百炼兼容地址上的 `deepseek-v4-pro` 和 `deepseek-v4-flash` 走 `enable_search`；Anthropic 格式下会添加 `web_search_20250305` server tool。可用 `MODEL_WEB_SEARCH_FORCE=1` 映射 OpenAI 兼容供应商的 `forced_search`，用 `MODEL_WEB_SEARCH_OPTIONS` 合并搜索选项；Anthropic 支持 `max_uses`、`allowed_domains`、`blocked_domains` 和 `user_location`。

Core runtime 默认 Agent 循环上限为 `80` 轮，可通过 runtime 或 session 的 `maxTurns` 覆盖。基础示例也使用 `80` 轮默认值，因为部分 OpenAI 兼容模型每次模型响应只会发出一个工具调用。对于大型文件生成任务，可通过 `--max-turns 120` 或 `AGENT_MAX_TURNS=120` 提高上限。

Claude 主会话可在单次 `session.send({ text, executionPolicy })` 中显式设置
`maxCompletedModelRequests` 和 `maxRunMs`。二者默认未设置；完成数统计普通模型成功响应，
包含同轮工具选择重试，不统计失败请求和压缩请求。达到数量上限后不再发起普通请求，
已允许响应的工具结果和写入仍保留。墙钟截止覆盖模型与权限等待，通过原取消信号终止；
终态为 `isError=true/stopReason=budget_exceeded`，不表示任务完成或写入回滚。
每次发送独立计数并清理定时器，不替代 `maxTurns`，也不自动产生业务验收通过。
可选 `stopOnOutputTokenLimit: true` 保留首个输出上限响应并立即返回原 stopReason，
不自动发起恢复请求；普通发送保留原输出上限恢复行为。
Pi 当前明确拒绝启用这些字段，返回 `unsupported_execution_policy`，不会静默忽略预算。

可选 `maxConsecutiveUnchangedToolResults` 接受正安全整数，默认关闭。它在真实工具回执、
上下文补丁和 transcript 持久化后，阻止下一次模型请求；终态仍是未完成的
`budget_exceeded`，维度为 `unchanged_tool_results`。每次发送独立建立基线，首次实际
观察不计数，因为 Skill provider 可能同时建立宿主 readiness。阈值 3 至少需要一次基线
加三次可证明的重复结果，不代表前三次成功必然停止。后续仅对精确同参数、
成功且 `alreadyInContext=true` 的非 fork Skill，在保留指令、工具对象池、模型、effort、
许可/计划状态及 Skills 均未变且没有新增消息时计数。有效补丁、工具池重建、其他工具、
权限、子代理、失败或未知状态都会清零，不把 Skill 全体声明为只读。
Read 仅支持实际已声明只读、无 Skill availability provider、具明确版本/时间且完整未截断的
同范围读取；缓存内容、版本、时间和上下文必须均相同。缺版本、部分读取、Skill 刷新可能
降级以及未声明 effects 的工具均不计数。该门不覆盖所有读取，不跳过真实读取、写入或
同一已接受模型响应中的后续工具；整组真实结果完成后判定是否停止下一模型请求，
后续真实变化会清零。超过 262144 字符、非 JSON 或循环状态均视为未知并清零；
不据此声称覆盖整个历史会话的所有三次无变化情形。判定快照仅在本次发送内存中存在，
不写入 transcript、trace 或持久 metadata，也不替代宿主对连续无进展的观察与停止。

执行 `Edit` 和 `Write` 时，CLI 会打印结构化补丁预览并请求确认。输入 `a` / `all` / `always` 可允许当前变更以及本进程后续的所有权限请求。也可以使用 `pnpm run example:basic --allow-all` 启动示例，或设置 `AGENT_ALLOW_ALL=1`。这对应宿主集成的预期流程：先渲染 `permission_request.preview`，再调用 `session.resolvePermission(...)`。

如果助手表示将检查文件，但没有出现 `[tool]` 行，说明供应商没有返回 OpenAI `tool_calls`。请在 `.env.local` 中设置 `MODEL_DEBUG=1` 并重新运行示例；调试输出会为每个流式片段打印 `toolCallCount` 和 `finishReason`。真正的 Agent 循环需要支持 Chat Completions 函数调用的模型/供应商组合。

如果供应商以 `finish_reason=length` 结束响应，运行时不会再将其视为成功。它会追加一条 Claude Code 风格的恢复消息，并最多重试三次。如果模型仍无法完成，本轮会发出 `runtime_error`，最终 `result` 的 `isError=true`，日志也会标记为 `[log:error]`。

已激活工具的调用身份明确、JSON 可解析但参数不符合 schema 时，Max/Mini 在权限、写锁和实际执行前拒绝该调用，返回普通工具错误并继续正常工具选择。模型可以补全参数或改用合适工具，不会自动重放已完成操作。连续无进展沿现有 ToolLoopGuard 诊断和收束，不新增恢复状态或重试队列。

进展观察按实际成果比较：artifact commit 的存储版本、过期时间及原生存储回执漂移不算新进展；artifact diff 保留拟提交正文摘要、目标、差异/读回状态及非空分页范围，忽略后台基线元数据漂移和空页翻页。原始结果不裁剪，普通业务版本字段仍是证据，既有失败退避和未知写入后读回保持。连续12次无进展先诊断，再12次仍无进展才以未完成收束；真实内容变化可继续。

重复失败仍按相同参数和三次实际失败判断。仅比较时有界解析JSON错误文本，并和结构化错误一起保留真实差异；已有运行失败回执的根duration视为耗时，普通/嵌套业务duration保持区别。原始文本与data不变，不自动解析请求body或放宽参数校验，也不重放未知写入。

无法可信解析的 JSON、组装冲突、`_raw` 包装和未激活工具仍使用原有定向纠正边界；只有该纠正期间限制工具选择。纠正请求保留在审计 transcript，但成功、失败或中断后不会继续提交给正常模型轮；压缩摘要也不继承旧指令。参数合法只代表输入合法，设计评审、权限和业务错误保持原样，不能据此宣布任务完成。

协议明确拒绝的 `MODEL_MALFORMED_TOOL_CALL` 部分响应若没有已接受的工具调用，其正文、内容块和推理只保留在原始审计记录；后续模型请求、上下文估算和模型/本地压缩摘要共用简短失败投影，说明该响应未执行工具并要求回读更早的不确定写入。成功响应、工具回执、用户需求、其他错误与中断/不完整响应不适用此规则。该投影不修复未知协议根因，也不把工具恢复或压缩成功当作任务完成。

如果不想编写 PowerShell，可用以下命令查看最新的非空示例日志：

```powershell
pnpm run logs
pnpm run logs --text
pnpm run logs --raw --type model_input,model_output
pnpm run logs --file C:\path\to\basic-chat.jsonl
```

每个用户回合都会在 `turn_end` / `turn_error` 中记录 `durationMs`。CLI 会在最终的 `[log:complete]` 或 `[log:error]` 行打印该值，`pnpm run logs` 会将其显示为 `elapsed=...`。

## 面向聊天 UI 的流式事件

MVP 事件协议刻意设计为便于 UI 集成：

- `session_init`：会话元数据、可见工具、Agents 和 Skills。
- `assistant_text_delta`：追加到可见的助手消息气泡中。
- `thinking_delta`：当模型暴露推理内容时，渲染供应商提供的推理块。
- `tool_use_start`：显示一行工具调用。
- `tool_result`：完成该工具调用行。
- `permission_request`：暂停并等待宿主确认。
- `permission_resolved`：显示已选择的权限处理结果。
- `file_read`：显示文件读取元数据。
- `file_edit_preview`：在批准前显示 diff/patch 预览。
- `file_edit_applied`：将一次编辑标记为已提交。
- `file_write_applied`：将一次完整文件写入标记为已提交。
- `skill_start` / `skill_result`：显示 Skill 加载或分叉 Skill 的结果。
- `subagent_start` / `subagent_event` / `subagent_result`：显示委派 Agent 的进度。
- `runtime_error`：渲染可恢复的运行时错误。
- `result`：`send()` 调用的最终响应状态。

## 宿主适配器职责

### ModelAdapter

`createOpenAICompatibleModelAdapter` 面向 Chat Completions 流式接口，`createModelAdapter({ apiFormat })` 可在 OpenAI-compatible 和 Anthropic Messages wire format 之间切换：

- 将运行时工具转换为 `tools: [{ type: "function" }]`。
- 将 `delta.content` 作为 `assistant_text_delta` 流式输出。
- 将 `delta.tool_calls[*].function.arguments` 聚合为运行时工具调用。
- 当 `thinking.mode` 为 `provider-blocks` 时，仅针对 `reasoning_content`、`reasoning` 或 `thinking` 等明确的供应商字段发出 `thinking_delta`。

供应商/模型兼容规则位于 `src/adapters/modelProfiles`。创建适配器时传入 `provider`，运行时即可选择正确的 profile：

```ts
createOpenAICompatibleModelAdapter({
  provider: 'deepseek',
  baseURL,
  apiKey,
  model,
});
```

Profiles 集中处理请求和流式响应差异，例如 `stream_options`、`max_tokens` 字段名、推理字段名，以及是否必须重放先前的 `reasoning_content`。DeepSeek 会借此为工具调用历史重放助手的 `reasoning_content`；Qwen 则仅将推理内容用于显示，不会重放。

OpenCode Go（`https://opencode.ai/zen/go/...`，或代理配置 `provider: 'opencode-go'`）会在模型 HTTP 请求中自动补充 `x-opencode-session` 和自身客户端标识 `User-Agent: shenbi-agent/0.1.0`，覆盖 Chat Completions、Responses 和 Anthropic Messages。会话标识优先取 `request.trace.sessionId`，其次为 `request.metadata.sessionId`、`request.trace.rootSessionId`；同一会话的回合与重试复用该值，子代理使用自己的会话标识。无会话的独立调用使用适配器实例内固定的后备标识；跨请求重建适配器的宿主应传入真实会话 ID。显式配置的非空同名请求头（大小写不敏感）优先，其他供应商不自动添加这些请求头。参见 [Go 客户端要求](https://opencode.ai/docs/go/#where-can-i-use-it)。

如果你的供应商返回不兼容的流式片段，请直接实现 `ModelAdapter` 并产出 `ModelStreamEvent`。

Anthropic 格式会调用 `/v1/messages`，将运行时工具转换为 Anthropic `tools`，并把 `tool_use` / `tool_result` 内容块转换回运行时的工具循环事件。`content_block_delta` 的 `text_delta`、`input_json_delta` 和 `thinking_delta` 会分别映射到 `text_delta`、`tool_use_delta` 和 `thinking_delta`。

### WorkspaceAdapter

文件访问由宿主负责。内置 Node 适配器用于本地开发。生产宿主可以将其替换为沙箱、远程工作区、浏览器支持的文件系统或带权限控制的 API。

必需能力：

- `resolvePath`
- `stat`
- `readTextRange`
- `readTextWithMetadata`
- `writeTextAtomic`
- `listDir`
- `glob`
- `grep`

`Read(offset, limit)` 使用从 1 开始的行偏移，并按会话存储读取状态。会话状态不是全局状态。

### PermissionAdapter

写入类工具会在提交前调用权限通道。适配器可以立即允许/拒绝，也可以返回 `ask`。

当返回 `ask` 时，运行时会产出 `permission_request` 并等待：

```ts
await session.resolvePermission(requestId, { behavior: 'allow' });
await session.resolvePermission(requestId, { behavior: 'deny', message: 'No' });
```

高级宿主流程可以返回：

- `allow_with_modified_content`
- `allow_with_modified_edits`

这些结果供 `Edit` 和 `Write` 使用，用于提交宿主修改后的内容，而不是模型最初提出的内容。

## 计划模式

计划模式默认可在聊天中按需切换，行为接近 Claude Code 的 `/plan` 命令和 `EnterPlanMode` / `ExitPlanMode` 工具组合。宿主不需要在启动聊天时把会话固定成计划模式：

```ts
const runtime = await createClaudeCodeAgentRuntime({
  planMode: {
    // 默认 true；设为 false 会同时禁用 /plan 和计划工具
    enabled: true,
    // 默认是 <cwd>/.agent-runtime/plans
    plansDirectory: '.agent-runtime/plans',
  },
  adapters,
});

const session = await runtime.createSession({
  cwd: process.cwd(),
  permissionMode: 'default',
});
```

聊天中可直接输入：

- `/plan`：进入计划模式，不触发模型调用；下一条普通消息会继续计划。
- `/plan <你的需求>`：进入计划模式，并把 `<你的需求>` 作为本轮消息发送给模型。
- 已在计划模式时输入 `/plan`：显示当前会话计划文件内容。
- `/plan off` 或 `/exit-plan`：本地退出计划模式。

会话也仍可用 `permissionMode: 'plan'` 直接启动在计划模式。进入计划模式后，系统提示会要求模型只做只读探索，并且只能写当前会话的计划文件。计划文件路径稳定为 `<plansDirectory>/<sessionId>.md`。写入该计划文件不会触发普通 `Write` / `Edit` 审批；其他文件写入会被运行时拒绝。

`ExitPlanMode` 会发出 `permission_request`，其中 `preview` 包含：

```ts
{
  planFilePath: string,
  plan: string,
}
```

宿主 UI 应把该 preview 展示给用户。批准后运行时恢复到进入计划模式前的权限模式；拒绝后仍保持计划模式。默认计划目录位于 `.agent-runtime/plans`，本仓库已通过 `.gitignore` 忽略 `.agent-runtime/`。

### StorageAdapter

`StorageAdapter` 用于存储会话记录。内置的 `createLocalStorageAdapter({ rootDir })` 会写入 `index.json`，并为每个会话写入一个 JSON 文件。`writeTranscript` 会存储当前完整消息快照，因此恢复会话时不会重复旧消息。`listSessions({ cwd })` 和 `getLatestSession({ cwd })` 可帮助宿主构建会话选择器，或恢复最新的工作区会话。

浏览器会话元信息统一通过 `ClaudeWebDatabase.updateSessionInfo` 局部更新；它在同一读写事务内读取最新记录、合并元信息并原生保存，保留消息里的结构化 Error 等值。条件更新使用同步回调读取事务内的最新记录，不能展开事务外旧 metadata。`writeTranscript` 的摘要合并与写入使用相同事务边界，避免并发检查点和标题/宿主元信息互相覆盖。此规则只保护后续写入，不回填已丢失的历史诊断。

## 文件编辑语义

`Edit` 保持 Claude Code 面向模型的契约：

- 输入为 `file_path`、`old_string`、`new_string`，以及可选的 `replace_all`。
- 它执行精确字符串替换，不是 unified diff 协议。
- 精确 Edit 可在附带整文件内容指纹或强版本的局部 Read 后执行；写前先核对完整快照，再检查替换片段的唯一性。没有整文件快照的局部读取须补读全文，全文件 Write 仍要求显式完整读取。
- 以已读取的正文检查是否过期；正文相同、仅版本号或修改时间变化可以继续，正文真实变化仍拒绝。
- 缺失的 `old_string` 会被拒绝；多处匹配须明确提供 `replace_all: true`。
- 它会发出结构化补丁预览，供 UI 展示。
- 权限批准后再次检查文件存在且正文未变。
- 通过 `WorkspaceAdapter.writeTextAtomic` 提交，仍使用最后读回的版本、指纹、时间及存在性保护并发写入。

Diff 仅作为展示和审计产物，并不是发送给模型的编辑协议。

`Write` 会直接创建新文件。覆盖已有文件需要先执行 `Read`，并且同样要经过预览和权限确认。

## Agents 与 Skills

在 MVP 中，`Agent` 同步运行。它会创建一个子查询循环，拥有隔离的文件读取状态，并通过 `subagent_event` 流式输出子任务进度。

MVP 中暂不启用：

- 后台 Agents
- `TaskOutput`
- `TaskStop`
- worktree 隔离

项目 Agents 可从以下位置加载：

```text
.claude/agents/*.md
```

项目 Skills 可从以下位置加载：

```text
.claude/skills/*.md
.claude/skills/*/SKILL.md
```

两类 provider 都支持简单 frontmatter，可填写 `name`、`description`、`allowed-tools`、`model`、`context` 和 `agent` 等字段。

主引擎的 inline `Skill` 调用和预加载会检查当前保留的同名最新指令：完整正文、版本、来源和调用参数均一致时，只返回短确认，不重复追加全文。仍会读取 provider 最新内容并应用工具、模型和 effort 设置；fork Skill 仍正常执行。正文被移除、版本或参数变化、同名新指令替代旧指令，以及缺少调用身份的旧记录都会重新加载。该机制不使用会话级“曾加载”标记，不覆盖 Pi 或直接读取 MCP Skill 资源的路径。

会话压缩会原样保留每个已加载 Skill 最近一次的指令消息，包括预加载技能；同名技能的旧调用仍可压缩。
模型摘要失败而使用本地摘要时也遵循此规则，避免长任务压缩后丢失仍适用的操作规范。

文件引用采用按需保留策略：文件正文和不再需要的引用可以被丢弃；保留下来的引用必须
原样复制完整路径及文件名，不能缩写、改写或只留下文件名。摘要输入不再折叠路径中的空格，
Claude/Pi 的字符预算裁剪遇到含文件引用的边界行时整行舍弃，避免产生截断路径。
这不是永久保留全部输入文件的清单。模型生成摘要仍受提示词约束，不能据此保证其永不写错路径；
ENOENT 后应从计划或真实目录重新定位文件，不从简称猜测。

### 声明式 Skill 工具

目录型 Skills 还可以声明小型 browser-safe 工具，适合 ID 生成、UUID、稳定哈希和字符串命名转换等不需要 IO、网络、DOM 或第三方包导入的能力。只有 `.claude/skills/<skill-name>/SKILL.md` 这种目录型 Skill 支持声明式工具；平铺的 `.claude/skills/<skill>.md` 在 v1 中不支持。

```text
.claude/skills/<skill-name>/
  SKILL.md
  tools/
    <tool-name>.tool.json
```

每个 `tools/*.tool.json` 使用固定 manifest：

```json
{
  "schema": "claude-web-skill-tool/v1",
  "name": "generate_locode_id",
  "description": "Generate an 8-character lowercase alphanumeric Locode id.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "count": {
        "type": "integer",
        "minimum": 1,
        "maximum": 100
      }
    },
    "additionalProperties": false
  },
  "runner": {
    "kind": "randomId",
    "length": 8,
    "alphabet": "lowernum",
    "countInput": "count"
  }
}
```

`name` 必须匹配 `^[A-Za-z][A-Za-z0-9_-]{0,63}$`。运行时工具名为 `skill_<skill-name>_<name>`，例如 `skill_locode_generate_locode_id`，最终长度不能超过 64 个字符。Skill 工具不是 `SKILL.md` frontmatter 的 `tools` 字段，而是由 provider 读取 manifest 后写入 `SkillDefinition.tools`。

内置 runner：

- `randomId`：默认返回 `{ id: string }`；如果 `countInput` 指向一个整数输入字段且调用方传入大于 1 的值，则返回 `{ ids: string[] }`。`count` 范围为 1 到 100，批内 ID 保持唯一。支持 `length` 1 到 128，以及 `alphabet`。内置 alphabet 名称为 `lowernum`、`hex`、`alpha`、`alnum`，也可以传自定义字符集。
- `uuidV4`：返回 `{ uuid: string }`。
- `hashId`：读取输入对象里的字符串字段 `value`，用 SHA-256 生成稳定哈希并返回 `{ id: string }`；支持 `length` 1 到 128。
- `stringTransform`：读取输入对象里的字符串字段 `value` 并返回 `{ result: string }`；`transform` 支持 `camel`、`pascal`、`snake`、`kebab`、`upper`、`lower`。

声明式工具的激活是按会话延迟发生的：模型第一次调用 `Skill` 并成功加载拥有者 Skill 后，运行时才刷新工具池，把这些工具提供给后续模型回合。无效 manifest 会被跳过，错误记录在 `metadata.skillToolErrors`；Web Skill 侧栏会把这些错误显示为 `tool error` badge，Skill 本身仍可加载。

## MVP 边界

当前运行时不会暴露 Bash、PowerShell、MCP、Web、Git、hooks、后台 Agents 或 worktree 隔离，除非后续添加相应适配器和功能开关。不可用工具不会注册到模型可见的工具列表中。

消息时间：`RuntimeMessage.createdAt` 是可选的 Unix 毫秒时间戳，新消息创建后保持不变，存储与恢复均需保留。旧记录缺失时间时不补造。`UserInput.createdAt` 可携带发送时间，助手文本增量和完成事件的 `createdAt` 与消息一致。

## 会话授权记忆

授权卡显示“允许”主按钮（单次授权）及右侧下拉箭头；下方快捷菜单提供“允许类似”和“允许所有”，两者作用域均为本会话。
`PermissionDecision` 的 `allow.scope` 为 `similar` 或 `session` 时，由共享的浏览器安全
`PermissionChannel` 保存授权；Claude 与 Pi 使用同一实现。省略 scope 保持原来单次授权行为。
类似操作把 Write/Edit/CreateDirectory/Move 归为一组，其余按完整工具名区分，MCP 创建草稿
不会自动授权发布或删除。全会话授权覆盖后续工具操作，但不代答 AskUserQuestion、跳过
forceAsk 或覆盖宿主明确 deny，也不扩展工具注册范围或后台账号权限。
模型需要尚未明确的用户决定时，必须调用 `AskUserQuestion` 生成结构化选项，并在收到
答复前等待，不能仅在正文列出选项后继续执行依赖该选择的工作。已有答案和普通决策授权
应直接复用；批次未完成的续跑提醒不代替用户决定。该提示约束不通过正文匹配生成选项，
实际等待仍由工具的 forceAsk permission request 完成；模型遗漏调用仍须通过现场事件核实。
授权通过现有 StorageAdapter 写入 permission-grants-<sessionId>，独立于对话压缩，只有
恢复同一会话时加载，新会话不继承。已排队的匹配授权同时放行；存储失败保留当前请求，
不能宣称已记住。用户修改后的单次输入不会被复制给后续操作。

### Root-run turn limit continuation

Claude and Pi keep the configured turn limit (default80) as an execution segment. At the boundary,
the root run persists its transcript before requesting `AgentTurnLimit` through the shared permission
channel. Reset adds the selected positive integer of turns; Unlimited removes the turn limit only
for the current send/run. Cumulative turn/usage accounting and the existing messages, tools, grants,
and cancellation/error handling remain intact. Neither choice restarts or replays completed tools.
The request uses forceAsk: existing similar/session-wide tool grants cannot choose Unlimited or
auto-extend execution. Plain Allow from a text client adds one default segment. Stop/deny ends at
the saved checkpoint, and invalid counts are rejected. Subagents keep their bounded work-order limits.
This is interactive continuation, not an automatic proof that the overall task is complete.
