当前最新交付请读[20261026手册归档](../deliveries/jituo-0.1.67-20261026/README.md)：仅本次Web隐藏底部品牌栏，保留改密修复，环境仍为Compose v2.24.7。已有环境按更新手册操作；以下保留20261021首次安装基线说明。

2026-10-21 重新构建版；Ubuntu 22.04 / amd64，复用客户 Docker 28.3.2 与 Compose v2.24.7。仅用于专用新库首次安装，不作为已有环境升级脚本。

# 济拓 Ubuntu 22.04 离线安装手册（已有 Docker 版）

交付日期：2026-10-21。业务镜像版本：0.1.67。本版用于济拓首次安装，目标为 Ubuntu 22.04、amd64/x86_64、Docker 28.3.2（客户提供build 578ccf6）、Docker Compose v2.24.7。

客户已有容器运行环境，本包不携带主机 Docker、Compose 或系统 deb，不升级、替换、卸载现有环境，不重启全局Docker。宿主机无需安装JDK、Maven、Node.js、pnpm或Python。包内提供后台、Web、Node Agent、MySQL8.4、Redis7.4五个固定镜像，以及安装、初始化、检查和备份恢复工具。

## 1. 支持环境与安装前核对

| 项目           | 本次交付要求                                                                        |
| -------------- | ----------------------------------------------------------------------------------- |
| 操作系统       | Ubuntu 22.04，64位；不是24.04或26.04包                                              |
| CPU架构        | amd64 / x86_64                                                                      |
| Docker         | 客户已安装28.3.2，build 578ccf6；预检同时核对客户端和服务端版本，最低交付基线28.3.2 |
| Docker Compose | 客户已安装v2.24.7，使用docker compose插件命令，最低交付基线2.24.7                   |
| 权限           | 实施用户具备sudo权限，可访问Docker守护进程                                          |
| 端口与来源     | Web默认8088，先确认空闲；现场.env填写客户浏览器实际访问的IP/域名和端口              |
| 空间           | 安装目录至少10GiB可用空间，只是安装下限；内存、CPU、磁盘与备份介质按业务容量安排    |
| 网络           | 安装不下载镜像、系统依赖或npm包；内网模型稍后配置                                   |

执行并核对：

```bash
cat /etc/os-release
uname -m
docker version
docker compose version
docker ps
systemctl is-active docker
systemctl is-enabled docker
df -h /opt
ss -ltn
```

`docker --version`只显示客户端，不能代替`docker version`核对服务端是否可用。若客户端或服务端低于28.3.2、Compose低于2.24.7，或仅有旧版docker-compose命令，本交付预检拒绝继续，保留原环境，由维护人员核定；不自动升级或覆盖。更高版本通过最低版本检查不等于已经逐版本验证。

Compose文件采用name、profiles、pull_policy: never、普通bind挂载、healthcheck、depends_on.condition等在2.24.7可用的特性，没有使用include、develop/watch、生命周期钩子、GPU新语法、models或env_file.required等更晚特性。安装命令使用up --pull never、--wait、--wait-timeout和run --rm --no-deps -T --interactive=false；不使用docker-compose或依赖新版才有的命令。实际验证范围见02-验证手册.pdf。

## 2. 校验与解压

客户资料文件夹中，安装归档、同名.sha256、01-安装手册.pdf、02-验证手册.pdf和包内容与运行环境.md放在一起。外层资料压缩包只用于传输；实际安装使用其中原名tar.gz。

将安装归档及同名.sha256放到实施用户主目录，执行：

```bash
cd ~
ARCHIVE=jituo-offline-0.1.67-ubuntu22.04-amd64-existing-docker-20261021.tar.gz
sha256sum --check "${ARCHIVE}.sha256"
sudo mkdir -m 0755 /opt/jituo-locode
sudo tar -xzf "$ARCHIVE" --strip-components=1 -C /opt/jituo-locode
cd /opt/jituo-locode
sha256sum --check SHA256SUMS
```

目录已存在时mkdir失败是保护信号，应核对是否已有安装，不删除原数据后强行首装。0755保证实施用户能进入root管理的静态目录；私密配置和运行目录后续限制为600/700。校验不通过停止安装，重新传输。不要修改受校验保护的release.env、release.json、compose.yml或固定配置来绕过环境限制。

## 3. 生成现场配置

```bash
sudo bash bin/locode.sh configure
sudo chmod 600 .env
sudoedit .env
```

configure生成随机数据库/Redis口令及安装身份，重复执行保留原设置。这里只产生现场配置，平台账号在后续初始化时生成。

| 参数                                            | 现场填写说明                                                                            |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| LOCODE_PROJECT_NAME                             | 默认jituo-locode，与其他项目分开                                                        |
| LOCODE_HTTP_PORT                                | 默认8088，核对端口空闲                                                                  |
| LOCODE_PUBLIC_ORIGIN                            | 必须改为客户浏览器实际来源，例如http://客户服务器IP:8088；不沿用本公司的26.04测试机地址 |
| LOCODE_COOKIE_SECURE                            | HTTP为false；HTTPS代理另核证书、来源和Cookie策略                                        |
| LOCODE_LOGIN_CAPTCHA_ENABLED                    | 保持true，不为通过安装关闭验证码                                                        |
| LOCODE_BOOTSTRAP_TENANT_NAME / CODE             | 默认济拓、jituo                                                                         |
| LOCODE_BOOTSTRAP_PLATFORM_LOGIN / TENANT_LOGIN  | 默认admin、jituo-admin                                                                  |
| LOCODE*BOOTSTRAP_TENANT*\*\_LIMIT               | 默认365天、10用户、5机构、2应用、2服务等为测试样例，按交付约定核定                      |
| OPENAI_BASE_URL / OPENAI_MODEL / OPENAI_API_KEY | 本次按约定留空，以后配置内网模型，不填写公网默认服务                                    |

.env只支持单行KEY=value，不是Shell脚本。不要把.env、账号、密钥或备份加入客户公开资料包。五个常驻服务只向主机暴露Web端口，后台、Agent、MySQL和Redis通过容器网络连接。

## 4. 首次安装与初始化

```bash
sudo bash bin/locode.sh preflight
sudo bash install.sh
sudo bash bin/locode.sh status
sudo bash bin/locode.sh check
```

本版不执行主机Docker安装；误执行bin/locode.sh install-engine也只验证已有环境。缺少Docker/Compose或服务不可用时明确失败，不联网补装、不重启系统服务。

安装过程先校验制品和环境，再从images/all.tar导入五个固定镜像，核对镜像身份与linux/amd64架构，启动MySQL/Redis，执行一次性非Web初始化，最后启动后台/Agent/Web并检查七项接口及代理。所有服务pull_policy固定never，up也指定--pull never；没有现场构建步骤。

MySQL专用新数据目录从首次启动即使用lower_case_table_names=1。初始化执行经固定清单核对的完整新库表结构和基础种子，不重放历史增量迁移或存量数据回填，创建济拓租户、根机构、角色、初始管理员及配额，不导入开发库业务数据。未知已有库会被拒绝；出现SCHEMA_FAILED等情况保留现场，不删库重置或扫描SQL目录重放。已完成安装后重复init不会重置账号或配额。

一次性初始化和检查命令均使用-T --interactive=false并将stdin接到/dev/null；这两个控制缺一不可。保留之前SSH交互终端挂起问题的修复。Compose2.24.7支持这些参数，不需要安装更高版本Compose来执行本包。

## 5. 初始账号与网页验证

默认入口为http://客户服务器IP:8088/locode2/。内置 Agent 的跨标签页写保护需要浏览器安全上下文，局域网 IP 应按 docs/https.md 配置并信任 HTTPS 证书。HTTP 首页可访问不代表 Agent 已满足浏览器条件。现场管理员在私密终端查看：

```bash
sudo cat state/credentials.json
```

该文件是600权限，state目录700。admin是平台管理员，jituo-admin是济拓租户管理员，口令分别随机生成，资料包不含固定默认密码。初始口令文件不会随以后改密自动更新，后续凭据由客户私密管理。

两类初始账号均在登录弹窗选择**个人登录**，保持验证码启用。默认企业登录入口没有企业目录时为空，不应当作本地账号必选项。密码首次交接后由客户通过支持的入口修改。

网页验收按验证手册执行：平台管理员检查济拓及配额，租户管理员创建测试应用及本地数据库，进入IDE创建页面、保存草稿、发布并刷新正式页；还应核对租户权限、API/流程、上传下载和客户启用的功能。只有首页或健康检查返回200不能替代业务验收。

## 6. 内网模型以后配置

在私密.env设置内网OPENAI_BASE_URL、OPENAI_MODEL，按需设置OPENAI_API_KEY，MODEL_API_FORMAT=openai，然后：

```bash
sudo bash bin/locode.sh start
sudo bash bin/locode.sh check-model
```

未配置时探针返回退出码3和MODEL_NOT_CONFIGURED，基础安装可以完成。真实模型接入还需验证普通对话、流式、工具调用及多轮；模型地址与密钥留到客户现场，不在公开资料中填写。自签证书应配置正确的CA，不关闭证书校验。

本轮后台、Web、Agent 已基于 2026-10-21 拉取合并的代码重新构建。内网模型按约定尚未配置，不发送模型对话；探针正确提示仅证明配置检查有效，模型与相关 AI 功能须现场另验。

## 7. 启停、备份、恢复和诊断

| 命令                                                            | 用途                                                                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| sudo bash bin/locode.sh start                                   | 启动本项目并应用配置，不拉外部镜像                                             |
| sudo bash bin/locode.sh stop                                    | 停Web/Agent/后台，保留数据库、Redis及数据                                      |
| sudo bash bin/locode.sh status                                  | 查看本项目容器状态                                                             |
| sudo bash bin/locode.sh doctor                                  | 生成脱敏诊断，不采集.env、账号、原始业务日志                                   |
| sudo bash bin/locode.sh backup                                  | 暂停业务写入，备份数据库、文件/Git、Agent状态、Redis、配置及账号，随后恢复服务 |
| sudo bash bin/locode.sh restore --confirm-restore /绝对备份目录 | 用同安装身份、同release的一致备份替换当前数据                                  |

备份位于backups/UTC时间-随机后缀，包含凭据和业务信息，目录700，须复制到独立私密介质。恢复会丢弃备份之后的新增数据，先备份当前状态；只在专用测试安装或已批准恢复的目标执行。备份身份、发布文件或数据库口令不匹配时，在改动服务或数据前拒绝恢复。

现场操作只作用于本项目，不重启全局Docker，不清理其他镜像/卷，不替换既有Compose，不影响其他项目。主机systemd启动、实际Ubuntu内核、iptables/cgroup配置及真实整机重启仍需客户实机确认。

## 8. 验证边界和已知问题

本包重新构建三个业务镜像，MySQL/Redis 基础镜像固定记录。针对 Ubuntu22.04 用户态、Docker28.3.2、Compose2.24.7 的本轮实际验证结果见 verification/README.zh-CN.md 及 02-验证手册.pdf；不沿用旧包的验证通过结论。

历史版本记录过 Git 操作恢复、帮助内容、未配模型默认值和个人设置引用问题。旧包记录不作为新包已通过的证明；本次实际已验项目及剩余问题以 verification/README.zh-CN.md 为准，未验证功能不得视为已修复。客户应用、客户实机和内网模型仍需现场验收。

外链图片、外网Git、在线搜索/地图、Figma URL导入、PlantUML公网渲染、云SSO、短信或邮件需相应服务，不承诺完全断网可用。页面本地运行资源、Vditor公式/高亮/Mermaid和协议PDF包含在原业务镜像中，既有专项证据与本次安装验证分别记录。
