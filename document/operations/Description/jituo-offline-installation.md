# 济拓 Ubuntu 离线安装手册

适用版本为 2026-10-19 的 Ubuntu 24.04 历史首装包。济拓后续交付使用 Ubuntu 22.04 和客户已有的 Docker/Compose，按制品日期选[对应手册](../deliveries/README.md)。

本手册面向首次安装的实施人员和平台管理员。标准包用于 **Ubuntu 24.04、amd64/x86_64、单机 Docker Compose**，外网不可用但允许访问客户内网模型。安装包包含后台、Web、Node Agent、MySQL、Redis及主机离线依赖。ARM和其他Ubuntu版本需要重新制作并验证相应制品，不能直接使用本包。

内网模型参数按用户要求留待现场配置。未配置模型不阻止基础平台安装；AI能力必须在配置后单独验收。安装过程不下载镜像、npm包或系统依赖，宿主机无需JDK、Maven或Node。

## 安装前准备

将离线包放到专用目录，例如`/opt/jituo-locode`，不要与已有软件的数据目录混用。确认服务器实际架构、Ubuntu版本、HTTP端口、访问IP/域名、磁盘和备份位置。安装预检要求至少10GiB空闲空间，这只是安装下限，正式容量须按数据量和并发另行规划。

默认Web端口为8088；只有Web向主机暴露端口。数据库、Redis、Java后台和Node Agent通过容器网络连接。现有Docker/容器/数据不会被安装脚本自动删除或重置；若系统存在冲突的Docker软件包，先由现场管理员处理，安装器会退出。

包内主要文件如下：

| 文件或目录 | 用途 |
| --- | --- |
| `release.json`、`release.env`、`images.tsv` | 精确制品、源码指纹、平台和镜像身份 |
| `SHA256SUMS` | 所有静态交付文件的校验和 |
| `images/` | 全部运行镜像归档 |
| `host-packages/` | Ubuntu 24.04 amd64的Docker/Compose及软件包依赖 |
| `compose.yml`、`config/` | 服务编排及无公司开发凭据的运行配置 |
| `install.sh`、`bin/locode.sh`、`lib/` | 安装、初始化、验收和运维工具 |
| `third-party/` | 第三方版本、已有许可声明及待核项 |
| `.env`、`state/` | 现场生成的私密参数、随机账号凭据和安装回执，不随通用包分发 |
| `data/`、`backups/` | 现场持久化数据及私密备份，不属于通用包 |

先在包目录核验文件：

```bash
sha256sum --check SHA256SUMS
```

校验失败应重新传输或核对来源，不绕过校验继续安装。

## 主机依赖与参数

首次主机尚未安装Docker时执行：

```bash
sudo bash bin/locode.sh install-engine
```

该命令只使用包内deb文件。已有Docker时只检查客户端及Compose，不自动升级。安装系统软件或启用系统服务需要sudo。此后各命令使用能够访问Docker的管理员执行，避免在同一目录混用不同文件所有者。

生成现场配置：

```bash
sudo bash bin/locode.sh configure
sudo chmod 600 .env
sudoedit .env
```

`configure`只在`.env`不存在时生成数据库和Redis随机密码；再次运行保留原值。不要把`.env`、账号文件或备份上传到代码仓库或放进公共交付包。配置文件仅支持单行`KEY=value`，不是Shell脚本；不要使用命令替换、换行值或自定义Shell指令。

安装前至少核对以下参数：

| 参数 | 现场填写要求 |
| --- | --- |
| `LOCODE_HTTP_PORT` | 可用端口，默认8088 |
| `LOCODE_PUBLIC_ORIGIN` | 浏览器实际访问的完整来源，例如`http://192.168.10.20:8088`，必须包含协议及实际端口 |
| `LOCODE_BOOTSTRAP_TENANT_NAME`、`LOCODE_BOOTSTRAP_TENANT_CODE` | 初始租户默认济拓、jituo |
| `LOCODE_BOOTSTRAP_PLATFORM_LOGIN` | 初始平台管理员登录名，默认admin |
| `LOCODE_BOOTSTRAP_TENANT_LOGIN` | 济拓管理员登录名，默认jituo-admin |
| `LOCODE_BOOTSTRAP_TENANT_*_LIMIT`及`LOCODE_BOOTSTRAP_TENANT_USE_LIMIT_DAYS` | 显式初始配额与有效期，按交付约定修改；模板中的365天/10用户/5机构/2应用/2服务等仅为初始样例 |
| `OPENAI_BASE_URL`、`OPENAI_MODEL`、`OPENAI_API_KEY` | 内网模型地址、模型ID和可选认证，允许稍后填写 |

HTTP入口使用`LOCODE_COOKIE_SECURE=false`。若客户配置HTTPS反向代理，应设置正确的实际来源，并将Cookie Secure改为true。HTTPS证书签发、信任链和外部代理由现场提供；本包默认不自动签发证书。

## 首次安装

完成参数核对后，在包目录执行：

```bash
sudo bash install.sh
```

安装器依次校验完整性及环境、导入镜像、检查镜像ID、启动MySQL/Redis、运行一次性初始化，再启动后台、Agent和Web。MySQL从首次创建数据目录起使用`lower_case_table_names=1`，禁止对已有其他配置的数据目录直接修改此参数。

初始化采用明确的SQL清单和非Web的一次性进程，不开放无鉴权初始化HTTP入口。它拒绝覆盖不认识的已有业务库；完成后的重复执行不会重置账号密码。若显示`SCHEMA_FAILED`等状态，保留数据和日志定位，不删除库或盲目重跑清理SQL。

默认浏览器入口：

```text
http://服务器IP:8088/locode2/
http://服务器IP:8088/locode2/applications/
```

初始账号保存在`state/credentials.json`，仅由安装管理员在服务器私密查看并交接。文件包含实际生成的用户名、随机密码、租户身份及恢复所需记录；安装输出不会打印口令。数据库和Redis密码在`.env`，不得用平台账号代替。

## 管理员交接与首次使用

1. 使用平台管理员登录，确认济拓租户、有效期和配额，检查根机构及租户管理员。平台管理员负责跨租户配置，不作为日常业务账号。
2. 使用济拓管理员登录并核对当前租户，配置组织、开发人员和业务人员。核对角色、菜单和接口授权，不能仅通过“看不到按钮”判断接口无权访问。
3. 按实际业务建立数据源、文件库和应用。项目由管理平台创建，IDE负责打开和切换已有项目；开发者完成页面/API/流程的保存、发布及实际运行验证。
4. 通过现有账号管理和改密功能更新初始口令。口令交接记录由客户保管；`credentials.json`中的历史初始口令不会自动跟随用户改密更新，也不应拿它反复覆盖用户密码。

本包初始化系统基础数据和济拓管理员租户，不包含公司开发库中的应用、真实用户、业务数据或现有token。客户业务应用另按约定导入或开发。内网没有SMTP/短信/第三方SSO时，不能使用依赖这些服务的自助恢复路径；管理员应通过已验证的账号管理能力处理用户重置，并保留平台管理员的受控恢复凭据。

## 现场接入内网模型

本包默认使用OpenAI Chat兼容接口。确认客户模型支持多轮对话、流式响应和工具调用后，将私密`.env`中的以下参数填好：

```dotenv
OPENAI_BASE_URL=http://内网模型服务地址/v1
OPENAI_MODEL=现场真实模型ID
OPENAI_API_KEY=现场密钥或留空
MODEL_API_FORMAT=openai
```

不要把示例中文占位值作为真实配置。参数变更后执行`start`，Compose会按变化重建Agent容器，数据卷保留：

```bash
sudo bash bin/locode.sh start
sudo bash bin/locode.sh check-model
```

未填写地址或模型ID时，`check-model`返回`MODEL_NOT_CONFIGURED`和退出码3；这不是基础安装失败。配置后检查真实对话、流式输出和工具调用，仅能对话不能调用工具不算AI验收通过。若模型使用其他协议、内网自签证书或特殊认证，需追加对应配置并重新验收，不关闭TLS证书校验绕过问题。

## 验收与离线边界

```bash
sudo bash bin/locode.sh status
sudo bash bin/locode.sh check
```

自动检查覆盖后台登录策略、Web/门户、Agent和反向代理。还需在无缓存浏览器、禁止外网的环境完成：验证码和两类管理员登录、改密、权限边界、创建/打开项目、页面/API/流程运行、首次文档编辑与预览、代码高亮/公式/Mermaid、PDF抽取、文件上传下载，以及启用范围内的IM/通知。

Vditor运行资源、React页面dayjs和现有用户协议PDF随前端本地交付。外链图片和客户自行嵌入的远程内容仍由内容作者负责；PlantUML远程渲染、Figma URL导入、在线地图、联网搜索、外网Git及云短信/邮件默认不构成断网可用承诺。离线图表使用已随包验证的Mermaid。外部MCP/桌面AI客户端和独立Java定时调度Agent未纳入本标准五服务安装包，按需求另行交付。

重启服务器、重建应用容器后，核对数据库、附件、项目文件和Agent状态仍存在。主机Docker系统服务启动与重启恢复需在实际Ubuntu主机验收，不能用单个容器的启动成功代替。

## 日常运维与恢复

| 命令 | 行为 |
| --- | --- |
| `sudo bash bin/locode.sh start` | 启动/应用配置变化，禁止拉取外部镜像 |
| `sudo bash bin/locode.sh stop` | 停止Web/Agent/后台，保留DB/Redis及数据 |
| `sudo bash bin/locode.sh status` | 显示本项目服务状态 |
| `sudo bash bin/locode.sh doctor` | 收集版本、服务及磁盘信息，不采集私密配置或原始业务日志 |
| `sudo bash bin/locode.sh backup` | 短暂停止业务写入，备份数据库和文件/Git/Agent/Redis/配置/账号记录，随后启动服务 |

备份目录在`backups/UTC时间-随机后缀/`，包含凭据和业务数据，必须私密保存到独立介质。备份期间Web、Agent和后台不可用，应安排维护窗口；禁止其他写入者绕开本应用写数据库或文件。

恢复会用指定备份替换当前安装的数据，只能用于相同安装身份与相同release.json，并需要明确的恢复参数：

```bash
sudo bash bin/locode.sh restore --confirm-restore /opt/jituo-locode/backups/实际备份目录
```

恢复会丢弃备份点之后的本安装数据（包含新增文件及配置），执行前先保留当前备份并停止外部写入。数据库账号或口令已变更时，工具会在停服务前拒绝恢复，因为业务库逻辑备份不包含MySQL系统账号；应先由维护人员协调凭据恢复。不同版本的升级/回退需专门迁移及恢复方案，不能直接换旧镜像或把首次初始化器当升级器。主机损坏后需先恢复匹配的完整发布包和私密配置，并核对磁盘、安装身份和备份再执行灾备恢复；不要重新生成另一套密码后连接旧数据。

故障定位先看`status`与`state/last-check.jsonl`。原始应用日志可能含业务材料，只在现场按需查看并脱敏，不自动对外上传。数据库初始化失败、密码丢失、跨版本恢复或模型协议不兼容时，保留现场状态交由维护人员处理，不运行未经核对的删库、清理元数据或Docker数据重置命令。

## 发布验证记录

每个正式离线包应附带该版本的验证报告，分别记录Java/MySQL初始化、Agent PDF、前端禁网、主机离线软件包安装、整体容器部署与恢复，以及现场Ubuntu重启/模型接入。未执行的项目明确保留待验收状态；模型参数本轮按用户要求暂缓配置。

本轮`0.1.67-jituo-r1-g69386b4f8b2e-wf4217ed06fd5`在独立Ubuntu24.04 amd64环境完成无外部网络的完整安装演练，覆盖五镜像导入、首次初始化、重复初始化保留凭据、两类管理员登录及权限边界、数据库/文件/配置/账号备份恢复，以及独立Docker进程重启后的持久化。验收报告随包位于`verification/`。该环境不使用宿主Docker socket；它验证的是容器内独立Docker，真实Ubuntu主机的systemd启动/整机重启、客户业务流程和内网模型接入仍留待现场验收。

主机包制作参考[Docker官方Ubuntu安装说明](https://docs.docker.com/engine/install/ubuntu/)，MySQL大小写参数参考[MySQL官方系统变量说明](https://dev.mysql.com/doc/refman/8.4/en/server-system-variables.html)。这些链接用于维护人员在线查阅，现场安装不依赖访问它们。
