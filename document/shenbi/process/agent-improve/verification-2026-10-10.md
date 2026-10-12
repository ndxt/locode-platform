# 2026-10-10 验证记录

本记录只描述实际执行结果。所有行为测试使用隔离夹具；尚未操作真实应用数据或角色授权。

## 2026-10-12 B10 范围更正

用户明确外部 MCP 只需提供 ShenBi Agent 的 Locode 开发能力，不需要与 Agent Bubble 业务功能一一对应。下方原 B10 `businessMcpServer.test.ts` 12/12 和 SDK→HTTP→Bubble 夹具结果均为当时真实测试，保留作为历史记录，但不再代表当前 B10 完成。独立 `locode-business-mcp-server`、其工具定义、HTTP adapter 和 package exports 已从 MCP 包收回；Bubble 的 `apps/web-api` 应用内运行时保留，不要求另设 MCP 传输。当前 B10 需改验 Browser ShenBi Runtime 与外部 stdio MCP 的同一开发任务闭环。

## B01 / B02：技能内容、分发及独立需求试跑

- locode-skills 包：79/79通过；11个技能的内容、入口资源、安装/打包合同检查通过。
- 新locode-requirements及修订locode使用skill-creator原quick_validate.py通过。PyYAML安装在Git忽略的`.agent-runtime/skill-validation/python`，无全局Python修改。
- 既有生成参考发生漂移，使用已有生成器同步5个application组件参考、组件索引及create-flow属性顺序；相关Page/API/Flow/Mobile契约检查分别119/100/31/97通过。
- 独立前向试跑只读取需求技能、两个必要参考和三份原始材料，产物位于忽略的`.agent-runtime/skill-evaluation/requirements/output/requirements.md`。原编号R01～R03保留；手机提交、可选照片、单级审批及确认关闭可追溯到访谈；缺少审批归属/主管编辑权/任务权限等保持待决。不可读且未提供的规范、未核验竞品特征没有转成已确认需求。
- 该试跑覆盖文字材料整理与证据缺口处理，不证明真实Word/PDF解析、互联网检索或后续开发闭环。

## B03 / B04：作用域及选择

- B03：`node node_modules/vitest/vitest.mjs run --config vitest.config.ts test/locode-database-auto-hydrate.test.ts test/locode-database-mcp-tools.test.ts`，16+29=45项通过。多库/多文档未明确选择不以default/first/hidden补目标；有效开发人员选择可复用；发送前重新发现。bridge类型检查通过。
- B04：web-api新增应用知识范围6组反例；含parse guard的定向检查69项通过，完整web-api测试222项通过，类型及构建检查通过。归属校验包含应用+租户；未归属旧知识保留但不可作为全应用默认知识，跨应用和直接ID及续轮恢复均过滤。
- 已有dictionary refresh测试缺`platformTitle:true`断言与当前实现不一致；只同步测试期望，未改运行行为。完整`locode-agent-prompt.test.ts` 9项通过。

## B05 / B06：权限服务、恢复与目录

- `node --import tsx --test packages/locode-mcp/test/permissionService.test.ts packages/locode-mcp/test/stageRepository.test.ts`：权限10项及stage7项通过。
- IndexedDB真实持久化夹具：`node node_modules/vitest/vitest.mjs run --config vitest.config.ts test/locode-stage-persistence.test.ts`，1项通过；到期清理保留workspace/permission未知写入，重建实例仍可读取。
- 权限夹具覆盖预览无PUT、保留未选授权、原生scope、公共/匿名角色、错应用/错类型/错调用者、版本冲突、明确拒绝、回执丢失、跨重启只读恢复、TTL保留及reset期间误判防护。提交前后generation读取来自后台上下文，普通权限写只改变projectRevision。
- 能力元数据来自既有registry和schema，序列化不含回调或重复schema；内外工具名同一logicalId。真实MCP tools/list与嵌入工具池对齐验证保留宿主Skill工具差异及paths/artifacts/localFiles差异，新增flow preview只读识别。
- `node --import tsx --test packages/locode-mcp/test/*.test.ts`：722项，721通过、0失败、1跳过（Windows符号链接权限不可用）。首次扩大检查发现的新权限enum缺类型、目录清单未更新及测试未声明宿主Skill差异均已修正后重跑。
- 尚未验证真实发布业务授权。能力元数据只是合同描述，不替代身份鉴权，也未完成Bubble业务persona、外部材料处理或全部host-only能力接线。

## 集成限制及后续

`pnpm -r --if-present check`被已有`logic-flow#check → editor-ui#check → logic-flow#check`依赖环拒绝。受影响`@local/claude-code-agent-*`包类型检查、浏览器边界、构建与导出检查继续执行，实际结果逐项追加。完整根工作区通过不能由局部检查替代。

实际完成：

- `pnpm --filter '@local/claude-code-agent-*' --if-present check`：9个受影响Agent包通过。
- `pnpm --filter '@local/claude-code-agent-*' --if-present build`：通过；web构建保留既有chunk大小提示。
- `pnpm check:browser`：core/runtime浏览器类型边界通过。
- `pnpm test`：94文件、1129/1129通过。首次完整检查另发现HEAD中已有的ontology审计normalizer测试仍期待旧单域ID；运行时原本已注册ontology+workflow组合ID，已仅同步断言后重跑，没有改变归约或验证行为。
- `pnpm test:exports`及新增Locode Node/browser公开导出冒烟通过。浏览器完整打包使用编辑器已有Skill manifest adapter（Vite alias+virtual manifest），没有把Node文件系统实现标为browser-safe，也未新增资源镜像。
- 修改的TS/TSX/MJS文件Prettier检查及git diff --check通过。
- 权限服务、能力元数据、runtimeTools/toolHandlers及IndexedDB暂存仓库的定向ESLint检查通过。
- context_get技能目录改为由manifest生成，避免保留旧10项硬编码。该修正及权限context去除raw应用正文后，受影响MCP定向94项通过；完整721项结果属于该小修正前的广域证据。

B07调查确认Node提取器支持DOC/DOCX/PDF/text，浏览器PDF未进入服务器解析分支；独立搜索服务尚缺，需复用现有model原生搜索并明确不可用状态。B08调查确认账本目前是session-local，平台plan读写已存在，外部artifact schema未公开原始node/content revisions；共享progress入口必须显式绑定读取版本，并避免全文自引用指纹。两批后续实现不能由当前单元/包检查替代。

## B07 第一小步：浏览器PDF接线

`packages/web/src/attachments.ts`已按PDF后缀或MIME复用现有服务器提取器，保留上传字节；空/纯空白结果即使上游标记成功也保持失败；未配置服务器明确不支持。没有新写解析器或OCR。

新增`locode-research-attachments.test.ts` 10/10通过；与attachment-extractors/web-adapters合计35/35通过，web类型与构建检查通过。测试包含实际minimal PDF经既有Node extractor解析、损坏PDF、503、无extractor、空正文和保留附件重新读取；所有fetch截获，无真实外部请求。现有DOC/DOCX/text通过回归。该小步不表示外部MCP研究source/搜索/文件ACL接线完成。

## B06～B10 共享入口与实际宿主接线

- B06已移除重复DB写桥、重复saved-test工具、直接菜单权限写入桥；host只保留选择/只读发现。canonical registry与SDK目录元数据8/8通过。实际host门禁曾14/14通过；B09替换执行入口后的新一轮13/14通过，保存页面fixture需同步真实pipeline，当前不将该门禁记为全绿。
- B07共享来源、持久catalog、模型原生搜索collector、HTTP搜索和route回归123/123（99 Vitest、24 Node）通过，core/node/MCP/web-api/bridge五项类型及browser边界通过。实际IndexedDB关闭重开、既有Node storage重建保留来源ID/hash/cursor；来源会话删除同时清理catalog。未注入storage的stdio仍内存，浏览器平台文件reader及代理二进制还在补接；DNS预检不等同于实际连接绑定。
- B08 `business-progress.test.ts` 20/20、`locode-business-progress-store.test.ts` 11/11、`businessProgressService.test.ts` 14/14通过，bridge类型检查通过。公开stage不能注入完成证明；自动checkpoint使用原生CAS，未知回执不重放。原操作明确未派发/被拒绝，或已确认提交后计划发生外部修改，均保留原stage审计并进入冲突，允许显式读取并绑定新基线。
- B10（修正前历史范围）`businessMcpServer.test.ts` 12/12，通过实际SDK→HTTP→Bubble隔离夹具；web-api完整222/222通过。MCP/web-api类型与格式检查通过。覆盖新turn与工具/表单提交并发互斥、失败begin保持旧历史、应用/租户/当前用户与撤权围栏、查询图表来源、参数CAS和未知提交不重放。上述结果在2026-10-12用户澄清后不再作为当前B10验收。

这些验证没有调用真实业务接口、修改角色授权或发布应用。B09的验收接线和B11 API profile仍在实施；最终模型成本、真实平台运行与跨入口闭环不由上述夹具替代。

## 2026-10-12 B10 修订实现检查

- 按用户澄清，删除独立 `locode-business-mcp-server` 启动器、工具目录、Bubble HTTP adapter、Node/browser 导出和对应测试；Bubble 的 `apps/web-api` 内部 AgentBubble 运行时不变。
- `pnpm --filter @local/claude-code-agent-locode-mcp test`：829项，828通过、0失败、1项因Windows符号链接权限不可用而跳过；新增 Browser Runtime/MCP SDK Server 同任务协议夹具通过。
- `pnpm exec vitest run test/locode-host-capability-parity.test.ts`：14/14；已构建的 `pnpm --filter @locode2/mcp test:stdio-built`：2/2，覆盖 64KB Validate/Diff/Stage 的真实 stdio CLI 子进程及 Bubble business persona 不暴露。
- `pnpm --filter @local/claude-code-agent-locode-mcp build` 通过；`pnpm test:exports` 的 package exports smoke 通过，并确认业务 MCP 服务及工具定义不再从 Node/browser 包导出。
- 固定任务 SDK linked transport 证明同一开发任务的需求来源、应用上下文、计划 revision、Markdown stage/commit 和 fileId 回读合同一致；当前服务是隔离模拟 fixture，且 stdio CLI 子进程测试没有和 Browser 任务配对。Browser 页面测试执行器与 MCP 服务端执行器仍不同；不将 `freshAcceptanceVerified=false` 的记录称为验收通过。B10 还需现场同任务的真实 stdio CLI 与 Browser 对比、原生回读及授权/验收证据。

可选清理：删除Git忽略的测试PDF缓存被自动审批拒绝，文件已保留；该拒绝与功能实施无关，未尝试绕过。

## B07 / B08 后续集成与身份恢复

- 已完成授权平台文件reader、代理原始PDF/Word字节和现有模型真实搜索trace/usage接线；真实提取器经HTTP代理字节夹具回归，不能以UTF-8正文伪造PDF。HTTP搜索/trace/admission专项44项通过。
- Panel新建、历史列表、会话恢复和附件恢复均使用当前native userCode的owner fingerprint；旧记录仅有可信userCode时要求一致，未知/矛盾归属保留数据并拒绝自动载入。当前用户切换清空旧可见会话并dispose旧host，旧stream不能重新填回；归属相关58项和真实Panel切换1项通过，bridge类型检查通过。
- 共享进度projection22、store14、原生progress service14、实际host14项通过。本轮可信执行回执可随明确绑定后的checkpoint保存；导入/重启的历史通过不变成当前验收。未知写入不自动重放；已提交回执先保留原stage，再处理外部计划修改冲突。
- `Get-ChildItem test -Filter *.test.ts | ... node --import tsx --test`（web-api包内，逐个传入文件路径）完整237/237通过，替代前述222项的当前回归范围。

## B09 跨入口验收回传

- `run_saved_test_cases`、`artifact_publish`和`publish_table`复用已有执行器，新增可选严格`acceptancePlan`基线，绑定本轮真实native回执后只生成可审阅`progressStage`；没有自动提交计划、复制账本或通过公开参数注入证明。错版本/不可读计划不会重放原业务动作。
- lastRun元数据与完整实现/用例定义版本分离；结果写回用原生CAS。缺失原生draft不再制造空工件基线。API执行结果携带真实native目标及来源；500、静态或sandbox结果不能冒充实际成功。发布独立回读只证明published层，DB物理/业务运行分层。
- MCP完整808项：807通过、0失败、1项Windows符号链接权限跳过；日志`locode-www/vendor/claude-lib/.b09-mcp-final-tests.log`。TestCenter97项、shell14项、core/projection/store/ontology/host92项、workspace21项通过；相关类型/构建及浏览器Node builtin边界检查通过。
- 页面简化预览依然不作运行证明，正接现有真实页面引擎的显式run。真正审批实例与业务记录双终态尚未现场验证。

## B10 / B11 分发与格式缺口修复

- 修正前历史：公开`@locode2/mcp`曾有`locode-mcp business`子命令，复用独立业务SDK server，保留13个业务工具的固定应用/原生身份边界，不混入开发工具；包测试13项、manifest3项、业务SDK12项通过。2026-10-12按产品范围更正已移除，不作为当前B10能力或发布目标。
- 将MCP和Skills两个4.0.0 tarball安装到仓库外临时目录（离线安装、精确版本、非symlink）后，实际安装命令的开发/业务stdio2/2通过；hash保存在`locode-www/.agent-runtime/business-mcp-package-validation-final/hashes.json`。未发布npm、全局安装或部署服务。
- 首个实际模型试验暴露保存格式问题：editor持久格式是顶层`kind/config`，此前profile使用编辑态`data.kind`，旧静态校验接受`nodeType`别名。现共用strict persisted-shape门禁，更新Skills和活动fixture，不对模型产物自动归一化。Schema完整3564/3564、API profile18/18、实际host14/14、Skills79/79通过，契约漂移为0，相关MCP/bridge类型通过。

## B12 实际模型评测与执行限制

[第一批配对评测](evaluation/README.md)保留原始产物、请求、父子usage和追加更正。单代理12次模型请求/115.3秒，但文件未满足canonical保存格式；profile18次请求/360秒有界中断且无产物。第一个批次未冻结dirty源码字节，仅为诊断，不证明成本、效率或质量改善。

复测脚本增加实际源码/分发文件hash、分会话Skill加载、父子全部usage与缺失终帧、目标路径写入观察及明确超时。检查者又用无害反例确认注入宿主函数的Node VM可访问宿主process，因此撤回“隔离Node VM”说明；计算观察不能证明文件/网络安全。原始证据保留，安全执行修复或明确unavailable后才继续语义观察。

## B14 调度修复与本轮运行时广域回归

Max/Claude QueryEngine与Mini/Pi统一使用公开`partitionDelegationToolCalls`，仅host代码可设置`managedDelegation`，且工具effects必须为workspace:none、external非write。相邻受控委派由既有coordinator限制活跃数、队列、嵌套和累计委派；普通工具逐个执行，写/提交/发布未标记。API/Page两个typed delegate接线；API pilot仅在开发人员明确请求时使用，未根据首轮失败默认推广。

- 实际typed API dispatch14项通过：两不同目标确实同时启动、未标记工具仍串行、普通写入边界、同目标CAS胜负不覆盖、独立成功/失败及取消活跃/排队、Max/Pi各自trace/ledger完整。
- Pi runtime/recovery/budget92项通过；core/node构建、bridge/Pi类型通过。
- 根运行时当前完整 `node node_modules/vitest/vitest.mjs run --config vitest.config.ts`：109文件、1301/1301通过；此前1129项是早期证据。本轮包含新增资料、会话归属、计划和managed delegation。
- `node test/package-exports-smoke.mjs`：新增API工单与共享调度Node/browser公开导出通过，完整浏览器打包仍使用已有host manifest adapter；`node scripts/check-locode-skill-contract-drift.mjs`四域内容0漂移。
- TestCenter新增真实engine与既有antd组件依赖后，`pnpm install --frozen-lockfile`成功，resolution skipped；lock仅增加9行importer链接，没有重算snapshot。此安装不表示前端测试通过。

模型并发评测尚未运行，不将调度反例或active上限当吞吐收益。

## B12 修复后第二轮真实模型结果

`node --import tsx <evaluation绝对路径>/api-paired.mts <api-paired-002绝对路径>`运行完整配对，随后追加`summarize-pair.mts`结果，未修改原始产物。使用同一glm-5.3/medium、同一需求/本地native夹具与限制，实际源码/分发hash在两arm保持稳定，路径写入观察通过。

单代理91,559ms、12次请求，profile305,364ms、22次请求（父11+子11）。两者canonical静态校验、保存格式、身份/模块/路由、start→script→end及显式返回均通过。完整终帧无缺失；新输入token23,888对48,372，输出5,959对14,792，缓存读取196,864对315,456，缓存创建未报告而非零。没有冻结价格，不宣称计费收益。

原评测器18计算case全部unavailable/执行0次。后续独立浏览器Worker观察只读取原产物与冻结18case，作为额外执行环境证据保留；发现单代理未拒绝非数组输入，profile还接受字符串数量/价格/折扣，不能将静态通过当需求行为通过。当前样本未证明效率和准确率收益，因此API pilot不默认推广，其它领域profile按B13门槛暂不扩展。父子重复读取参考和模型修复均保留在总耗时和用量内。

8项受影响类型检查（core/node/MCP/web/bridge/web-ui/web-api/Pi）均exit0；TestCenter真实引擎新增后整包111/111、engine lifecycle13/13、两个包类型和PluginContext边界通过；mounted source与原生版本的trusted绑定仍在接线，当前页面运行outcome仍unavailable。

## B12 恢复边界与 B14 累计委派检查

复用生产 Max/Pi typed API dispatch 增加累计 root 委派上限反例：上限1时，两个相邻受控委派只有一个真实 child/一次本地提交，另一个保留明确拒绝的父账本回执，不绕过累计预算，也不产生原生写入。`node node_modules/vitest/vitest.mjs run --config vitest.config.ts test/managed-delegation.test.ts` 16/16通过。

本轮恢复专项同时执行 `test/recovery-matrix.test.ts` 14/14、`test/runtime-compaction-budget.test.ts` 21/21、`test/batch-progress.test.ts` 37/37。覆盖压缩/重建后版本和身份变化、读取失败、未知保存回执只读核对、暂停后不自动重启模型或重放写入、完整要求与历史证据保留。此前Pi同一恢复矩阵与运行时预算已在92项检查中通过。这里是运行时和隔离夹具证据；API writer本身没有原生保存/发布工具，原生commit未知恢复由共用stage服务验证，不声称发生过真实审批或数据库副作用。

## B09 最终页面与审批接线；B15 本地广域回归

PC页面使用真实engine/Ant Design事件/state/lifecycle执行。私有当前run观察绑定完整页面与用例定义、实际VFS owner/app/gen、前后native源码及实际加载的Gateway定义；本次executeFile参数唯一映射native API remoteId，回执目标必须一致。普通JSON、伪passed/history/lastRun、本地未保存定义、错API回执、取消或未知调用均不能获得本轮runtime通过，不重放实际调用。TestCenter13文件113/113、core evidence44/44、native page caller6/6及相关类型通过。nested/mobile/扩展resolver等未支持执行与无可信host的stdio页面验收仍unavailable。

审批新增共用 `mcp__locode_flow__verify_approval`：仅原生GET回读当前app/resource/metadata/published flow/node/instance/业务主键记录；现有ACL、版本和依赖双读，绑定既有业务ledger及可选acceptancePlan，输出可审阅stage，不自动提交。实际双终态支持正常完成C、明确`reject:end`拒绝终止F；route/toStart/toPrev/不明确策略均unverified。14/14反例、相关MCP168/168、真实host14/14、bridge类型通过；这是隔离原生服务夹具，尚无现场两账号审批证据。

源码/Skills/dist收束后，完整MCP `node --import tsx --test test/*.test.ts` 828项：827通过、0失败、1 Windows symlink权限跳过；完整根运行时110文件1316/1316通过。新增页面capture/clone/fingerprint Node/browser公开导出通过 `node test/package-exports-smoke.mjs`；根页面小编辑强制委派提示已与Mini/Skill统一，现有prompt9/9通过。实际源码稳定后启动B14固定1/2/3模型实测，尚不记录完成或收益。

UI资源59个双语集合通过；新增页面执行器4个机器诊断码按精确文本分类，固定TestCenter界面文案已本地化。`check-ui-i18n.mjs`仍报告3条既有Pi策略/模型选项英文诊断，不宣称完整UI gate通过。完整工作区递归检查的既有依赖环仍不计本轮通过证据。

## B15 最终分发候选与仓库外安装

最终候选证据保存在 `locode-www/.agent-runtime/b15-release-candidate-20261010-1338-config-3e11c9/` 的 `result.json`、`commands.json`、`hashes.json`；源码/分发冻结快照由此前显式build阶段保留。Skills prepare、MCP prepare和原esbuild CLI均exit0；pack使用已安装pnpm CLI的`--config.ignore-scripts=true`，按原发布规则将workspace依赖转换成精确4.0.0。首次裸`--ignore-scripts`参数不受pnpm支持，失败原记录保留在1335目录，未修改源码/锁；第二次使用新目录，不覆盖失败。

两个精确tarball离线安装到 `C:/Users/codef/AppData/Local/Temp/locode-b15-candidate-BvEd2Q`；实际installed CLI开发/业务stdio2/2、综合 `test-locode-release-candidate.mjs` 1/1通过。检查仓库外、非symlink、精确版本、无workspace发布依赖、11项canonical/native Skill digest；综合stdio还观察160000字节工件、4次fixture commit、2次fixture菜单写、发布预览无自动发布和5次纯布局无后台调用。这些写入只在隔离模拟backend，未对真实平台执行业务或权限操作。

MCP SHA256 `046ec23a099dd03878c8f24d1429d27fba5593b12200687edc75451bc08a4b59`；Skills SHA256 `2130820b7c7dcdd3dde4410bfcee867194f7fdaaeb23393ce06678ec78efc9b4`。最终逐文件source/dist和lock与冻结一致，锁SHA256 `13a999b466ccd4a232a57aebfe3dc71af8305bd97086f0f54c7c1a6f47377da9`。没有npm发布、全局安装或真实部署。

独立 [本地收束审阅](local-convergence-review.md) 未发现新增必要代码修复；剩余现场义务见 [现场闭环准备](field-acceptance.md)。B14模型并发试跑仍进行中，不以本地安装通过宣称全部计划完成。

## B14 三组真实模型完成及独立观察

最终 `api-concurrency.mts --run <api-concurrency-001绝对路径> 1,2,3` exit0。使用已冻结glm-5.3/medium、三个独立报价目标及既有生产typed dispatch/coordinator，三组sourceStable均true，没有原生写入、发布或业务调用。原始证据及口径见 [评测README](evaluation/README.md)。

| 并发 | 整批ms | 请求（父/子） | 有效结构交付 | 新输入/输出/cacheRead tokens |
| ---- | -----: | ------------: | -----------: | ---------------------------: |
| 1    | 429395 |    35（6/29） |          2/3 |       76028 / 33254 / 396480 |
| 2    | 273611 |    34（6/28） |          1/3 |       69795 / 32609 / 405632 |
| 3    | 172171 |    35（6/29） |          2/3 |       65278 / 30432 / 395520 |

全部104请求各有一个terminal，三字段usage覆盖各组35/35、34/34、35/35；缓存创建与金额未知。独立复核按原请求、父子账本、interval和真实本地写入重算。2档labor因原生name/module/routeUrl不满足工单而三次写前拒绝、没有产物，不是预算耗尽。三个静态失败的最终optDesc超256 UTF-16，1档labor返回配置键另有尾随空格；失败不以中间合法稿或child完成状态改为成功。

Worker批次观察runner离线6/6、strict类型及格式检查通过；在同一冻结assessor/gold和原样产物上实际观察5目标90例，有效20/20匹配，非法8次接受、62次抛错，超时/unsupported均0。CSP/constructor/network sentinel/descendant loop反例通过，sentinel和context请求0；原有14文件前后hash一致。3份静态失败及1个缺失目标明确未观察；机械满足18例的2份仍需错误意图审查，nativeSemanticAcceptance保持unavailable。

三组未达到完整结构交付，且有非法输入失败。保留默认3/一层嵌套、不试3以上、不推广其它领域profile；不能用较短耗时宣称同质量效率提高，API仅显式pilot。未重新运行模型、修改gold或覆盖失败结果。

B15本地实现、广域回归、精确分发安装及独立审阅已经收束。F01～F10现场需要指定隔离应用/租户、数据库资源/设计文档和双角色测试账号，当前尚未提供；现场运行、审批、权限访问及跨入口接续均不记通过。Bubble通过应用内运行时验收；“业务 MCP 展示”不再是验收项。完整工作区依赖环、3条既有i18n诊断和Windows symlink跳过仍保留，不被局部通过覆盖。

[独立计量终审](evaluation/api-concurrency-001/measurement-review-final.md)重新核对2682个生产/分发文件和Worker冻结的14个原有证据文件，摘要全部匹配；原阶段审阅未改写。root耗时包含runtime.dispose收尾，后验静态assessment和Worker另记。文档本地链接检查与最终格式检查通过，没有因说明性收束再扩大测试或重跑模型。

## 继续审计：生成规则与原生参数合同修正

发现两项真实遗漏：canonical validator限制optDesc256 UTF-16，生成参考此前未提供；typed writer此前比对extProps.parameters，而Java/API文档与原生API元数据的真实字段是extProps.params。已在三份手写参考集中补规则和字段映射；不改schema限值、不自动截断或归一化。writer现在只采用params，误字段即使与params同时存在也写前拒绝。工单内部parameters不改名，parser复用readReviewedApiMetadata验证原生描述符并原样保留，不复制另一套schema。

实际检查：

- Schema现有static boundary25/25；API writer20/20、生产managed dispatch16/16。非空query经真实canonical validator、gatewayDocumentToDraftFields与readCanonicalApiMetadata仍取得相同参数；旧字段拒绝0写，repair丢失params/body/responses/effect不能通过最终版本检查。
- MCP apiContractContext与apiDocumentation31/31；通过真实LocodeArtifactService.readApiWriterContext入口观察合法描述符/扩展注解原样保留、仅GET；OpenAPI name/in-only、body paramIn和数字statusCode拒绝，native请求0。
- MCP/bridge类型、MCP编译、3个Skill参考及相关源文件格式通过。Skills包79/79，四域契约内容0漂移。
- 新评测器、gold读取、Worker批次runner和并发harness离线18/18，strict类型通过；fake transport计量不是实际模型请求。新增完整native metadata检查未执行生成脚本。根目录首次使用裸tsx未找到loader、没有写入；改在已有vendor运行时执行后成功，没有新增依赖。

原assessor字节保存为 [assessment-source-before-native-metadata-fix.mts](evaluation/api-concurrency-001/assessment-source-before-native-metadata-fix.mts)，SHA256 bf36b78cb851547077bc9e4dadf356e4f144e0b58f135e9000e3a4a0101c0bbf，与原冻结及18个gold全文提取一致。两个原始目录只追加 [配对metadata更正](evaluation/api-paired-002/native-metadata-assessment-amendment.json)、[并发metadata更正](evaluation/api-concurrency-001/native-metadata-assessment-amendment.json)，原报告/产物/Worker/gold未变。旧参数列表全为空且无错误parameters字段，不能把guard缺陷当旧计算失败原因；8个并发现存产物metadata匹配，旧结构分母不变。single pair严格等值不匹配仅新增11个description，未改数量/类型约束；这不是native业务失败证据。

新分发候选证据位于`locode-www/.agent-runtime/b15-native-contract-fix-20261010/`。Skills prepare、MCP prepare/CLI build、精确pack及仓库外离线安装均exit0；安装目录`C:/Users/codef/AppData/Local/Temp/locode-b15-candidate-9xkMKU`，真实开发/业务stdio2/2、综合候选1/1通过。11技能canonical/native digests一致，160000字节工件、4次fixture commit、2次fixture菜单写、发布预览无自动发布及5次纯布局0后台写继续通过；只有模拟后台写入。

MCP SHA256 `8b0029d6dd128ac541dceac83ac541a5f9ecef2e0427c24f9c2e8c07925dbc3a`，Skills SHA256 `159c37867486e02d2d321fe3ca013c50875886b34674d9d4ae07a4fe120378ca`；source/dist在该候选build冻结后未变，lock仍`13a999b466ccd4a232a57aebfe3dc71af8305bd97086f0f54c7c1a6f47377da9`。旧候选/失败/model trace仍保留。此前1316运行时、827MCP广域为修正前证据，本次采用受影响专项，不宣称全树重跑或修复后模型收益。

现场只读审计已更正“没有候选”的理解：仓库有TestOnt01/Toftxj8v、UserA/UserB及check-1003历史范围；今日原本机目标不可用、公司许可只覆盖旧七接口/旧数据。当前IAB已登录编辑界面的部分信号已记 [现场准备](field-acceptance.md)，未刷新或调用保存/发布/办理/权限写入，F01原生身份/资源/版本/业务目录及F02～F10未验。后续缺的是当前B15隔离范围和新鲜原生证据，不能扩旧授权或重放原两流程。

## 当前UserD现场发现、DB应用目录修复与新候选

用户已指定当前UserD/TestOnt01，最新 [F01原生观察](field/userd-testont01-20261010/f01-observations.json)保留真实GET的身份/对象/版本白名单。`auth/currentUser` HTTP200/code0独立确认UserD / Uuxbgvbt；应用TestOnt01 / Toftxj8v的本轮generation=1、projectRevision=48，唯一关联资源为TestOnt01:H2，唯一设计文档为f57f68e259323e623ad0b5e256174a1f。第一轮模型以lastUpdator推断身份被拒的事实保留，不作为当前身份依据；这次版本读取也不替代下一次写入的fresh基线。

首轮暴露`list_resources`错误依赖租户总资源目录，导致应用已绑定资源可读而目录发现被拒。活动DB服务现改为应用关联资源目录，保留原生鉴权和显式资源选择；第二轮ShenBi UI的资源/设计文档发现取得一个资源、一个文档且未显示工具错误。该现场发现是只读能力证据；网络捕获截断不证明完整无写入，两轮近似UI耗时不记作效率收益。

本轮实现检查：

- 完整MCP `node --import tsx --test test/*.test.ts` 共839项：838通过、0失败、1 Windows symlink权限跳过。此前827项及721项结果保留为历史，不代替本轮结果。
- Skills分发专项在`locode-www/packages/locode-skills`执行`node --test test/entry-resources.test.mjs test/installation.test.mjs test/package.test.mjs`，16/16通过；11技能4.0.0分发校验通过。这不是16项DB业务运行测试。
- MCP `tsc --noEmit`及实际emit通过；在`locode-www`使用已安装TypeScript CLI与`vendor/claude-lib/packages/locode-mcp/tsconfig.json`，不新增依赖。DB修复涉及的12个文件Prettier/check通过。

新候选证据保存在`locode-www/.agent-runtime/b15-application-db-20261010/`的`commands.json`、`source-dist-freeze.json`、`hashes.json`、`result.json`和安装检查日志。Skills prepare、MCP prepare/CLI build、精确pack、仓库外离线安装及两项检查共8条命令全部exit0。安装到`C:/Users/codef/AppData/Local/Temp/locode-b15-candidate-qL5qnV`；两个包均4.0.0、非symlink、无workspace发布依赖，真实开发/业务stdio2/2、综合候选1/1通过。11技能canonical/native digests一致，160000字节工件、4次fixture commit、2次fixture菜单写、发布预览无自动发布及5次布局0后台写的模拟检查继续通过；这不代表真实平台办理或发布。

逐文件只读复核当前source/dist/manifest/lock共2548项与该候选冻结精确一致，无增删或摘要变化。两个tarball的SHA256和SHA512均与记录一致：MCP SHA256=`b7b138439369dde0803f95c030b062535b595158ddfb2cb1480118316dd9e789`，Skills SHA256=`a6a02e9764780d6ad168c31d5482be1e3fe75db66e8fa484c3505710c4fba6df`；lock仍为`13a999b466ccd4a232a57aebfe3dc71af8305bd97086f0f54c7c1a6f47377da9`。前一候选两个tarball摘要仍一致，新旧snapshot仅17个相关DB源码/Skills/分发文件变化、无增删；旧冻结记录不冒充当前源码，原评测、gold和历史失败不改写。

当前F01缺业务persona授权能力目录，F01/B15整体均未通过；新B15需求/计划/模块仍在生成，原生对象、版本和内容尚未独立回读，F02/F03不提前记成功。后续资料、物理数据库、页面/API/审批/权限/Bubble及跨入口行为按 [现场准备](field-acceptance.md) 留待实际验收，旧审批实例和未知写入不重放。

本轮说明性收束只格式四篇活动Markdown与新F01 JSON，未格式冻结评测文件。JSON解析及当前身份/未完成边界检查通过；本目录11篇Markdown的56处本地链接、30个目标全部存在，代码、URL和纯anchor排除。所编辑文件的Prettier/check与diff whitespace检查通过，未为文档检查重跑模型或广域测试。
