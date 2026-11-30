# @locode2/skills 6.0.0

配套 `@locode2/mcp@6.0.0`。与配套包精确绑定，正式发布此前 5.0.1–5.0.6 本地候选中的协议及功能修复。

- 破坏性变更：Workspace 文件、工件输入和返回身份统一使用语义 `docType`，不接受旧 `fileType`；计划、需求和表设计保留真实类型。
- 项目版本发布采用预览冻结计划、确认时绑定版本号与幂等键的两阶段协议。
- React 页面发布使用真实 react-page 类型；保留 generation、摘要校验、独立回读及未知结果不重放。
- Gateway 附件支持 1 MiB 内 base64 无损传输；参数依赖保留类型并检查端口，时序依赖允许端口类型不同。
- 已存工作流节点缺失业务编码时保持空值；同步 JSON 值键、define-data、metadata get 和分页指导。
- MCP 与 Skills 必须一起升级到 6.0.0，并重连客户端。后端须提供相应原生协议；npm 发布不部署后端或浏览器。

# @locode2/skills 5.0.6

Gateway 合同及离线校验区分时序依赖与参数依赖。时序边允许连接不同类型的端口。

# @locode2/skills 5.0.5

与本地 `@locode2/mcp@5.0.5` 配套，更新项目版本技能中的预览和确认参数。

# @locode2/skills 5.0.4

与本地 `@locode2/mcp@5.0.4` 配套。`locode-flow` 区分新建节点的编码默认值与已存流程中未设置的业务编码。

# @locode2/skills 5.0.3

与本地 `@locode2/mcp@5.0.3` 配套。网关导出指引说明如何从结果读取文件、解码字节和核对摘要。

# @locode2/skills 5.0.2

与 `@locode2/mcp@5.0.2` 配套，本轮只作本地分发。

- 数据库指引区分 type-2 的枚举值键和 type-1/type-4 的显式派生属性名，不修改业务编码来绕过校验。
- React 页面指引使用真实 `docType: react-page` 预览、确认发布和独立读回，不伪装为 PageSchema 页面。

# @locode2/skills 5.0.1

与 `@locode2/mcp@5.0.1` 配套升级，工作区输入统一使用 `docType`。

- 同步 define-data 的 `input:any/output:any` 合同，执行输入控制顺序，输出保留对象、数组或标量。
- 通用 metadata get 支持显式请求体、前序数据集参数；标准 GET 详情配方不再约束其它查询。
- 共享 API 校验仅在实际分页绑定处识别完整的旧 `current` 引用，补参数形态及明显模板错误诊断。
- 打包前强制核对从 schema 生成的节点参考，安装成品验证摘要、指导与便携诊断一致。
- 便携入口统一为 `locode/scripts/validate-locode-json.mjs`，退出 0 表示检查完成；须读取问题列表。

# @locode2/skills 5.0.0

与 `@locode2/mcp@5.0.0` 配套，仍提供 11 个 Skills。

- 删除测试中心的保存/运行用例指引、`saved-test-workflow.md` 和 `api-test-workflow.md`；不再要求调用已删除工具。
- 工件使用现有静态校验、独立回读和明确授权后的运行验收；不得把静态通过或发布成功当作真实运行验收。
- 计划为普通 Markdown，明确委托后持续开发，移除专用计划绑定和自动进度投影；保存、发布、权限与未知写入保护保持独立。
- 同步当前需求、本体、数据库、API、页面、工作流与布局指导，内容以 manifest 摘要为准。

同时升级 MCP 与本机 Skills，重连客户端并重新加载使用到的 Skill。安装器只更新未修改的受管副本，发现用户修改时报告冲突。

---

# @locode2/skills 4.1.0

与 `@locode2/mcp@4.1.0` 配套，共提供 11 个技能，新增 `locode-requirements` 需求分析技能。

- 汇总 Word、PDF、文本和开发者输入时保留来源位置、版本/摘要与缺口；可借助可用检索工具查找规范、标准和竞品信息，但不虚构来源或把建议当作已确认需求。
- 将事实、建议、假设、待澄清问题和开发者决策分开，形成带稳定 ID、来源、参与者、行为与可观察验收条件的需求文档。
- 需求确认后将同一批需求 ID 与来源版本交给 `locode` 继续设计和实现；本体保持可选，不为了完成需求文档而擅自生成本体或开发计划。
- 明确需求草稿本身不授权开发、发布、权限变更或业务操作。该 Skill 面向 ShenBi 开发助手；Agent Bubble 业务能力仍留在应用运行时，不加入 MCP。

原有 10 个领域 Skill 与 MCP 4.0.0 的文件树、差异、数据库草稿和未知提交恢复规则保持一致。升级两包并重新加载 Skills。

- 文件树按平铺 `nodes/nodePage`、相同 revision 翻页；差异按类型摘要、`changePage` 和 `expectedSnapshots` 翻页。单页或不可读基线不能证明工件不存在，完整正文通过稳定 ID 独立读取。
- DB 草稿保存先读取并携带 `expectedFingerprint`，明确原生 draft/metadata/physical 身份和大写物理代码、合法逻辑类型；完善共享资源代次与跨层回读要求。
- 未确认提交使用 `read-before-retry`，保留原 Stage 与冻结身份，仅查询原回执，不重放写入。`artifact_resolve_uncertain` 显式解析受支持的新建 API 请求，只有独立回读的确切未提交证明才能关闭旧 Stage；后续新意图重新读取、比较、审阅、暂存。
- 原生 `artifact_publish` 的只读预览、确切摘要和确认输入分离；发布失败/未知不重放，草稿成功不冒充运行发布，发布成功不冒充角色/字段/双端运行验收。
- 工作流保留作者的路由属性、业务名称和保存意图，区分工作区文件名；手工/固定布局仍默认保护。
- API 补充 SQL 参数与表达式示例、契约元数据写入恢复、示例响应与 schema 审计；不把静态/桩数据检查当成真实业务证据。
- 仅目录规则和相应领域说明变化，不修改原生安装路径/所有权机制；页面 ActionChain 与独立流程规则继续分开。

配套原生后端需先部署；npm 发布不部署后端或浏览器编辑器，也不自动刷新当前 MCP 会话。安装后核对版本及摘要并重新读取 Skill。

---

# @locode2/skills 3.0.0

本版与 `@locode2/mcp@3.0.0` 配套，仍包含 10 个技能，安装目录及所有权保护机制不变。

**破坏性迁移：配套 MCP 的 `context_get` 与 `gateway_run` 返回契约已变化，外置 MCP 与内置 Agent 一致。**

- `context_get` 仅提供紧凑应用/模块索引、模块分页与全量 `artifactCounts`，不再返回 `artifacts` 或草稿正文；停止读取 `context.artifacts`。
- 用 `file_search` 按 `hasMore` / `nextOffset` 完整分页枚举，再按稳定 `fileId` 用 `file_read` 读取正文；模块列表按 `modulePage` 翻页。完整需求显式请求 `includeDescriptions: true`，可用 `moduleId` 限定范围。目录变化后重新枚举，单页不代表全量。
- `gateway_run.data` 保留后端原始响应信封，标准 `{code, data}` 正文位于 `result.data.data`；无信封对象、数组和空响应不增加包装。分别判断 `executionAttempted`、HTTP `status`、`businessCode`、`failureKind` 和 `error`，不把 HTTP 200 当成业务成功，也不因响应丢失重放执行。

布局、校验与恢复规则：

- `locode` / `locode-flow` 使用“拓扑 → flow_layout → 校验/比较 → 暂存/提交 → 独立回读”的新建链路，明确全图 `rearrange`，不指导模型凭经验逐个填写坐标。
- 已有图默认保护预览；支持固定节点、分组和泳道、限定选区、仅调整连线，以及显式重置手工路径。缺少归属标记视为手工，固定元素不得解锁绕过失败；候选状态不代表已保存，也不因升级自动批改其他流程。
- 普通节点单出线、多出口使用路由；ELSE 可省略且最多一条，其余出口有条件。审批结果路由使用持久化 `_approveResult_<nodeCode>`，不把临时审批变量搬到下游，不擅自改写条件或默认去向。
- 工作流归属必须写入实际的 `attrs.moduleId`，更新时保留既有业务模块；目录、根字段及暂存参数不能代替流程归属。
- 便携脚本从共享几何与 Schema 合同生成，检查节点/路径穿透、含自身起终节点的回线及显式保护元数据，与 MCP 判定一致；这些规则不影响页面 ActionChain。
- 区分数据库保存后回读失败与原子 Workspace 提交结果未确认：前者先重新读取，不重放保存；后者仍保留原 Stage 和冻结请求按恢复指令处理。静态校验、缓存或连接绿灯不代替真实回读。

安装后重启 MCP 或刷新内置 Agent，重新加载 Skills，并核对配套版本与内容摘要。
npm 包发布不部署后端或浏览器编辑器，目标环境需独立验收。

---

# @locode2/skills 2.0.1

本版与 `@locode2/mcp@2.0.1` 配套发布，仍包含 10 个技能。

- `locode` 区分提交结果未确认与已确认版本过期：未确认时保留原 Stage、操作 ID 和冻结请求精确重试；确认过期后才读取、比较、重新暂存，保持工件身份。
- 草稿冲突先保留本地与远端版本，再按用户选择恢复；提交成功后重新读取权威草稿和 revision，不能仅凭静态校验或缓存判断同步成功。
- `locode` / `locode-api` 明确模块归属必须指向当前应用中真实存在的模块；新建流程继续要求业务模块。
- 保持 Workspace V2 原子草稿提交、显式草稿 API 调试和独立发布验收规则；安装目录、CLI、公共 manifest 与所有权备份机制不变。

部署边界：npm 发布只更新 Agent 技能。配套的后端回执、模块归属校验及编辑器恢复界面
尚未随本次包发布上线，需要另行部署并验收。

---

# @locode2/skills 2.0.0

本版与 `@locode2/mcp@2.0.0` 配套发布。

- 移除 `locode-application-map` 技能：应用地图功能已从平台整体删除（前端 UI、后端 API、MCP 工具链同步移除）。
- 技能集合从 11 个缩减为 10 个，是破坏性变更，故升级主版本。
- `locode` 主技能的生成工作流改写为直接依据 modules/pages 需求上下文，不再依赖地图基线与 `applicationMapNodeId` 传参。
- 其余技能内容与 Workspace V2 原子草稿提交语义保持不变。

---

# @locode2/skills 1.3.0

本版与 `@locode2/mcp@1.7.0` 配套发布。

- 技能集合从 9 个扩为 11 个，增加 `locode-application-map` 和 `locode-ontology`。
- 统一 Workspace V2 草稿提交后置条件，取消要求 artifact_commit 自动发布的旧指导。
- API 提交后显式草稿调试，发布和三角色运行权限验证仍是独立步骤。
- 保留客户端安装目录、原子安装、已知旧副本备份和已有公共 manifest API。
- 本体模型校验器与参考文档使用迁移后的后端标准 schema 资源路径。

---

# @locode2/skills 1.2.1

状态：已发布到 npm `latest` / `next`，registry 安装与 Skill 读取验证通过。

## React Page 正式发布

- `locode-react-page` 明确 MCP `artifact_commit` 会保存草稿、发布正式运行版本并更新共享文件树。
- `locode` 渐进工作流要求 React Page 与 Page、Mobile、API、Flow 一样回读
  `published: true`，不再接受“仅草稿”作为成功后置条件。

## 兼容性

- 仍包含九个 Skill，安装目录、CLI、manifest schema、自动发现策略和工具路由保持不变。
- 数据字典、元数据字段行为、只读 `*Desc` 响应和系统 Picker 规则保持兼容。
