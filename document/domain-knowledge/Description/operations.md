# 领域中心运行与授权

用户从 5173 的 `/home` 进入 `/specialty`。Cloud 的领域中心和子页位于 `/locode/shenbi/specialty` 下，旧链接由代理重定向。前端由现有 Web 宿主加载，页面、检索和维护客户端位于 `locode-www/specialty/`。开发环境将 `/apis/locode/specialty/<action>` 转给 8080 的 `/apis/specialty/<action>`。生产使用同一门户的 Java 代理前缀。Java 采用 `net.locode.platform.specialty` 的 Controller、Manager 和存储实现。

## 配置知识卷、内容仓库和具名权限

领域中心是主 API 的可选模块，由 `net.locode.platform.config.SpecialtyConfiguration` 统一装配。公司 `default` profile 显式启用，其他 profile 需要时可设 `LOCODE_SPECIALTY_ENABLED=true`。设为 `false` 后重启，主 API 跳过领域接口、知识仓同步、发行恢复与索引轮询。独立定时任务进程不装配领域模块。[后端配置](../../../locode-background-apis/src/main/resources/application.yaml)

下面是隔离试点的配置示例。网页维护权限与模板中心统一，由平台在 `system` 租户查验当前用户的角色。[模板中心权限](../../template/Description/contracts.md#入口和权限)

```yaml
locode:
  specialty:
    enabled: true
    archive-dir: /srv/locode/specialty/catalog/private
    catalog-repo-dir: /srv/locode/specialty/catalog/content.git
    git-mode: local
    git-branch: main
    access:
      tokens:
        "[editor-token-id]": [editor]
        "[publisher-token-id]": [publisher]
```

领域中心使用平台数据源及 Elasticsearch 连接，启用领域中心前准备五张表、与 SQL 身份一致的受限归档、已核验的 Git 裸库和索引代。两处文件目录使用独立路径。新实例按[安装与验证手册](../../../locode-background-apis/scripts/db/specialty/README.md)建立空目录和首代索引，再通过门户与 MCP 核对首条发布结果。公司试点的备份和转换记录见[当前版本切换验收](../process/current-catalog-cutover-20261126.md)。

| 配置（前缀 `locode.specialty.`） | 用途及默认值 |
| --- | --- |
| `enabled` | 缺少配置时关闭。启用后，主 API 提供公开检索、维护和项目投稿，并运行发行恢复与索引任务。 |
| `maintenance-read-only` | 设为 `true` 时冻结网页和 MCP 业务写入，仍可核对已保存的记录。冻结备份前另核对在途发行。 |
| `archive-dir`、`catalog-repo-dir` | 受限归档及专用 Git 裸库，默认在 `${framework.app.home}/specialty/catalog/` 下，分别为 `private`、`content.git`。平台根目录未设置时取 `${user.home}/.locode`。 |
| `git-mode` | 默认 `remote`。上例的 `local` 用于隔离演练，仅写本地裸库。 |
| `git-url`、`git-branch` | 正式服务接受指向指定 GitLab 仓库的 HTTP 或 HTTPS URL，默认 `http://gitlab.centit.com/gitlab/ctm/centit/specialty.git`。目标分支默认 `main`，远端已有分支时应核实实际发行分支。 |
| `git-username`、`git-token` | 后端从 `SPECIALTY_GITLAB_USER` 和 `SPECIALTY_GITLAB_TOKEN` 读取 Git 服务凭据，用户名默认 `oauth2`。 |

主 API 的 `application.yaml` 已配置内网仓库和 `main` 分支。部署可通过环境变量提供令牌，也可在运行 Java 的账号下创建 `${LOCODE_APP_HOME}/config/specialty-git.properties`，写入 `SPECIALTY_GITLAB_TOKEN=<服务令牌>`。未设置 `LOCODE_APP_HOME` 时，文件默认位于 `~/.locode/config/`。该文件由运行账号单独保管，Unix 权限设为 `0600`。Java 启动时加载配置。[后端参数文件](../../../locode-background-apis/src/main/resources/application.yaml)

**公司环境启动检查。** 主 API 在公司默认 Spring profile（`default`）下启用领域中心且 `git-mode=remote` 时，每次启动都会检查 `catalog-repo-dir`。目录缺失或为空时，从配置的公司 GitLab 知识仓完整克隆裸仓。已有裸仓时，仅快进更新配置的发行分支，保留该分支的完整提交历史。

若克隆或同步失败，主 API 会终止本次启动。查看 Java 启动日志，核对知识仓路径、目录权限、GitLab 连通性和服务账号读权限。若本地发行分支无法快进到远端，请仓库维护者核对发行历史后再启动。启动成功后，从 5173 的「领域中心 → 知识分类」选择一个行业，确认「知识检索」能列出该行业的条目。[Windows 公司环境一键重启与日志位置](../../operations/Description/operations.md#windows-公司环境一键重启)

领域服务使用知识仓的 `main` 分支，服务账号需要读取和快进推送权限。是否开启 GitLab 分支保护由仓库维护者决定。服务读写 Git 的身份与编辑、删除候选及发行的个人身份分别配置。[指定知识仓库](http://gitlab.centit.com/gitlab/ctm/centit/specialty) · [一期存储布局](domain-knowledge-storage.md#2-部署位置与目录约定)

## 当前可用的操作

- **公开浏览。** 访客可以查看分类、检索当前公开知识，并按条目 ID 打开正文。可按客户的组织类型、企业所有制和企业规模组合过滤。例如选择「企业」及「国有」可查国企案例。标签、公开来源和正文由有效发行提供。知识库为空时展示空目录。
- **Web 维护。** 使用现有平台会话登录。当前用户持有 `system` 租户的 `tenantOwner`、`tenantAdmin` 或 `resourceAdmin` 任一角色时，可在 `/specialty/manage` 编修候选。维护者核对来源和公开范围后，按当前修订删除未发布候选，或按当前修订和内容摘要直接发布。维护者可通过具名网页操作撤回当前发布的条目。
- **外部 Agent。** 维护者在 `/specialty/manage` 打开“Locode MCP 配置”，使用与 ShenBi 相同的向导为 Codex、Claude Code 或 OpenCode 创建专用令牌。Java 签发 `locode:specialty` 令牌，并在调用时复查持有人当前的 `system` 租户角色。该令牌限于领域接口，支持编修、删除未发布候选和按准确修订及摘要直接发布。外部 Agent 的候选读取和写入仍受材料使用许可约束。
- **Java 持久化。** 网页和 MCP 从 ES 检索当前公开条目，按 `entryId` 由 Java 从 SQL 确认的 Git 提交读取正文及其引用的公开来源卡。每个条目在 ES 中最多有一条记录。工作台按 SQL 状态、时间分页读取候选，受限内容另按许可与摘要回读。

在“新建草稿”页可逐个载入本地候选 JSON。载入会填写当前表单，核对后点击“保存草稿”才登记候选及其受限快照。从“知识维护记录”打开草稿可查看条目、来源和差异，再选择删除或直接发布。

网页和外部 Agent 都按同一成条标准整理资料。批量整理先确认本批范围并记录各数据集、规则的去向，发布后按计划检索并回读。[领域知识成条标准](authoring-standard.md)

维护人员可在知识详情的最新版本点击「编辑分类信息」，选择或新增行业和业务标签，并调整客户类型与来源地区。填写省级行政区或省／市，例如 `江苏省/南京市`。点击「保存并发布」会依据当前版本和摘要发行一个后继版本。服务沿用该条目的业务正文和来源依据，同时为该操作保存发行回执。

**三类入口的运行建议。** 外部批量编修和直接发布走具名 MCP 委托。现有完整网页编修保留为低频备用，沿用原权限和接口。网页的日常维护使用现有 `entry_metadata_publish`，按字段白名单修订当前条目的行业和业务标签（含本条所需的新标签定义）、客户类型的三个维度及来源地区。可选客户属性和来源地区依原接口设置或清空。未来新增可编辑属性需先登记字段、校验规则与清空语义。正文、适用条件、有效期、来源证据与锚点、知识关系及生成目标等由内容编修流程处理。二期由项目人员在版本发布页发起申请或更新，通过内置 ShenBi 对话提炼、查重和修订，确认最终清单后提交，审核使用具名网页会话并复查 `system` 租户的 `tenantOwner`、`tenantAdmin` 或 `resourceAdmin` 角色。领域 MCP 的发布委托只用于领域维护；项目投稿的批准由上述审核人在网页完成。工作台继续提供 MCP 配置、结果查询与具名撤回。实施及切换边界见[领域中心的三种更新入口](domain-knowledge-design.md#领域中心的三种更新入口)。

### 项目投稿与审核

项目发布页按来源应用的实际租户校验项目权限。领域中心的“维护工作台 → 项目投稿”向 `system` 三类维护角色开放。两端使用同一单号、修订号和逐项结果。已发布知识的公开检索及精读接口允许匿名访问。

| 入口 | 方法及路径（相对于平台 API 前缀） |
| --- | --- |
| 项目版本、申请状态和历史分页 | `GET /specialty/submissions/application/{app}` |
| 申请更新时读取本项目历次投稿关联的现行公开条目 | `GET /specialty/submissions/application/{app}/linked` |
| 确认提交、同轮补交、查看项目结果 | `POST /specialty/submissions/application/{app}`、`GET /specialty/submissions/application/{app}/{id}` |
| 审核队列，以及逐项读取和保存决定 | `GET /specialty/submissions/review`、`GET /specialty/submissions/review/{id}`、`POST /specialty/submissions/review/{id}` |
| 确认发行已采纳项，或续办中断的发行 | `POST /specialty/submissions/review/{id}/publish` |

素材由 ShenBi 使用普通工作区文件和附件工具读取。整理结果通过 `submission_preview` 写入当前项目已有的浏览器草稿。排查“整理后看不到条目”时，先在整理所用浏览器和项目中回读草稿，查看是否返回了无可成条的原因。提交成功后，从版本页的“查看领域知识申请”读取服务器收件结果。[本地草稿实现](../../../locode-www/packages/editor-plugins/app-settings/src/submission-draft.ts) · [投稿 HTTP 控制器](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/controller/SpecialtySubmissionController.java)

项目人员确认一次即可提交整张申请。提交表单等待响应时可按原单号、修订及相同内容重试。审核人点击一次发布，后台将所有采纳项合为一次发行，项目人员在申请详情查看回执和各项去向。请求中断后按原操作号核对结果。[投稿与批量发行设计](domain-knowledge-design.md#逐项决定私有归档和批次回执)

## 外部 Agent 使用

将向导复制的配置合并到本地 Agent 的用户级配置并重连。领域连接名为 `locode-specialty`，通过 stdio 启动同一个 Locode MCP 包，并使用 `LOCODE_MCP_USAGE=specialty`。现有项目开发连接名为 `locode`，两项可以并存。领域配置使用当前门户的 API 代理，无需选择项目、安装项目 Skills 或设置项目连接状态。客户端可用 `tools/list` 查看已授权的 `mcp__locode_domain_knowledge__*` 工具。运维也可以继续使用项目 PAT 加 `access.tokens` 显式委托的方式。[包准备与配置验证](../../mcp/Description/development.md#领域中心向导)

编辑者输入获准共享的定位、许可和可选摘录，登记来源或直接创建候选。对已有条目确定基准版本，起草修改并预览差异。用具有发布委托的客户端按确切版本发行，或由具名维护者在 `/specialty/manage` 直接发布。用同一 `entryId` 分别从匿名门户和 MCP 精读，核对返回的版本与内容摘要。可用合成审批案例在隔离知识库中验证连接和编修操作。正式业务材料的处理和公开范围须由资料权属人确认。[合成候选示例](../../../locode-www/specialty/examples/approval.json)

持有编辑和发布委托的 MCP 可调用 `entry_source_region_publish` 批量补录同一个来源地区。先逐条核对来源，保存最新版本引用和摘要。每批最多 100 条，成功回执包含新版本和远端发行。中断后按原操作标识回查。

## 删除知识

在维护工作台打开当前版本或最后撤回版本的维护记录，点击“删除知识”，核对名称和版本后确认。`system` 租户的租户所有者、租户管理员和资源管理员可以在网页执行该操作。若版本或摘要已经变化，重新打开维护记录并核对后再操作。

删除当前公开知识会从 Git 主分支移除正文，在发行确认事务中删除 `F_SPECIALTY_ENTRY` 当前行及该 ID 的全部候选行，索引任务随该次发行删除 ES 文档。公开详情立即停止供应，搜索随索引追平恢复。删除最后撤回的版本时，撤回批次已负责 Git 和索引的移除，工作台只清理数据库中的条目及候选并写回执。其他知识可继续引用同一来源。历史 Git 提交、项目审核记录、发行回执及其在私有归档中的快照可按原权限追溯。

## 回查写入结果

回执用于核对某一次写入。例如，点击“直接发布”后网络超时，或需要核对 Agent 批量补录的发行号和 Git 提交。保存、发布和撤回使用各自的编号。同一候选可以对应多次操作。分类、检索和读取详情是只读操作，无需编号。

| 从哪里发起写入 | 如何取得编号并核对结果 |
| --- | --- |
| 网页 | 页面在发送请求前生成 `operationId`。出错时提示含该编号。维护工作台的操作编号框预填当前账号在本标签页最近一次网页写入的编号，点击“检索”即可查看回执。要在关闭标签页后继续核对，或分别核对多次写入，可先记下各次编号，查询时粘贴。 |
| MCP 或直接调用 HTTP | 调用方为每个独立写操作生成并记录唯一的 `operationId`，可从该次工具调用或请求的入参取得。同一次写入重试时复用原编号、身份、渠道及完全相同的输入。调用 `operation_read` 时只需提交原编号。 |

查询由 Java 验证。已完成回执仅供原操作者在当前仍获准执行该动作时读取，返回原动作及结果。例如，Agent 用你签发的领域令牌完成单条发布后，可凭该次调用的编号在自己的网页工作台核对。`release_publish_batch` 的回执只供原渠道读取，即使发行已完成，也需由原操作者经 MCP 用原操作号查询。发行结果包含 `releaseId` 和 `commit`。单条发行返回 `ref` 和 `contentHash`，候选批量发行在 `items` 中按原顺序返回各项的 `candidateId`、`ref` 和 `contentHash`。来源地区专项补录沿用 `entries`。外部 Agent 还受证据许可约束。

若显示“发行结果待确认”（`pending`），服务已记录发行意图。查询只读取当前状态。原写入已中断时，待 Git 恢复后按发起渠道继续。

- **网页发起。** 在原浏览器标签页用同一账号返回原操作页面，对同一版本执行相同动作并提交相同输入。例如，直接发布时重新打开原草稿并确认发布，撤回时重新填写原撤回原因。网页会沿用该次未确认操作的编号。随后可在工作台核对已完成回执。
- **MCP 发起。** 让原 Agent 在同一 MCP 渠道用原维护身份和编号调用 `operation_read`。如果原调用已中断且仍为 `pending`，以完全相同的动作、参数和 `operationId` 重试。MCP 发起的待确认发行只对原 MCP 渠道可查。

若找不到回执，先核对编号、账号、权限及渠道，再检查请求是否到达服务、是否通过写入校验。

服务以 `F_SPECIALTY_OPERATION` 永久保存每个已受理操作号。行内保存身份、渠道、请求摘要、状态和原结果或其定位。详细结果及相关许可快照按摘要保存在私有归档中。工作台、MCP 的 `operation_read` 均由 Java 按此号和原授权查询。[五表及回执规则](relational-schema.md) · [数据归属](domain-knowledge-storage.md)

## 运行中断与备份恢复

1. **发行结果待确认。** 关系库已记录冻结的发行输入与操作号。原调用方可按号查状态，使用相同身份、渠道和参数重试；服务可接管已冻结的操作，核对目标提交在远端分支历史中可达、清单与摘要一致后完成 SQL 确认。同号异参返回冲突。
2. **备份。** 冻结业务写入，查清活动批和远端见证，在同一恢复点保存五张 SQL 表、Git 发行分支、基线提交及其可达对象、整份受限归档。权限配置和凭据引用分开保管。受限卷、Git 或 ES 的单份副本均不能恢复全部业务。
3. **恢复。** 在隔离环境恢复 SQL、Git 与受限归档，按确认序核对最后发行、撤回和旧回执，验证归档身份及材料摘要。从确认的当前条目和 Git 正文重建 ES，追平水位、核对可见性和搜索计数后启用读别名。
4. **放行。** 用匿名、授权网页和具名 MCP 验证按 ID 可读取一个当前条目，已撤回的条目无法检索或读取，受限回执只能由获得授权的身份回查。恢复点之后产生的发行、撤回、候选和回执均须核实并补齐后再放行。目标服务器另验恢复耗时和独立故障域备份。[存储与恢复边界](domain-knowledge-storage.md#4-第一期的备份与恢复边界)

## 运行验证

| 核对对象 | 做法与通过条件 |
| --- | --- |
| 匿名浏览 | 在隔离库发布一条带来源卡的候选。用匿名窗口搜索并打开详情，再用 MCP 按同一 `entryId` 精读。核对两端的 `ref`、`contentHash` 和来源卡一致。未发布候选和私有证据仅对获授权的维护者可见。 |
| 权限与并发 | 分别用网页维护者、缺少相应委托的 PAT、已获委托的 PAT 核对能力。以旧修订删除候选或用错误摘要发布，应被拒绝。用获准身份按相同操作编号及参数重试成功的写操作，应返回原回执。 |
| 发行与撤回 | 核对发行回执中的 Git 提交在远端主分支可达，并按记录的文件路径核验当批清单。在隔离库发布某条目的后继版，确认原详情地址和 MCP 均返回新正文，Git 文件历史可查看两次提交。具名撤回当前条目后，按同一 ID 精读和检索均无公开正文，其他公开条目可照常读取。 |
| 中断恢复 | 在隔离环境模拟 Git 拒绝推送或确认中断，核对已生效的公开目录。恢复后按原操作编号查询、重试，并核对回执、公开版本与远端引用。 |

[知识服务测试](../../../locode-platform-core/src/test/java/net/locode/platform/specialty/service/impl/SpecialtyManagerTest.java) · [关系模式回执与恢复测试](../../../locode-platform-core/src/test/java/net/locode/platform/specialty/service/impl/SpecialtyRelationalManagerTest.java) · [Git 发行与中断测试](../../../locode-platform-core/src/test/java/net/locode/platform/specialty/store/SpecialtyCatalogGitTest.java) · [浏览器场景](../../../locode-www/apps/preview/e2e/specialty.spec.ts) · [MCP 工具测试](../../../locode-www/vendor/claude-lib/packages/locode-mcp/test/specialtyTools.test.ts)
