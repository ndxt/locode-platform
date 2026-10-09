# 2026-10-09 执行差量

本记录从计划提交 `c3ac32ae32f1abd55ec01a8214d5d47837d06300` 后开始。实际测试场景固定为公司 UserD / TestOnt01；SC6FB2 仅引用历史证据，不切换数据库或应用进行新测试。

## V01：已交付源码集成

入场 HEAD 为 `2a58f5d44d0ed6838fb3f0958f82c1e0a4b670fd`；并行任务随后提交 H2 session 修复，当前核对 HEAD 为 `768b28eb70a5c9d2c5bf32ee79e6f653d15530b8`。未将该提交存在当作后台已加载证据。

定向集成原隔离交付 `e0729a967d6d6025486637e77164706315fdbd22` 与 `9095d1cbb46048967eb430ccde09b3ff38d0bbc9` 的五个文件：anthropicModel、原投影测试、PageSchema、page-schema 指导、live-mcp-progressive-workflow 指导。保留后来新增的 PAT、uncertain-create 和 unknown 恢复规则。

- 不完整工具历史投影为 unknown/unobserved、do-not-replay；完整真实配对保持；不修改持久 raw history，不伪造结果。
- 页面 schema 与指导补充外层 moduleId，区分 embedded 正文与外层归属；不手工修改业务定义。
- 本次必要验证：投影 10/10、workflow 4/4、core check / check:browser、schema type-check、五文件格式与 diff 检查通过。未重跑历史 71 项全包。
- locode-www 根 `pnpm install --frozen-lockfile` 成功，57 个 workspace，锁文件无变化。首次缺失 `.bin` 命令没有计为测试；后续使用已有运行器验证成功。

运行入场读取到 8080 PID18152 / JDK17，配置来源为主 application.yaml，静态目标为公司开发库 locodetest、Redis cache/session 关闭、H2 session、rate-limit 默认 false。未输出或哈希秘密配置。后台 JAR SHA256 为 `bb55059a077848deb6147e318112fd7bb1d90185df7b63c801360fc5f54e901b`，修改时间 `2026-10-09T01:52:14.7849587Z`；不代表当前 HEAD。

2026-10-09T05:35:27Z 与 05:41:19Z 原面板观测：既有公司 session `session_0070afba-21ff-43af-b2a2-8303bd5c6cff`，claude / zhipu / glm-5.3 / medium，thinking 开、子代理关，running=false、待许可 0、活动子代理 0。写者字段未暴露，保留 unknown；没有据此停止后台。

五文件热更新后出现新的通用加载故障：13:43:35–13:43:36 报重复 createRoot 及 removeChild NotFoundError，原 IDE 根节点空白。CDP 未观察到新的 Page.frameNavigated，未调用原标签 reload/goto。当前源码集成已验证，**运行加载仍未闭合**；不得据此派发失败业务批次。

定向修复 shell 入口：公开 React root 保留于 Vite hot.data；dispose 只使旧异步启动失效，已持有 root 时不再次 prepare/render/unmount；Root 组件独立保留 React Refresh 边界。5/5 jsdom 生命周期回归（包括真实未保存 state、旧启动 resolve/reject、dispose 和 locale fallback）、shell 类型检查及格式检查通过；独立源码复核无阻断风险。语言副作用仍由原 locale bootstrap 自己控制，本补丁不伪称能回滚语言请求。

旧入口没有公开 root 引用，首次迁移不能安全恢复已经空白的树。已请用户在原标签手动刷新一次；不创建新会话、不读写 React 内部字段。补丁与实际 HMR 加载/状态保留是不同层，后者尚未验收。

五文件集成及本次差量已提交为 `07a573b82`；原 origin/master 推送一次被 non-fast-forward 拒绝。随后只 fetch 核对远端新增 `d194bd8ae`（三个 CSS 文件），未 force push、未切分支，等待源码收尾后正常同步。

## V02：成功 Skill 无进展与文本预算不能硬停止

只读定向诊断用时 16 分 11.176 秒，未重读全部历史 Trace。隔离夹具复现：13 次 alreadyInContext 成功 Skill 未触发已有失败守卫；脚本模型在文本 15 请求限制下仍完成 17 次普通模型请求 / 16 次 Skill。夹具没有真实模型、HTTP 或 SQL 请求，不计原生验收或模型成本。合法参数变化、contextPatch 变化和正常冷却反例保留。

私有实际诊断回执 `v02-successful-Skill-noop-and-main-budget-diagnosis.actual-20261009-01.json`，SHA256 `7545dfb0908626fdbd4a48d2403e2914f32bed29b97d1c8ed7c778a392aedded`；隔离回执 `v02-loop-guard-minimal-isolated.actual-20261009-01.json`，SHA256 `1756d19c46e4e575b75771966c86a57cf1dbcdce92af7f2ee568337e094a0a7a`。文件位于原私有 acceptance 目录，未纳入仓库。

已实现可选的单次发送请求数/时间硬边界与首输出超限停止，不改变常规发送默认值；不把 Skill 全部声明为只读。只统计完成的普通模型请求（含 required-tool retry），第15次合法工具动作与回执保留，再请求前停止；10分钟覆盖模型、许可等待，finally 清 timer，下一次普通发送不受污染。单次 arm 绑定现有 SID 和 claude 宿主、只消费一次、不持久化偏好，宿主替换清除；Pi 对不支持的策略在零模型请求时明示拒绝。

独审指出并已修正两项边界：首个 max_tokens 只有工具参数、text 为空也保存不可执行 assistant 终态/usage/reasoning，不恢复、不重放；非法预算不清原 checkpoint 或持久账本。当前定向 core 13/13、bridge 4/4、Pi 7/7，相关许可/未完成写入生命周期 2/2（其他13例未选中）通过；core/browser 类型、core 构建、node 类型产物、bridge/Pi 类型、格式和13文件 pins 通过。权威私有封存回执 `v02-per-send-hard-budget-implementation-review.v02.actual-20261009-01.json`，SHA256 `9d74db000b22da8ce9024de842f89f0cb51b3462bae29aa8c6d1d27ed420a94f`。

三次真实无变化的有效上下文判断仍未完成，现有公开快照加 UI Stop 不是第三结果处的原子停止门；cap15 单独不能解锁真实抽验。没有宣称该循环问题已解决，尚无真实作者抽验、新 Trace 或新增模型费用证据。

## V03：当前公司发布与权限层

05:38 与 05:54Z 的 localhost 同源 GET 确认 UserD / userCode `Uuxbgvbt`。当前四个原页面均可读取正式定义（HTTP200 / code0），均为 published 且草稿摘要与正式摘要一致，详见 [当前层回执](06-company-current-layers.actual.json)。LIST 与 REVIEW 的旧未发布状态已失效。

LIST 的当前正式摘要为 `3518bca4181e6a1915a2ff30131b828412ca56589d3a36f76cbd766e60c44fa0`，发布时刻 2026-10-08 14:16:13；没有重放原 stage `locode-stage-muo8lcfr-6be95b3e5e3ff` 的发布 POST。旧 500 回执的归因仍 unknown，不能将后来正式版本的存在写成原 POST 已确认成功。

在新增临时门户标签以现有 UserD 登录态打开正式 LIST，显示两个“未知组件: div”。点击一次“查询”发出原只读列表请求 `/apis/locode/dde/run/6ee970ec815ef310114b71?pageNo=1&pageSize=10&sort=createdAt&order=desc`，HTTP200 / code403，明确要求 role `1nu6k7tu`；页面显示拒绝原因。这是当前权限拒绝证据，不能把空表计为成功，也不扩权。原 IDE 标签保留。

当前 LIST 两个 div、DETAIL 一个 div、REVIEW 两个 div 仍在正式定义。未人工改业务 JSON、未调用保存/提交/流程决定、未增加第三实例。发布层闭合不提升父项或原生用例分母。

06:02Z 当前七个原 API 在 UserD 58 项授权中均没有匹配。REVIEW 草稿的外层 moduleId 仍为 null；页面 schema 描述与参数合同明确是 UserB 的 pending 审批详情/动作入口，id 与 nodeInstId 必填。同意/驳回均显式 POST 且需确认；初始 watcher 只调用审批详情，允许独立只读页面核验。

临时门户标签手动传入既有同意终态业务 ID `b8428e854d174094b16757de3d0f2029` 与原节点 `3116d3abbe94450a9f074a49a6b1c8da` 后，实际只读审批详情 GET 带上正确业务 id，HTTP200/code403，要求 role `43txdi43`。页面显示两个 div 未注册与空详情卡，未点击任何同意/驳回按钮。这个手动传参测试不证明待办自动导航或 nodeInstId 已正确注入，不复办原流程。

06:04Z 原保存 API 当前 canonical 草稿回读：route `/ve-req/create`；仅 itemName/quantity/purpose 三项请求字段，新建固定 draft，图节点 callParams.updateType=`new`。终态修改合法入口仍缺，未用 create/管理 PUT/SQL 填 `terminal-create-update`，公司原生结果保持历史19/20。

## 当前运行准备差量

用户已在原标签手动刷新恢复面板。06:05Z 验明相同公司 SID、UserD / Uuxbgvbt、glm-5.3 设置和零许可；06:12Z 只读检查已挂载的原宿主实例（没有新建宿主）得到 sessionSending=false、activeSend=false、writerLeaseCount=0、活动子代理0、92工具。旧“写者未暴露”快照保留其原时点 unknown，本次新证据单独闭合当前宿主写者层；不外推所有项目。

源码集成 `07a573b82` 和 HMR 修复 `671620f77` 已随正常合并 `fd3d5e0a7` 推送原 origin/master；远端只新增三个 CSS 文件，无强推。旧静态 clientBuildId `2a58f5d44d0e-2026-10-09T05:27:17.517Z` 不作为当前 HEAD 加载证明；已挂载 QueryEngine 方法可观察到预算/deadline实现，但最终封存版本仍需运行核验。

复用原三个固定 SELECT 的 JDBC 夹具，06:16Z 成功确认当前开发库 locodetest、只读事务、运行中的版本操作0、TestOnt01正确项目/租户（revision41/generation1），rollback 后退出。实际回执 `v01-company-jdbc-20261009-01/company-startup-fixed-readonly-preflight.actual-20261009-01.json` SHA256 `81f1b365bc3be32b36c4ce064474c37f85f681ee2380e063828a7e0ecdd599e8`。首次复用路径 slash 不一致被 pins 门拒绝，发生在读取配置/TCP/SQL 前；修正两项路径后只执行一次三个 SELECT。没有启动 VPN、执行 DML 或输出/哈希配置与凭据。
