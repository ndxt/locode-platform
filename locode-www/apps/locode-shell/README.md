# Locode 编辑器宿主

## 本地服务地址

在工作区根目录 `locode-www/.env.local` 设置一次主机名：

```dotenv
LOCODE_DEV_HOST=localhost
LOCODE_API_PORT=8080
LOCODE_API_PRESET=localhost
LOCODE_API_REWRITE_PREFIX=/apis
```

Shell、Preview 与 applications 共用开发服务配置。本机默认端口为 Java API `8080`、应用运行门户 `8890`、IDE `5173` 和 Agent `3100`。预览应用与 Swagger 文档进入应用门户。5173 的 `/documents` 打开产品文档中心，`/helpdoc?id=<应用ID>` 打开开发态项目文档。运行态项目文档位于应用门户的 `/applications/<应用ID>/helpdoc`。服务启动仍使用各自原有命令；配置地址不会自动启动服务。修改环境文件后重启相关前端。

浏览器从管理端或 IDE 打开应用运行门户时，开发环境沿用当前页面的协议和主机名，端口取 `APPLICATIONS_PORT`（默认 `8890`）。运行门户独立部署时可显式配置 `VITE_APPLICATIONS_ORIGIN`。生产环境沿用 `VITE_APPLICATIONS_PUBLIC_BASE`，默认使用同源路径 `/applications/`。

使用同一台服务主机时，只需修改 `LOCODE_DEV_HOST` 为该机器的 IP 或域名。实际配置只维护 `locode-www/.env.local`，参数模板为根目录 `.env.example`；应用和 vendor 目录不再有独立环境文件。启动器、Vite、文档构建和 LLM 服务共用 `scripts/locode-dev-config.mjs`，进程环境变量可覆盖文件值，显式启动参数可覆盖对应启动项。远端 API 预设继续使用其自身目标；服务分布在不同机器时，在根文件设置 `LOCODE_API_TARGET`、`VITE_APPLICATIONS_ORIGIN`、`WEB_API_ORIGIN` 或 `VITE_LOCODE_IDE_ORIGIN`。浏览器只接收公开配置白名单，模型密钥留在 Node 进程中。

完整的前后台配置归属、参数分组及使用方式见 [平台统一配置设计](../../../document/operations/Description/configuration.md)。

Java API 的 8080 是默认值，实际端口由根 `LOCODE_API_PORT` 设置，并与后台 `server.port` 一致。`pnpm preview:web -t yang` 等切换命令继续使用，预设目标分别由根文件的 `LOCODE_API_YANG_TARGET`、`LOCODE_API_COMPANY_IP_TARGET`、`LOCODE_API_COMPANY_CLOUD_TARGET` 提供；`-t localhost -p 9090` 可临时覆盖本地后台端口。

`src/locode/useLocodePreviewHost.tsx` 将后台同步 VFS 注入共享编辑器。`synced-vfs.ts` 负责本地缓存、远端正文基线与草稿同步；编辑器标签的未保存内容仍由 editor-core 文档会话管理。

表结构文件保存直接序列化工作文档，不合并所有关联数据库的缓存快照；只读结构加载不会变成一次来源修改。原子写入返回实际正文与本地版本，保存确认在回传 renderer 正文时同步传递；后台归一化仅在 VFS 回执与当前会话原保存基线相符时作为本次保存确认。普通保存不触发成员结构回读，真正外部修改与 CAS 冲突仍按原保护处理。

Shell 入口在 Vite `hot.data` 中保留公开 React root，热更新只废弃旧的异步 locale 启动，不卸载或重新渲染已有应用树；组件更新由独立根组件的 React Refresh 边界处理。组件类型、Hook 签名或树结构改变仍可能重置相应状态。已加载旧入口且没有公开 root 引用的标签不能原地接管；首次升级需一次正常页面加载，不清理 token、IndexedDB 或另建 Agent 会话。

项目由管理人员在管理平台创建，开发 IDE 负责打开和切换已有项目。项目菜单的“打开其他应用”直接展示当前用户有开发权限的应用列表，包括其他租户的应用。在线 Locode 项目使用服务端原生项目版本与发布工作台配置 Git 仓库并执行版本操作；项目下拉框不提供新建项目或克隆仓库入口。旧 GitLab OAuth 工程选择、分支读取、同步导航和本地 VFS 写删链路已移除。

应用“访问与运行”设置通过普通 ApplicationInfo 更新保存 `appSetUp.loginPage`、`frameworkPage` 的 `source/id` 引用对象和独立业务入口 `pageCode`。宿主保持原对象、未知扩展、项目修订与冻结代数，不将内置 ID 改成文件 ID，也不通过 Git 配置保存运行项。

控制台单文件“创建版本”先保存并同步当前工作正文，核对代数与服务器正文修订后，仅提交当前文档；远程 Git 启用时自动推送。未结束操作通过独立 localStorage 幂等记录核对与重试，刷新浏览器仍沿用原操作；不会用新编辑重建旧提交。控制台单文件版本管理通过 `file-version-bindings.ts` 读取当前页面/API/流程的 Git 原生历史和授权的当前 native BODY；current 下载将最新未保存编辑覆盖到该 BODY，未变的 JSON 字符串原文保持，JSON 外部排版使用 PrettyFormat 的 tab/LF 与冒号格式。未首次保存的文件直接从内存构造 native JSON，不创建后台草稿，也没有 Git 历史。历史恢复/单 JSON 导入仅替换当前工作正文，保持文件节点/native ID、名称、项目/租户/module、SOURCE_ID 与当前审计/发布元数据。flow 单文件仅导出定义：只投影顶层及 flowJsonDesc 声明的 stages/roles/variables/organizes；导入/恢复忽略来源上下文并保留当前上下文，需要正确维护上下文才能正常工作。Git 历史原文仍保持，flow 的单文件下载是定义投影后 PrettyFormat，不能当作原 Git 字节 SHA 证明。类型校验、激活代数、原正文比较和最终实时写冻结检查拒绝迟到或过期操作；随后用户正常保存，不调用整项目 Restore。跨项目依赖与脚本字符串不自动映射或改写。

真实 clean replacement 对显式 `dbApplied=true`、`changed=false` 的原无变化回执核对冻结的项目修订与代数。吻合时直接释放检查，保留缓存、clean tabs 和原 native client 基线；不读取新 snapshot 或采用新代数。缺失/字符串 changed、未知状态或任何计数不一致仍冻结原会话。Restore 已核对无变化结果也记录原回执代数，Git 重试不重复替换。

## 草稿同步与恢复

- Workspace snapshot/changes/commit/reconcile 使用真实 `generation`、`projectRevision` 十进制字符串；目录的 `revision/baseRevision` 独立计数。新任务创建时冻结 `expectedGeneration` 到 payload 和 Outbox 元数据，重试及回执核对保留原代数。项目写门禁拒绝不自动退避重发，用户仍可比较版本并显式选择恢复来源。
- 已打开编辑实例看到 generation 改变即停止写入，保留本地正文、队列及请求身份。冷启动发现旧队列/待同步内容缺少代数证据或与服务器不同，也不得补填当前代数。仅没有待同步和冲突内容的新实例可自动接受新代数；有本地工作时使用下述显式重建。完整目录、允许降低的目录 revision、正文缓存失效及 generation 锚点由同一 IndexedDB 事务提交，并在事务内再次核对队列、冲突和文件状态。
- 目录修复检查回传 generation，确认及原批次重试使用该检查的 `expectedGeneration`，跨代检查结果不能重新贴当前值执行。
- VFS/Manifest 目录差异检查包含文件的 `docType`，即使 `docType=md` 未变也报告计划/需求类型差异；检查只读，不重分类文档、不补发正文，pending/冲突草稿继续列为保护项。

- 文件移动和排序将 `pendingChange: metadata` 与本地目录修改一同持久化；重排兄弟节点、离线重启均恢复为目录操作，不读取或重写正文。正文保存使用 `content`；旧待同步记录缺少分类时按正文处理，避免遗漏实际修改。
- Outbox 入队在同一 IndexedDB 事务核对本地版本及已有任务，拒绝过期、重复和已确认版本。同步回执仅确认对应版本；目录回执保留正文摘要。React 源码模块按所属页面串行聚合，避免并发保存遗漏模块确认。
- `client.ts` 分开记录 HTTP 状态和后台业务码。HTTP 200 的业务校验 611 属于可处理失败；网络中断、限流和临时服务异常才退避重试。冲突独立分类。
- `workspace-sync-outbox.ts` 串行发送原子任务，维护自身成功提交的因果基线。较新本地修改仍保留 pending；后继未发送写入才能衔接自己的成功版本，已发送且结果未知的载荷保持不变。
- 后端明确回滚的 `WORKSPACE_ARTIFACT_VALIDATION_FAILED` 草稿请求，只有被最新本地版本的完整、同身份、同远端基线且未发送的草稿请求覆盖时才能退出活动队列。替换在同一事务备份完整旧队列，并复核文件状态、关联队列和冲突；不改正文、身份或发布状态。授权失败、结果不明、混合/不完整事务、并发修改和版本冲突继续阻断。
- 草稿归属模块必须真实存在且属于当前应用；跨应用及缺失模块拒绝写入，新流程须明确选择有效模块。
- `resolveFileConflict` 在 editor-core IndexedDB 恢复事务内保存两版及可用基线，执行版本检查、替换任务和清理确认范围内的冲突。正常拉取不享有覆盖 pending/dirty 内容的特权。
- 普通“从远端恢复”要求关联范围内的远端节点及正文均已按版本核验；“清理残留记录”要求完整目录确认节点及同资源别名均不存在，且无结果未知的请求。清理只删除本地残留，不删除后台业务对象。恢复预览展示正文是否可用、最后更新时间和 UTF-8 展示/下载序列化字节数；缺失、未知和空字符串的 0 字节分开显示。React 以完整源码与模块包比较，未保存模块的更新时间显示未知。批量选择逐项显示适用条件，脏会话、生成、加载、保存或未确认提交继续受到保护；部分范围成功不等于全部完成。
- `recoverWorkspace(projectId, { source, fileIds, localContents, beforeApply })` 是统一的显式兜底入口，适用于同步初始化、代数或其他同步阻塞，不依赖普通恢复动作的写门禁。两种 source 都先保存全部目录、已存正文、基线、状态、冲突、原请求及独立 working 版本，再在同一事务重建已核验远端基线。`remote` 采用现有远端；`local` 将所选可用正文（working 优先、React 整包）写成全新 ID 的独立本地副本，刷新后按新代数同步为新草稿，不覆盖原远端、不发布。旧编辑器保持冻结，成功后冷重载；旧请求仅归档，不重新贴代数或重放。远端不可达时仍可预览、导出本地正文，不能伪造代数继续同步。
- 正文缓存写入与项目代数在同一 IndexedDB 事务内核对，旧实例迟到结果不能在重建后覆盖新基线。React 源码及 sidecar 的更新与保护检查同事务完成；仅目录删除的干净元数据缓存不会被当成本地未同步正文。存储、身份或某个远端正文读取失败须保留具体原因和原内容，不能把读取失败解释成空正文或远端删除。
- `flushPendingChanges` 在离线、暂停、初始化失败或队列阻塞时明确失败。发布中心使用真实阻塞文件和原因定位恢复入口；恢复之后仍须用户重试发布，期间的新编辑保持未保存状态。
- `preview/src/components/WorkspaceRecoveryPanel.tsx` 提供重试、版本比较、选择模块、重新登录、下载和恢复副本；各处入口共用 `editor-ui` 的恢复桥。备份存在浏览器的原用户/租户/应用作用域，升级不得清空 IndexedDB 或删除草稿。

## 升级顺序与验收

后台与编辑器共同更新 Workspace 当前协议及真实 generation 调用，MCP 与 Skills 包同步更新；缺少原代数的本地请求须保留并处理，不能以兼容分支继续发送。技能以仓库 `skills/` 为真源，用既有 bundle/installer 生成和安装，不编辑镜像文件。部署前核对 Cloud 实际构建、后台版本和模块归属规则，不直接重放开发库 SQL。

定向验证包括 locode-shell 的 client、outbox、synced-vfs、workspace reconciliation 与 resource-publication 测试；editor-core 的保存、IndexedDB、恢复事务测试；editor-ui 恢复桥及 preview 的恢复/发布 UI。线上已有队列通过新版恢复入口处理，绝不通过清空浏览器数据库消除错误。

## Workspace 与后台一致性检查

文件面板第四个同步入口使用 `scope=consistency`，只修复目录和回收元数据，不发送积压正文、不发布、不恢复软删除的后台资源。VFS 每批最多 100 项，检查和提交前复核所有标签/会话、生成、保存及 Outbox/冲突关联 ID（含 nodeId 与 remoteId 别名）。结果未知时先查询原回执；仍有保护项则停止原批次重发，保留幂等请求，不改写请求载荷。

完成后强制获取完整目录并通知回收站刷新；成功回执与本地刷新错误分开显示。查看 [验证记录](./workspace-consistency-validation-20260924.md)。
