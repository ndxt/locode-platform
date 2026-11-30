# 济拓 Ubuntu 26.04 离线安装手册（已有 Docker 版）

适用环境为 2026-10-19 验证的 26.04 测试机。后续 22.04 客户包的主机要求和验证记录见[交付归档](../deliveries/README.md)。

本包用于 Ubuntu 26.04、amd64/x86_64 单机的首次安装，前提是服务器已经安装并启动 Docker Engine 和 Docker Compose。本次实际测试主机为 Ubuntu 26.04.1，Docker 29.7.2、Compose 5.5.0。包内包含后台、Web、Node Agent、MySQL 8.4、Redis 7.4 的五个固定镜像和完整安装工具，宿主机无需 JDK、Maven、Node.js 或 pnpm。

这是独立的 `ubuntu26.04-existing-docker` 交付版本，不是原 Ubuntu 24.04 包的强制安装。**本包不提供主机 Docker 离线安装软件包，不包含 Ubuntu 24.04 deb，不能用于尚未安装 Docker/Compose 的空白主机。** 此类主机须另备适用于 Ubuntu 26.04 的主机依赖包并独立验证。原 24.04 版继续用于其原定环境。

内网模型按用户要求稍后配置。安装期间只使用包内文件，不下载镜像、系统依赖或 npm 包。现有 Docker、系统服务和其他项目容器均保留，不执行全局 Docker 重启、清理或数据重置。

## 1. 安装前核对

核对系统、架构、现有容器和入口占用：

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

要求 Ubuntu 26.04、x86_64，Docker 守护进程可用且 Compose 插件可用。默认 Web 端口 8088 必须空闲。预检要求至少 10 GiB 空闲空间，这是安装下限，正式磁盘、CPU、内存及备份容量仍按工作量规划。

五个服务只向主机暴露 Web 的 8088；数据库、Redis、后台和 Agent 使用容器网络。选择独立目录 `/opt/jituo-locode`，不得覆盖已有项目。已安装到同名目录时先确认安装身份，不把本次首次安装入口当升级工具。

## 2. 传输、校验与解压

将压缩包及同名 `.sha256` 放到实施用户的主目录。以下命令中的文件名须使用实际交付版本：

```bash
cd ~
sha256sum --check jituo-offline-0.1.67-ubuntu26.04-amd64-existing-docker.tar.gz.sha256
sudo mkdir -m 0755 /opt/jituo-locode
sudo tar -xzf jituo-offline-0.1.67-ubuntu26.04-amd64-existing-docker.tar.gz --strip-components=1 -C /opt/jituo-locode
cd /opt/jituo-locode
sha256sum --check SHA256SUMS
```

`mkdir`在目录已存在时失败是保护信号，须先核查，不能删除后重建。显式0755让实施用户能进入root管理的安装目录，不依赖终端umask；私密.env和state仍由后续工具限制为600/700。`--strip-components=1`去掉压缩包的顶层目录，使 `install.sh` 位于所选安装目录根部。若目录由 root 管理，后续同样使用 sudo。任何完整性校验失败都应停止并重新传输，不跳过失败项。

## 3. 生成并核对现场参数

```bash
sudo bash bin/locode.sh configure
sudo chmod 600 .env
sudoedit .env
```

该步骤仅生成私密配置和随机数据库/Redis密码，不创建平台账号；重复执行保留已有设置。不直接编辑 `release.env`、`release.json`、`compose.yml` 等固定交付文件，它们受完整性校验保护。

| 参数 | 本次测试值或现场要求 |
| --- | --- |
| `LOCODE_PROJECT_NAME` | 默认 `jituo-locode`，与其他项目分开 |
| `LOCODE_HTTP_PORT` | 默认 8088，核对未占用 |
| `LOCODE_PUBLIC_ORIGIN` | 本次测试为 `http://192.168.137.58:8088`；现场应填浏览器实际来源 |
| `LOCODE_COOKIE_SECURE` | HTTP 为 false；客户 HTTPS 反向代理场景另核证书和来源 |
| `LOCODE_LOGIN_CAPTCHA_ENABLED` | 保持 true，不能为了通过测试关闭验证码 |
| `LOCODE_BOOTSTRAP_TENANT_NAME`、`LOCODE_BOOTSTRAP_TENANT_CODE` | 默认济拓、jituo |
| `LOCODE_BOOTSTRAP_PLATFORM_LOGIN`、`LOCODE_BOOTSTRAP_TENANT_LOGIN` | 默认 admin、jituo-admin |
| `LOCODE_BOOTSTRAP_TENANT_*_LIMIT`、`LOCODE_BOOTSTRAP_TENANT_USE_LIMIT_DAYS` | 默认365天、10用户、5机构、2应用、2服务等仅为测试初始样例；按约定确认 |
| `OPENAI_BASE_URL`、`OPENAI_MODEL`、`OPENAI_API_KEY` | 本轮留空，模型接入稍后单独验收 |

`.env`只支持单行 `KEY=value`，不是 Shell 脚本。不要把口令、密钥、`.env`、账号文件或备份放进公共交付包。

## 4. 首次安装

```bash
sudo bash bin/locode.sh preflight
sudo bash install.sh
sudo bash bin/locode.sh status
sudo bash bin/locode.sh check
```

本版直接使用现有 Docker，不需要执行 `install-engine`。若误执行该命令，本版只验证现有 Docker/Compose 后退出，不安装软件或重启系统服务。缺少 Docker 时会明确拒绝。

安装器校验制品、核对发行版和环境、导入五个固定镜像、检查身份及 amd64 架构、启动 MySQL/Redis、执行非 Web 一次性初始化，再启动应用并检查代理和接口。所有 Compose 启动禁止拉取外部镜像。MySQL 从首次建目录起使用 `lower_case_table_names=1`，不能对其他已有数据库目录修改参数。

初始化及健康检查均显式关闭交互输入并连接空stdin，适用于SSH交互终端和批处理；不能仅用`-T`代替关闭stdin。本次实机曾发现旧调用在初始化容器完成后客户端仍停住，修订版已改为`--interactive=false`并重定向空stdin。若测试旧版遇到此现象，先记录客户端进程和初始化结果，不以删库重置解决。

初始化只接受专用新库；拒绝未知已有库。完成后的重复执行不会重置账号口令。遇到 `SCHEMA_FAILED` 等错误保留现场，不删库或直接重放 SQL。

## 5. 初始账号和实际网页验收

入口为 `http://192.168.137.58:8088/locode2/`，应用门户为其下的 `applications/`。默认济拓租户编号 jituo。用户名可在初始化前修改，实际生成结果以私密文件为准：

```bash
sudo cat state/credentials.json
```

该查看命令仅限现场管理员的私密终端，不将输出写入公开日志或验证报告。平台账号默认 admin，济拓账号默认 jituo-admin，两者密码均随机生成；数据库/Redis密码另在 `.env`。初始口令文件不会随用户后续改密更新。

这两个初始账号均选择登录弹窗中的**个人登录**。企业登录用于另外配置的企业目录，首次安装没有企业目录时该选择器为空，不能把它当成初始账号的必填项。账号登录后再按权限进入平台或济拓租户。

使用无旧缓存的新浏览器上下文，保持验证码启用，实际检查：

1. 登录页面、验证码图像、输入错误与正确账号的反馈、登录后的用户及租户。
2. 平台管理员查看济拓租户和样例配额；租户管理员只操作所属租户，不能访问系统管理接口。
3. 实际创建/打开测试项目、进入 IDE，检查页面、API、流程的编辑保存与运行，不用首页 HTTP 200 代替业务验收。
4. 文档编辑与预览、代码高亮、公式、Mermaid、本地协议 PDF、上传下载及启用的 IM/通知。
5. 浏览器控制台和网络请求，逐项记录外网依赖、缺资源、接口错误和操作失败。模型未配置造成的 AI 不可用单独列为待配置项。

本包只初始化系统基础数据、济拓租户、根机构和管理员，不包含开发环境的业务应用、真实用户或业务数据。项目在管理平台创建，IDE负责打开已有项目。

## 6. 模型后续接入

在私密 `.env` 配置 `OPENAI_BASE_URL`、`OPENAI_MODEL`、按需提供 `OPENAI_API_KEY`，接口格式 `MODEL_API_FORMAT=openai`，然后执行：

```bash
sudo bash bin/locode.sh start
sudo bash bin/locode.sh check-model
```

未配置时退出码3 / `MODEL_NOT_CONFIGURED`，基础安装仍可完成。配置后必须检查真实对话、流式、工具调用和多轮上下文。自签证书或其他模型协议另行配置，不关闭证书校验绕过问题。

## 7. 运维与恢复

| 命令 | 用途 |
| --- | --- |
| `sudo bash bin/locode.sh start` | 启动本项目并应用配置变化，不拉外部镜像 |
| `sudo bash bin/locode.sh stop` | 停 Web/Agent/后台，保留数据库、Redis和数据 |
| `sudo bash bin/locode.sh status` | 本项目状态 |
| `sudo bash bin/locode.sh doctor` | 脱敏诊断，不采集私密配置或原始业务日志 |
| `sudo bash bin/locode.sh backup` | 停业务写入，备份数据库、文件、Git、Agent、Redis、配置和账号，然后恢复服务 |
| `sudo bash bin/locode.sh restore --confirm-restore /绝对备份目录` | 用相同安装、相同 release 的一致备份替换当前数据 |

备份在 `backups/UTC时间-随机后缀/`，包含凭据与业务数据，须私密保存到独立介质。恢复丢弃备份点后的新增数据，应先备份当前状态。数据库账号或口令已变更时会在停服务前拒绝恢复；业务库备份不含 MySQL 系统账号，需要维护人员协调。不同版本升级、回退与灾备需专门方案，首次初始化不能代替迁移。

不为本测试重启全局 Docker 或整机，以免影响现有容器。整机重启恢复仍需另行安排；本项目容器重建/重启和备份恢复可单独验收。日志含业务信息，按需现场查看并脱敏。

## 8. 验证记录与离线边界

包内 `verification/` 记录当前版本实测结果。`verification/baseline-ubuntu24/` 若存在，是相同业务镜像先前的24.04隔离演练和专项证据，不代表本次26.04主机已经通过。当前主机实际成功/失败项目以新的现场报告为准，未测试项目明确留空。

本轮实机基础安装、双管理员登录、项目/H2及页面编辑保存发布通过，但完整功能验收未通过。已发现Git操作恢复阻塞、网页帮助为空、未配模型显示默认公网模型、平台个人设置引用缺失应用，具体复现与证据见`verification/host-acceptance.md`。这些业务缺口未在当前镜像中修复；不得将本包作为完整功能验收通过的正式交付版本。不要在未配置内网模型时尝试AI对话。修复镜像后须重新执行受影响验收。

前端运行资源和协议 PDF 本地提供。外链图片、PlantUML 公网渲染、Figma URL导入、在线地图、搜索、外网 Git、短信/邮件和云SSO依赖相应服务，不构成断网可用承诺。离线图表使用本地 Mermaid。外部 MCP/桌面AI客户端、独立Java调度Agent不在标准五服务包内。
