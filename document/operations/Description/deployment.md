# 镜像发布与客户离线部署

后台发布工具见[镜像发布脚本](../../../locode-background-apis/scripts/publish-image.ps1)和[KubeSphere 部署脚本](../../../locode-background-apis/scripts/deploy-kubesphere.ps1)。cloud 部署步骤与济拓离线安装使用不同制品；处理客户现场时先确认已安装的批次，按[交付归档](../deliveries/README.md)进入安装、更新或回退手册。本文后半的济拓准备与验收要求对应 2026 年 10 月的 0.1.67 交付。

Run `./locode-background-apis/scripts/publish-image.ps1` from the repository root (or use its full path).
The script pulls Git, builds the Maven modules, builds the image, pushes it,
and verifies the tag in Harbor. Add `-Deploy` to update KubeSphere after verification.

Copy `locode-background-apis/.harbor.env.example` to `locode-background-apis/.harbor.env` and supply the Harbor credentials.
The Centit push endpoint is `http://hub.centit.com:80`:

```dotenv
HARBOR_PUSH_REGISTRY=hub.centit.com:80
HARBOR_PUSH_PROTOCOL=http
HARBOR_API_BASE=http://hub.centit.com:80
```

Keep registry values as `host:port`, without a URL scheme. The protocol is
configured separately. Existing `HARBOR_PUSH_REGISTRY=hub.centit.com` settings
also resolve to HTTP port 80. Other registries default to HTTPS.

For HTTP, Docker handles image creation. The script exports the image and
imports it through regctl with explicit HTTP transport. This avoids Docker
Desktop/containerd attempting HTTPS on port 80 or HTTP uploads on port 443.
The Windows amd64 regctl v0.11.6 binary is downloaded from its official GitHub
release on first use, SHA-256 checked, and cached in
`%LOCALAPPDATA%/locode-publish/v0.11.6`. Later runs reuse the verified binary.
The script passes the configured Harbor credentials directly to regctl over stdin,
using an isolated configuration and repository-scoped authentication. Login and
upload use the same `host:port` endpoint, including the port returned in Harbor's
upload locations. This avoids stale Docker credential helpers and missing credentials
when an upload changes from `hub.centit.com` to `hub.centit.com:80`.
Temporary archive/config files are cleaned up. `-SkipDockerLogin` retains its
existing meaning: reuse Docker credentials instead of the configured credentials.
HTTPS registries continue to use `docker push`.

Retry a failed upload using an already-built local image:

```powershell
./locode-background-apis/scripts/publish-image.ps1 -Version 34 -SkipGitPull -SkipPackage -SkipBuild
```

`-SkipBuild` checks that the specified local image exists. Always specify the
original version when retrying. `-NoPush` builds only; `-SkipDockerLogin` reuses
existing Docker credentials. Maven builds follow the project's test settings.

## cloud 前端与 Agent Skills 发布

使用 `pnpm publish:cloud` 发布前，在不提交的 `.env.local` 中设置 `LOCODE_CLOUD_SSH_PASSWORD`，与现有 cloud 发布账号保持一致。可选的 `LOCODE_CLOUD_SSH_HOST`、`LOCODE_CLOUD_SSH_USER`、`LOCODE_CLOUD_AGENT_ROOT` 用于覆盖目标；默认沿用现有 cloud 主机和 `shenbi-api` 服务目录。

上传脚本先检查同步配置，再上传网页和 Agent API；重启前执行 `pnpm sync:cloud:agent-skills`。该步骤从 canonical Skills 生成准确文件集，包含当前 `skills/AGENTS.md`，暂存并核对全部 Skill 摘要后整体替换受管 `skills` 目录。旧目录和历史产品 ZIP 留在服务目录的 `.skills-backups/`，不会被活动 Skills 发现。未知自定义技能目录会阻止切换；切换后的校验失败恢复原目录，不直接删除用户内容。

`node scripts/sync-cloud-agent-skills.mjs --dry-run` 仅生成并检查本地同步材料；`--preflight` 额外检查私密连接配置，但不连接服务器。完成后必须核对云端 Skills 与资源列表及网页实际提示，不能把文件覆盖上传成功当作旧指引已经移除。

## KubeSphere deployment (explicit opt-in)

Sessions and MCP personal access tokens use Redis by default, including the
`local-mysql` and `local-h2` profiles. The latter selects H2 for domain data only.
Keep `framework.session-redis.enabled=true` in deployed configuration. Verify
the existing Redis connection before restarting; changing the session store
does not migrate existing sessions or tokens. Preserve the cache Redis setting
separately, since SSO and the Redis-backed rate limiter depend on it.

For an existing backend that is unresponsive and needs a coordinated MySQL restart,
use the [backend and MySQL restart runbook](../../../locode-www/scripts/restart-locode-platform-services.md).
It stops the backend first, restarts MySQL using its existing PVC, waits for the
database protocol handshake, then starts the backend. Deployment of the same image
with the commands below does not by itself restart the running Pod.

Copy `.env.local.example` from the module directory to `locode-background-apis/.env.local` and fill in
the login credentials. `locode-background-apis/.env.local` is Git-ignored. Do not put credentials into
scripts or commit them. Existing local configuration already targets:

- Console: `http://192.168.134.250:30880`
- Cluster/namespace: `default/platform-prev`
- Deployment: `locode-backgound-apis` (the deployed name intentionally lacks `r`)
- Image repository: `hub.centit.com/locode/locode-background-apis`

Deployment and image repository names are independent. This console uses the
single-cluster API prefix `/apis`. For multi-cluster consoles, configure
`/apis/clusters/<cluster>` instead. Set `KUBESPHERE_CONTAINER` when the Deployment
contains more than one container.

```powershell
# Build, push, verify Harbor, then deploy and wait for ready replicas.
./locode-background-apis/scripts/publish-image.ps1 -Deploy

# Deploy an already-published version without Git, Maven, Docker build, or push.
./locode-background-apis/scripts/publish-image.ps1 -DeployOnly -Version 34

# Add a missing HTTP readiness probe together with the image change, in one rollout.
./locode-background-apis/scripts/publish-image.ps1 -DeployOnly -Version 34 -EnsureReadinessProbe

# Read the target and current image without changing anything.
./locode-background-apis/scripts/deploy-kubesphere.ps1 -CheckOnly

# Local rollout logic regression tests (no cluster access).
./locode-background-apis/scripts/deploy-kubesphere.test.ps1

# Local HTTP upload authentication regression tests (no registry access).
./locode-background-apis/scripts/publish-image.test.ps1
```

A plain publish command still only publishes the image. Deployment always checks
that the tag exists in Harbor, even if `-NoVerify` is passed. `-NoPush` never
updates the cluster and cannot be combined with deployment switches.

The deployment script uses the installed console's login encoding and keeps the
session in memory. It patches only the selected container image using strategic
merge and a resource-version guard. It leaves the image registry name unchanged
from `HARBOR_REGISTRY`, so the cluster can reuse its existing pull credentials.
Success requires the new generation to be observed and every desired replica to
be updated, ready, and available, with old replicas gone. Paused or scaled-to-zero
deployments, concurrent changes, rollout failures, and timeouts return errors.
The default wait limit is 300 seconds; the standalone deployment script accepts
`-TimeoutSeconds` to override it. A failed rollout is reported without automatic
rollback or additional cluster changes.

`-EnsureReadinessProbe` explicitly adds a missing HTTP readiness check on
`/apis/sys/auth/heartbeat:8080` in the same guarded image patch. It starts after
5 seconds, repeats every 5 seconds and times out after 3 seconds. Existing
readiness probes and all liveness settings are preserved. This prevents a newly
started Pod from receiving traffic before the application responds. Confirm that
the rolling-update strategy retains the old available replica and allows a surge
Pod; readiness does not replace post-deployment business and authentication checks.

## 已有认证发布与回滚边界

2026-10-12公司云端认证版本为后台52/cloud-v0.1.65，功能为验证码策略、安全自助改密和共用登录宿主。历史制品摘要、Kubernetes资源版本和配置备份在Git b9177d40d原 `locode-background-apis/docs/releases/52-auth-cloud.md` 可追溯；不是本轮重新发布。

原发布只改变选定镜像并保留环境、卷、资源与现有探针；真实云端浏览器检查匿名策略，不改生产用户密码。本轮没有发布MCP/Skills/npm。回滚必须核对部署后并发修改和已有备份，不直接覆盖当前资源。

publish-image与deploy-kubesphere是有效运维代码；纯函数测试读取同目录脚本AST，不进行真实registry/Kubernetes登录或rollout。README说明合并后这些脚本保持代码目录，不作为classpath运行文档打包。

## 济拓离线交付

用户确认：济拓使用后台、Web、Node Agent三个独立镜像。下一次交付按**首次安装、Ubuntu 22.04、amd64、外网不可用、可访问内网模型服务**准备。2026-10-20补充确认客户已有**Docker28.3.2（build578ccf6）、Docker Compose v2.24.7**，保留现有环境，不携带主机Docker/Compose/deb、不自动升级。192.168.137.58是另行使用的26.04.1/amd64测试机，不能将其安装通过推定为22.04客户环境已通过。

当前最新交付为2026-10-26隐藏底部品牌栏版：保留20261023改密修复，仅本次Web构建关闭页脚，后台/Agent/MySQL/Redis沿用20261021基线；环境仍为Ubuntu22.04/amd64、Docker28.3.2、Compose v2.24.7。已有环境使用新包的更新入口，不重新初始化。安装、更新、回退和公开验证摘要见[当前资料](../deliveries/jituo-0.1.67-20261026/README.md)，源码对齐与本轮提交检查见[20261027整理记录](source-consolidation-20261027.md)。下述20261021内容为原始交付基线的历史记录。

2026-10-21重新构建交付：客户资料在`locode-www/release/济拓客户交付-20261021-Ubuntu22.04`，包含`jituo-offline-0.1.67-ubuntu22.04-amd64-existing-docker-20261021.tar.gz`、同名校验文件、安装/验证PDF及简要说明。基于最新远端`fffe1cd65`合并后的`4bf723a5e`与记录在release.json中的首次安装补丁，后台、Web、Agent三个业务镜像全部重新构建；固定MySQL/Redis基础镜像。业务版本仍为0.1.67，镜像完整标签为`0.1.67-jituo-r1-g4bf723a5e54f-w5460619ac74f`。新包直接生成22.04已有Docker档案，不从24/26旧包复用业务镜像，不携带主机Docker/Compose/deb。

本轮201项定向测试通过；Ubuntu22.04用户态、Docker客户端/服务端28.3.2 build578ccf6、Compose2.24.7独立断网首装、重复初始化、双管理员权限、备份恢复及嵌套Docker重启持久化通过。运行文件散列与演练副本一致。另在本机Docker29.7.2独立项目中用真实Chromium检查双管理员登录、济拓项目/本地H2创建和全局数据库列表显示；这与精确Docker28断网演练分别记录，不等于客户实机验收。初始化改用领导更新的完整createTables.sql，不重放历史迁移/回填；修正种子规则并经真实MySQL集成验证。详细记录见[本轮记录](jituo-offline-validation-20261021.md)和包内verification。

客户实机内核/systemd/整机重启、生产验证码、内网HTTPS证书、真实模型及完整业务待现场验收。历史四项业务问题未在本轮逐项复现的部分不宣称已修复，统一按OPS-05追踪。全仓lint仍存在上游错误，未修改上游代码来规避。旧24/26和未带日期的22包保留为历史产物，不作为本轮交付。

| 镜像仓库                                          | 已确认的历史交付标签      |
| ------------------------------------------------- | ------------------------- |
| `hub.centit.com:80/locode/locode-background-apis` | `0.1.22-r1-g77b6dced85b1` |
| `hub.centit.com:80/locode/locode-web`             | `0.1.22-g57d0c401fc69`    |
| `hub.centit.com:80/locode/locode-agent`           | `0.1.22-g57d0c401fc69`    |

这组标签是已确认的交付身份，不代表客户当前运行状态，也不作为下一次最新版本的标签。三个历史标签已在本次会话中通过远程manifest读取确认存在；本机Docker缓存没有后台该标签，不能据本机列表判断仓库不存在。

目标是让实施人员仅凭离线包，在空白Ubuntu服务器上完成服务安装、空库初始化、济拓租户及账号配置和功能验收。[22.04首次安装手册](jituo-ubuntu22-existing-docker.md)给出实际命令和交接流程；`locode-www/docker/jituo`保存编排、现场配置、安装及恢复工具，`scripts/package-jituo-offline.mjs`生成完整包。本轮构建源码保留在`locode-www/.locode-work/jituo-offline-20261021`独立工作树；具体来源以release.json源码指纹为准，不将未提交首次安装补丁误称为干净提交已发布。用户明确模型参数留待现场配置，模型验收与基础安装分开。剩余现场验证统一跟踪于[OPS-05](../backlog.md)。

2026-10-19目标实机为Ubuntu26.04.1/amd64，用户选择保留现有Docker29.7.2/Compose5.5.0，按[独立26.04手册](jituo-ubuntu26-existing-docker.md)安装。修订安装器后空库首装、双账号验证码登录、济拓项目/H2创建、页面编辑保存发布及备份后的网页刷新通过。实机发现Git预览过期后的恢复阻塞、帮助内容缺失、未配模型默认回退及个人设置引用缺失应用，尚未修复，完整功能验收未通过；具体证据见26.04包verification/host-acceptance.md，统一在OPS-05跟进。旧24.04归档不含本次交互stdin修复，不再作为当前已修订版本分发。

### 安装拓扑与环境清单

| 组件           | 首次安装方案与交付边界                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web            | 承载IDE、应用门户及反向代理，作为浏览器统一入口。配置现场域名/IP、端口、HTTPS证书及信任链。                                                                                    |
| Java后台       | 提供认证、租户、应用、资源、流程、文件等API；使用独立平台数据库和持久化目录。                                                                                                  |
| Node Agent     | 提供AI编排和内置Skills；独立配置后台地址、内网模型与状态数据卷。三个镜像不包含模型权重或推理服务。                                                                             |
| MySQL          | 按当前SQL准备经验证的MySQL 8版本，固定镜像、配置、字符集/排序规则、表名大小写策略和数据卷。平台库与业务数据源分别登记。                                                        |
| Redis          | 当前后台的缓存、Session/PAT均涉及Redis；分别配置缓存与会话连接、逻辑库和持久化策略。若现场已有实例，需验证版本、权限及连通性。                                                 |
| 内网模型       | 由济拓提供或另行部署；确认Base URL、模型ID、接口格式、认证、证书、上下文和输出限制，以及流式输出、工具调用、多轮行为。不能只凭模型名称认定兼容。                               |
| 日志与定时任务 | ES按需求选用；可显式关闭ES并使用已有数据库日志模式。涉及DDE调度时另核独立Java `locode-timed-task-agent`，它与Node `locode-agent`是两个服务。普通流程定时任务也要明确执行实例。 |

主机预检覆盖Ubuntu版本、CPU架构、磁盘和inode余量、内存/CPU、端口冲突、Docker/Compose、数据目录权限、时区与内网时间同步、内网DNS、模型连通性及证书。容量指标根据代表性功能和预期并发实测确定；模型服务若同机部署，另计模型所需资源。

默认只暴露Web入口；DB、Redis、Agent及后台端口通过容器内网访问，按现场运维需求单独开放。HTTPS、Cookie Secure、SSO回调和代理转发头须一致。首次安装不要求KubeSphere，也不要求现场配置Harbor。

### 离线交付包内容

| 交付项       | 必须包含的内容                                                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 发布清单     | 发布编号、源码提交、三镜像的明确标签与摘要、架构、数据库基线版本、Skills版本、构建配置、支持的Ubuntu/Docker/Compose组合及验收结果。镜像标签不得仅使用`latest`。 |
| 镜像归档     | 三业务镜像，以及本次需要的MySQL、Redis、可选服务/工具镜像。记录归档文件SHA-256、镜像ID和仓库摘要各自含义；安装后校验导入结果，不依赖外网拉取。                  |
| 主机离线依赖 | 经验证的Docker Engine、Compose插件及其Ubuntu软件包依赖闭包；数据库客户端、备份恢复和校验工具。已安装的环境由预检确认，不重复替换。                              |
| 服务编排     | 适配三个独立镜像的Compose、配置模板、网络、持久卷、启动顺序、健康与依赖就绪判断、重启和日志轮转。安装阶段禁止下载和构建，缺失镜像立即报告。                     |
| 数据库材料   | 经校验的最新新库基线、基础种子、迁移清单及校验和、执行器和初始化后核验。按功能需要包含Python工具及离线依赖；不能扫描SQL目录一律执行。                           |
| 运维工具     | 环境预检、导入镜像、首次安装、初始化、验收、启停、备份、恢复、版本检查及脱敏诊断收集。后续升级工具需与首次安装入口分开。                                        |
| 租户初始化   | 济拓专属参数模板和调用现有用户/租户服务的执行器，初始化完成回执与查询校验；凭据单独交接。                                                                       |
| 用户文档     | 安装手册、参数表、初始化及账号交接表、管理员手册、开发者入门、业务用户手册、运维/故障恢复手册、验收单、版本说明和第三方许可清单。离线帮助内容随包提供。         |

济拓安装工具与已有云端发布脚本分别维护；生成器只构建、归档本机镜像，不推远程、不打Git标签、不变更已有服务。产品脚本、SQL和编排放在代码模块；此处仅维护说明和入口。第三方组件记录版本、来源、许可和依赖清单，随包分发已收集声明，未取得的声明在清单中明确列出。

预构建镜像已包含对应Java/Node运行环境，首次安装无需在宿主机额外安装JDK、Maven、pnpm或前端编译工具。若另行约定交付可离线重建的源码，才增加构建工具、基础镜像及npm/Maven等完整依赖闭包，并单独验收。外部MCP/桌面AI客户端不是基础安装必需项；纳入范围时须随附固定版本工具及离线依赖，不能让现场执行依赖联网的npx下载向导。

### 新库和济拓租户初始化

1. 校验目标实例、数据库名称与空库条件，生成安装记录。发现已有用户库时退出，不重新建库或覆盖。
2. 创建数据库和专用数据库账号，应用经验证的完整最新结构；记录脚本顺序、摘要、执行结果和安装状态。失败后能够定位并按明确状态恢复，不能盲目重跑全部SQL。
3. 初始化系统必要的公共字典、校验规则、文件库/目录、基础角色和认证配置；生成与当前密码算法一致的平台管理员凭据。源码固定密码不得作为济拓初始密码。
4. 使用现有管理服务创建济拓租户，记录真实`topUnit`、根机构、租户管理员、有效期、用户/机构/应用/数据服务/存储配额。额度按交付约定显式设置，不默用测试或开发默认值。
5. 根据交付范围配置开发者、业务用户及角色、菜单和API授权、组织关系、业务数据源、文件库、初始应用和示例。平台管理员、租户管理员、开发者和业务用户的职责分别验收。项目在管理平台创建，IDE只打开和切换已有项目。
6. 以实际账号登录并回读租户、机构、角色和授权。完成临时凭据私密交接及首次改密/管理员改密流程；记录密码重置和管理员失联后的恢复办法。种子初始化须识别已创建对象，避免失败重试生成重复租户/账号。

已知代码入口：`TenantController`提供`POST /apis/sys/tenant`及租户管理员设置；`TenantManagerImpl`会建立tenantOwner、根机构及部分租户字典。现有`initData.sql`只提供系统基础种子，不会自动创建济拓租户、客户业务应用和完整权限。

客户初始业务数据应使用脱敏的最小种子或约定导入包，不复制公司开发库、真实用户、已有token和内部服务凭据。首次安装生成济拓独立配置；客户域名、数据库和内网模型地址不得继承开发环境默认地址。

### 本次交付修改与验证

以下针对`69386b4f8`上的本次修复，不能据此反推历史`0.1.22`镜像已有相同问题。具体包是否完成整体验收，以该制品的验证报告为准。

| 项目                     | 已实现与验证范围                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 三镜像安装编排与离线工具 | 新增济拓五服务Compose、主机离线依赖收集、安装/初始化/检查/备份恢复工具，以及带工作区指纹、镜像与包校验和的生成器；与cloud/allinone流程独立。                               |
| Agent构建输入            | 补齐schema和配置脚本，使用锁定的Linux Node环境；隔离镜像已实际构建启动。                                                                                                   |
| PDF生产依赖              | 从锁定安装树带入PDF及Linux原生canvas闭包，记录实际版本/平台/锁摘要；禁网只读容器真实PDF、错误恢复和两条路由验证通过。                                                      |
| 前端离线资源             | 三宿主构建均复制Vditor本地资源；dayjs改host模块，现有官方协议PDF随包。禁外网浏览器已验证文档、公式、高亮和Mermaid。PlantUML远程渲染及地图/Figma/WebFetch仍按可选功能管理。 |
| 新库结构与账户           | 新增固定MySQL8 manifest及显式非Web初始化器，应用6个指定迁移并复用租户服务创建账号/组织/字典/额度；已有库拒绝、重复保留口令和事务失败恢复均有真实MySQL测试。                |
| 密码与制品隔离           | 离线配置明确BCrypt，首次随机生成2个管理员；凭据只写私密文件。offline-distribution JAR排除开发配置、固定账号种子和证书。                                                    |
| Linux表名与完整性        | 新库强制lower_case_table_names=1；真实MySQL8.4验证81个映射实体、1017个显式字段，无缺表/映射列；不要求修改现有客户库参数。                                                  |

SQL真源在`locode-background-apis/src/main/resources/db/bootstrap/`和`deploy/sql/`。最新项目版本相关SQL包括`20261002_application_version_operation_schema.sql`、`20261002_application_import_mapping_schema.sql`、`20261002_application_release_schema.sql`等；这不是完整安装顺序。新基线需逐项核对结构和数据，不得把cleanup、物理删除旧工件或历史数据迁移脚本混入通用初始化。

### 配置持久化与离线模型

Web的`LOCODE_BACKEND_ORIGIN`和`LOCODE_AGENT_ORIGIN`负责反向代理。Node还必须独立设置`LOCODE_API_BASE_URL`；它的开发默认值指向localhost，放到分离容器中不会自动变成Java后台。配置模板须覆盖数据库、两套Redis配置、文件目录、模型、日志、认证和客户入口，并验证配置实际生效。

Java的`LOCODE_APP_HOME`下有files、dbs、repo、logs、temp等目录，需逐项定义保留、清理及备份策略；Node的`.agent-runtime`保存运行状态、跟踪和部分附件/抓取内容，也需规划持久卷。数据库、文件正文、Git/归档、部署参数、证书与必要密钥共同构成恢复点。数据源/Git等已存密文与加密配置必须成套恢复，密钥变更需单独验证。

内网模型验收覆盖认证、可用模型列表、真实对话、流式响应、工具调用、生成工件和多轮上下文，核对限流/超时/并发。联网搜索、Figma、第三方地图、短信、邮件、云SSO、外网Git等不能默认可用；逐项登记是否启用、内网地址和替代方式。模型服务可达不等于所有AI流程都已满足离线依赖。

### 首次安装与验收顺序

1. 在与目标Ubuntu及架构一致的干净环境中，核验离线包校验和及主机预检结果；安装离线主机依赖，导入全部镜像。
2. 完成现场配置、证书和目录权限，启动并等待DB/Redis就绪；初始化新库和系统种子，再启动后台、Agent和Web。
3. 创建并验收济拓租户及账号，配置内网模型和必要资源，形成安装回执。
4. 使用新浏览器配置或清空缓存，阻断外网后验证登录、验证码、改密、租户切换、权限边界、项目创建/打开、页面/API/流程的保存发布及实际运行。
5. 覆盖首次文档编辑/预览、PDF上传解析、文件上传下载、React页面、内网模型工具调用和所交付的IM/通知/定时任务。浏览器网络请求不能依赖npm/CDN或公司云端；本地Monaco/TypeScript资源仍需一同验证。
6. 重启主机、重建容器后检查数据库、文件、Git、Agent状态与配置持久化；核对日志轮转和容量。Nginx固定200的health和Agent进程health仅是基础检查。
7. 做一次备份及隔离恢复演练，交付账号/参数/版本清单、验收结果和日常维护方法，再交接给济拓实施人员。

备份需协调数据库与文件/Git写入，定义停写窗口和恢复目标；会话/PAT恢复或重新登录策略单独说明。后续从济拓实际安装版本升级时，先读真实schema、镜像摘要和备份，选择适用迁移，不重复执行首次种子。若结构或数据已变更，恢复旧镜像不等于完成回滚；需验证数据库与文件兼容性，必要时恢复一致的整套备份并明确新增数据处理方式。

生成命令为`pnpm package:jituo:offline --backend-jar <offline-distribution的JAR> --host-packages <已收集并校验的目录> --output <新的输出目录>`。Java制品用`mvn -f locode-background-apis/pom.xml package -Poffline-distribution -DskipTests`生成前，按仓库规则先重建core；skipTests打包不是测试证据。包内不预置济拓真实凭据，客户安装时生成。真实Ubuntu系统服务启动/重启和客户模型接入仍需现场验收，已有专项及容器演练结果按发布制品分别记录。

2026-10-19已生成`locode-www/release/jituo-offline-0.1.67-ubuntu24.04-amd64.tar.gz`，三个业务镜像统一标签为`0.1.67-jituo-r1-g69386b4f8b2e-wf4217ed06fd5`。制品在无外部网络、无宿主Docker socket的独立Ubuntu24.04 amd64环境完成离线deb安装、五镜像导入及身份校验、首次安装、重复初始化保留口令、平台/济拓管理员登录与权限边界、数据库及文件/配置/账号备份恢复和独立Docker重启持久化。验证码恢复为生产默认启用；模型未配置按约定单独记为待验收。报告随包放在`verification/`，不能据此声称已在济拓服务器部署、已通过真实主机重启或已接通客户模型。
