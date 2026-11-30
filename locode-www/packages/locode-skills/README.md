# @locode2/skills

Locode 的官方 Agent Skills，支持 ShenBi、Codex、OpenCode 和 Claude Code。

6.0.0 与 MCP 配套，Gateway 合同及共享校验器区分时序依赖与参数依赖。
6.0.0 正式分发以 `docType` 替代 5.0.0 的 `fileType` 输入，须与 MCP 同步升级。工作流指引说明已存节点没有业务编码时，读回和再次保存都应保留其空值。
`gateway_run` 的附件位于 `structuredContent.result.file`。解码 `base64` 后，核对 `byteLength` 和 `sha256`。单个附件最多 1 MiB 原始字节。
define-data 使用 `input:any/output:any`；metadata get 允许请求体及前序数据集的显式主键映射。
分页诊断只检查实际分页绑定，不把 `currentPhase` 等业务字段识别为旧分页参数。

`locode-requirements` 整理文档/用户输入、研究来源、需求澄清和变更，输出有稳定需求 ID 与
验收条款的需求文档。完整开发由 `locode` 路由：需求、可选本体、现有持久计划、业务模块、
DB/API/页面/流程、菜单与请求的角色/接口权限、验收。数据库资源与表设计文档分别选择；
单工件编辑只加载相关领域。需求路由独立加载需求 Skill，不强制本体或全部生成资料。
这些 Skills 服务设计期 ShenBi，Agent Bubble 仍使用当前用户/应用的业务能力目录。

用户要求从材料整理可复用领域知识或修改投稿草稿时，使用独立的
`locode-domain-knowledge-curation`。通过普通工作区文件引用或上传附件取材，按成条标准比对公开条目并写入项目草稿。

从本地 tarball 安装后，通过安装目录中的 `node_modules/@locode2/skills/dist/cli.mjs`
执行 `install --client codex` 和 `doctor --client codex`，无需公开 npm 发布。
使用以下命令安装已发布的配套版本：

```powershell
npx --yes @locode2/skills@6.0.0 install --client codex
npx --yes @locode2/skills@6.0.0 doctor --client codex
```

Codex 和 OpenCode 使用 `~/.agents/skills`，Claude Code 使用 `~/.claude/skills`。仓库 CLI 的 `doctor` 和 `install` 允许两个官方目标共存。另一个目标中的副本必须有本版安装记录，技能摘要须与包清单和实际文件一致。项目目录的同名副本、缺失记录的副本，以及内容被改动或含包外文件的副本，仍报告为冲突。安装目标中缺少 SKILL.md 的同名目录也受保护。`serve` 不会自动修改本地文件。

`@locode2/mcp` 使用同一份包提供 MCP resources 和 `skill_read` 后备能力。

**4.0.0 与配套 MCP 一起升级：文件树、差异、数据库草稿保存和未知提交恢复存在契约变更。**
5.0.0 删除测试中心工具指引和保存测试用例流程，改用现有工件静态校验与明确授权后的运行验收；静态校验不能替代运行验收。计划使用普通 Markdown，不再绑定专用计划或自动进度投影。请同时升级 MCP 与 Skills 并重连客户端。

- `file_tree_list` 使用平铺 `nodes` 与 `nodePage`，不再返回 `flatNodes`/嵌套 `children`。
  按 `nextOffset` 与首次读取的 `expectedRevision` 完整翻页，版本变化重新枚举。
- `artifact_diff` 使用类型化 `beforeValue`/`afterValue` 摘要，续页携带全部 `snapshot`
  组成的 `expectedSnapshots`；`changed: null` 表示基线不可读，不能据此新建工件。
- 保存数据库草稿字段须先读取 `draftFingerprint`，将其作为必填 `expectedFingerprint`；
  使用合法逻辑类型与大写物理代码，过期指纹不能覆盖保存。
- 未确认提交保留原 Stage/身份/冻结请求，按 `read-before-retry` 查询原生回执，不重放 POST。
  `artifact_resolve_uncertain` 默认只读；显式确认仅能为支持的新建未发布 API 请求证明未提交并
  封住旧操作。精确证明独立回读后才关闭旧 Stage；新意图仍须重新读取、比较、审阅和暂存。
- `artifact_publish` 将已保存 API/PageSchema/mobile/flow 的预览摘要与显式发布确认绑定；
  草稿提交不发布，发布不代替业务验收，未知发布结果不重放。项目代次变化须重新建立会话并审阅。

本版同时保留手工布局与工作流业务意图，完善 DB 原生目标身份、SQL 参数和运行验收规则。
升级配套原生后端后再切换 MCP，重新加载所有使用到的 Skill；页面 ActionChain 不套用独立流程规则。

**3.0.0 迁移要求：配套 MCP 的上下文和 Gateway 执行返回契约已变化，外置 MCP 与内置 Agent 一致。**
`context_get` 只返回紧凑应用/模块索引、模块分页及全量 `artifactCounts`，不再提供
`context.artifacts` 或草稿正文。用 `file_search` 的 `hasMore` / `nextOffset` 完整分页枚举，
再按返回的稳定 `fileId` 调用 `file_read`；模块列表按 `modulePage` 翻页。需求全文显式传
`includeDescriptions: true`，可加 `moduleId` 限定范围。不能将单页、计数或摘要当成完整需求。
`gateway_run.data` 保留真实后端 payload；标准 `{code, data}` 信封的正文在
`result.data.data`，无信封返回保持原形。分别判断 `executionAttempted`、HTTP `status`、
`businessCode`、`failureKind` 和 `error`，不能只看 HTTP 200 或因响应丢失重复执行。

3.0.0 与 `@locode2/mcp@3.0.0` 配套，统一独立工作流的布局与保护规则：新建图先生成拓扑，
再明确调用 `flow_layout` 全图 `rearrange`；已有图默认 `optimize` 保护预览，可按节点、分组
或泳道限定范围。固定标记、手动坐标和手工折线默认保留；预览成功不等于已保存，不因升级
批量重排旧图。普通节点最多一条出线、多出口使用路由；ELSE 可省略但不能重复，其余出口
必须有条件。审批分流引用持久化结果；流程所属模块使用实际的 `attrs.moduleId`。

数据库草稿写入已完成但独立回读失败时，先重新读取并核对，不重复保存；原子 Workspace
提交结果未确认时仍按其原 Stage 和冻结请求处理，两者不能混用。页面 ActionChain 不受
独立工作流布局与拓扑规则影响。

升级后重启 MCP、刷新内置 Agent 并重新读取 Skill。核对 MCP initialize 版本与
`skill_list.bundleVersion` 均为 6.0.0，同时核对内容摘要；连接绿灯或旧会话的 Skill 内容
不能证明新版本已加载。

历史 2.0.1 与 `@locode2/mcp@2.0.1` 配套，曾采用原 Stage、操作 ID 和冻结请求精确重试；
4.0.0 已改为上述先读回执且不重放写入的规则。确认版本过期后才读取、比较并重新暂存。模块归属
必须是当前应用中真实存在的模块；新建流程仍须指定业务模块。
冲突恢复保留本地和远端内容，并在完成后重新读取权威草稿、检查工作区 revision。

npm 发布不会部署后端或浏览器编辑器，目标环境的相应能力需要独立部署与验收。

2.0.0 移除 `locode-application-map`（应用地图功能已从平台删除），技能集合从 11 个
缩减为 10 个；生成工作流直接依据 modules/pages 需求上下文。Workspace 原子草稿提交
语义保持不变：Page、Mobile、React Page、API、Flow 的 `artifact_commit` 只保存草稿
与目录节点，不自动发布运行版本。API 草稿测试显式使用 `gateway_run mode: "draft"`；
继续包含数据字典、元数据字段行为、只读 `*Desc` 响应和四类系统 Picker 的跨
DB/API/Page 路由。
详见 `RELEASE_NOTES.md`。

从 `@locode2/mcp@1.4.0` 起，外部 stdio Agent 在显式配置
`LOCODE_MCP_LOCAL_ARTIFACT_ROOT` 后，可先把完整 Locode 文件写到该项目根目录内，再用单个
`localFiles: [{ path }]` 依次调用 Validate、Diff 和 Stage。该模式用于避免大 PageSchema
重复进入工具参数；不得与 `artifacts` 同时使用，也不得指向用户主目录或系统临时目录。

## 开发与打包

仓库根目录的 `skills/` 是唯一内容真源；不要在本包内维护 Skill 镜像或清单。
`pnpm build` 读取该目录并仅生成被 Git 忽略的 `dist/skills/**`、
`dist/skills-manifest.json` 和运行时代码。文件选择、LF 归一化、固定字节序排序和
SHA-256 摘要共用同一实现，因此构建不会改写受版本控制的文件。

`pnpm skills:check` 是只读校验，可在提交或发布前验证全部已注册 Skill、摘要确定性以及旧生成
目录已移除。Node 源码模式下 `loadManifest()` 直接从根 `skills/` 在内存中生成清单；
发布包运行时读取 `dist/skills-manifest.json`。`loadManifest`、`listSkills`、
`resolveBundledSkillsRoot`、CLI 和 `./manifest` export 使用同一内容源与当前摘要算法。

浏览器构建应注册 `locodeSkillsManifestPlugin()`（从 `@locode2/skills/vite-plugin` 导入）；
插件只向 `virtual:locode-skills-manifest` 注入清单 JSON，并监听 canonical Skill 源文件，
不会把完整 Skill 内容打入浏览器产物。

开发环境使用 Vite 6 的 `hotUpdate` 钩子：Skill 源文件修改、新增或删除时，仅使所在
environment 的虚拟清单缓存失效，不向当前页面传播 HMR。已打开页面保留原清单快照，
须在 Agent 运行结束后安全刷新才加载新清单。该保护不冻结服务端动态读取的 Skill 正文，
也不保护其他源码变更、手动刷新或服务重启；运行期间仍不得更新使用中的 Skill 指导。
非 Skill 文件保留 Vite 原有热更新行为。缺失必需的 `SKILL.md` 会在下次加载清单时报错。

## 生成契约参考的维护

页面、接口、流程及移动页面的定义检查统一调用 schema `validateDocument`。便携分发只有
`skills/locode/scripts/validate-locode-json.mjs` 一个命令，读取同目录由唯一 schema 真源生成的
`document-validation.mjs`，不维护各领域手写校验副本。`pnpm validation:generate` 更新生成产物，
构建与 `skills:check` 校验其内容漂移。全部问题仅提醒，不阻断保存和发布；CLI 的零退出码表示
检查执行完成，不表示没有问题。读取或 JSON 解析等实际检查失败使用非零退出码。

在 `locode-www` 运行 `pnpm skills:check-contracts`。检查器在临时目录按当前 schema
重新生成 Page、Gateway、Action 与 Mobile 参考，逐文件比较内容和路径，结束后清理临时目录。
检查不写回工作区；字段、默认值、事件或路径变化不能再靠“数量相同”通过。
`build` / `prepack` 强制执行同一检查，并在替换已有输出前失败；手写 Usage 另由专项语义
回归覆盖，不能用节点参考或 manifest 摘要替代。

需要更新参考时，在仓库内运行对应 Skill 的 `scripts/generate-*-refs.mjs`。
生成器支持 `--output-dir <directory>` 以便先审阅；这些维护脚本需要本仓库的 schema 和依赖。
不要手工编辑 `references/components` 或 `references/nodes`。用法规则放到
`references/usage/<同分类>/<同文件名>.md`，生成器会提供精确 `skill://` 链接，只有选用
该契约时才读取。新增规则后也要运行生成器，包测试会核对规则与契约的双向可达性。

Mobile 组件生成器维护本地示例索引链接；网络示例采集器只更新示例资料，不再改写生成的
组件契约。新增/删除示例后重新生成组件参考，无需为日常内容检查访问网络。

审批流程与办理页示例由 `scripts/generate-approval-skill-examples.mts` 维护，复用 Schema 的
审批片段、共享布局与编辑器 `createTaskPageTemplate`，不另写一套模板逻辑。在 `locode-www`
运行 `node vendor/claude-lib/node_modules/tsx/dist/cli.mjs scripts/generate-approval-skill-examples.mts`
更新示例，加 `--check` 只检查漂移。分发仅包含生成的 JSON；维护脚本不进入 Skill 包。
示例中的模块、页面、API 和人员占位必须由真实应用上下文替换，结构检查不证明业务验收。

## Live MCP 工作流

Skills提供按需领域指导，不要求读取打卡、固定工件集合或逐文件的validate/diff/stage/commit链。
复用已有应用/模块/目标上下文，按真实依赖推进；独立目标可在工具已有上限内分组处理。
普通工作区Write/Edit已自动同步，不为同一保存结果再提交。外部提案使用实际stage/commit合同；
validate/diff是可选诊断，按需要核原生回执/读回，不重复已证明的同版本内容。未知写保留原身份、
操作回执和generation恢复，CAS、权限和发布范围仍按真实工具执行。

ShenBi `gateway_run` 的可选 `body` 只接受 JSON 对象，例如 `{"body":{"value":1,"rows":[]}}`；
数组可放在对象字段中。不需要请求体时省略 `body`，不传顶层数组、字符串、数值、布尔值或 null。
工具不自动解析 JSON 文本，不追加业务字段或格式预校验；GET/DELETE 使用 query，底层原生 JSON 能力不受此工具边界影响。

目录、中文命名、theme、模板和完整DB/API/Page/Menu集合都是可选指导，以用户范围和实际依赖为准。
原生算子优先；适合时可用受支持Script或TSX，不要求额外理由token或形式化批准。
结构检查与保存/发布/真实业务结果分层报告；普通Todo/计划状态不认证业务完成。原冻结评测及其
显式验收义务不因默认流程简化而删减。

## 身份与离线校验边界

跨域身份规则集中在 `locode/references/artifact-identity.md`。文档 ID 保留实际后台身份；
ER 图节点、DB 草稿与物理表 ID 不能代替 `metadataTableId`。离线校验保留重复 ID、结构和
可解析的跨文件引用检查，不再强制 12/8 位 ID，也不把图节点匹配当成后台元数据验收。
运行绑定和发布状态须独立读取后台；脚本通过仅表示已执行的本地检查通过。

跨域验收使用 `locode/references/cross-domain-acceptance.md`，在现有计划中关联需求来源、
版本、成果字段/节点与证据。有本体时增加所选模型的真实版本和元素 ID；没有本体时仍可
执行。总清单按需指向 DB/API/Page/Flow 运行配方和本体验收规则，不向每次交接注入全部
领域资料。该说明不代替运行时验证；未观测的行为保持未验证。
