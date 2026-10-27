# 137.12 龙芯麒麟 + Vastbase 原生部署与运维

实机：192.168.137.12；记录日期：2026-10-22。配套材料见 [验证报告](loongarch-vastbase-validation-20261022.md)、[兼容修改记录](loongarch-vastbase-compatibility-20261022.md) 和 [脚本入口](../../../locode-www/deploy/loongarch/README.md)。这是实验环境的实际部署记录，不能代替客户生产环境验收。

## 版本和边界

采用 2026-10-21 济拓 0.1.67 精确交付源码，在独立工作树适配。Git 基线 `4bf723a5e54ff71ebbd327f8f237808d7511b2bb`，叠加该交付的 tracked patch 和 11 个原始未跟踪安装源码文件；交付指纹 `5460619ac74f24a065db10b948dcf358a4f89e72fec4cd94d006b26d72cdab35`，交付标识 `0.1.67-jituo-r1-g4bf723a5e54f-w5460619ac74f`。Web 静态文件从该次交付归档提取，Java 和 Agent 从该源码及本次补丁构建。实际产物以随包 SHA256SUMS 为准。

| 项目 | 实机值 |
| --- | --- |
| CPU / 内存 | 龙芯 3A6000，8 个逻辑 CPU，约 16 GB |
| 系统 | 银河麒麟桌面 V10 SP1 2403，loongarch64，glibc 2.28，内核 5.4.18-110 |
| Java | 既有 `/usr/local/jdk17`，龙芯 JDK 17.0.20（17.19.26） |
| Node | 既有 Node 22.16.0，`process.arch=loong64`，复制到独立工具目录 |
| 数据库 | 已安装 Vastbase G100 3.0.9 PSU2 / 3.0 Build9，commit 32736，PG 兼容模式 |
| Redis | 7.4.11，官方源在本机编译，MALLOC=libc，关闭 LTO |
| Nginx | 麒麟软件源 1.18.0-0kylin1.7 |
| PDF | 已有 Poppler 0.86.1 的 pdftotext |

平台库 `locode_platform` / `locode_app`，业务库 `locode_business` / `locode_biz`，均为 Vastbase，账号分离。原有 MySQL 3306 及其数据保留；本次独立 MySQL 回归实例验证后已停止。**运行平台不依赖 MySQL。**

Vastbase 的 `server_version=9.2.4` 是兼容标识，不能用它代替产品版本。现有试用许可截至 **2027-01-20 12:11:20**，到期前需向厂商处理正式许可。

## 拓扑和目录

浏览器 → `https://192.168.137.12:8088/locode2/` → locode-web / Nginx。Java API 为 `127.0.0.1:8080/apis`，Node Agent 为 `127.0.0.1:3100/api/agent`，Redis 为 `127.0.0.1:6379`，独立 Java 调度服务为 `127.0.0.1:8081/agent`。平台和业务 JDBC 均连接本机 Vastbase 5432。数据库原有监听配置保持，由应用账号权限控制访问。

服务账户为 `locode`，不使用日常登录账户运行平台。

| 路径 | 内容 |
| --- | --- |
| `/home/locode/releases/20261022-r1` | backend.jar、tasks.jar、agent、web |
| `/home/locode/current` | 当前 release 的符号链接 |
| `/home/locode/config` | 私有配置、初始口令回执、证书；env/key/Redis 配置为 600 |
| `/home/locode/data/backend` | 文件、临时文件、SQLite、Git 与业务日志 |
| `/home/locode/data/agent` | Agent 持久状态、附件和运行临时数据 |
| `/home/locode/data/redis` | Redis AOF |
| `/home/locode/logs` | Nginx、Redis 日志；Java/Node 主日志由 journal 管理 |
| `/home/locode/backups` | 协调备份；含凭据，限制访问 |
| `/home/locode/tools` | Node、Redis、原生库、部署工具及编译材料 |

release 根目录和 agent 子目录的 `.agent-runtime` 都指向持久数据目录，避免切换程序时丢失附件和状态。

## 首次安装

以下命令在麒麟主机执行。先核对归档校验和，再解压明确的发布目录，禁止将生产数据库名替换为现有库来试安装。

1. 保留既有 Java、Node、Vastbase；从麒麟配置的软件源安装 `nginx build-essential pkg-config unzip python3`。确认 `pdftotext` 可用。此实验没有使用 Docker。
2. 创建 `locode` 账户及上述目录，把已核验的 runtime 归档解到全新 release 目录，建立 `current` 链接；应用和数据归 locode，权限 750。
3. 用 [create-databases.py](../../../locode-www/deploy/loongarch/create-databases.py) 创建两个专用空库和登录角色。脚本检查 PG 模式与同名对象，已有库/账号会拒绝，不会清空或重设口令。它通过隐藏输入读取数据库口令，不把口令放入命令行。
4. 将 `templates/application-native.yaml`、`nginx.conf` 和两个 env 示例、Redis 示例复制至私有 config，填入数据库、Redis 和获授权模型的参数。不要将真实 env 或 credentials.json 加入源码归档。
5. 放置匹配 IP SAN 的 server.crt / server.key 及公共 lab-ca.crt，完成下节信任配置。
6. 安装原生库：可直接使用随包旧 ABI `.so`；重新编译时使用 `build-native-libraries.sh SOURCE_DIRECTORY`，校验三份固定源码后本机编译，不依赖外网。`JAVA_TOOL_OPTIONS` 必须使用模板中的 Truffle/SQLite 参数。
7. 以 root 执行 `bash install-services.sh`。该步骤写入 systemd 定义并启用自启，只先启动 Redis。再执行 `bash preflight.sh`：核对实际 Vastbase 进程/厂商版本、两库 PG 模式、分离 owner 和 public 权限，写入本次开机有效的 root 预检回执。
8. 在预检后 15 分钟内以 locode 执行 `bash initialize.sh`；缺少新鲜的 root 回执会拒绝。JDBC 首装继续检查协议、UTF8、public 和已有对象；安装使用本地锁与数据库会话锁，并记录状态回执。成功后私有 credentials.json 保存唯一初始管理员口令。
9. 以 root 执行 `bash control.sh start`，待 Java/Agent 就绪后执行 `bash control.sh check`。首次进入生产验证码登录，分别检查平台管理员和租户管理员；修改口令后单独更新保管记录，**不要修改初始化回执来伪装重新安装**。
10. 在管理端登记 `jdbc:postgresql://127.0.0.1:5432/locode_business`、`locode_biz` 及其私有口令，选择 PG/public，将资源绑定到项目。业务库不能借用平台角色。

Vastbase 首装清单位于 backend 的 `db/bootstrap/manifests/vastbase-pg-first-install.json` 和对应 SQL，包含完整交付基线的 84 表、930 条注释及 1 视图，复用原字典/租户/账号初始化。不要另跑历史 MySQL 迁移脚本。重复首装只核验已有记录，不能恢复已修改的管理员密码。

构建 Java 时先 install core，再分别构建 backend、tasks 的 offline-distribution profile，并强制 JAR 重新生成。Windows PowerShell 的 Maven `-D...` 参数要完整加引号；发布前比较两个可执行 JAR 内嵌 core 与刚构建 core 的字节摘要，防止复用旧 JAR。

## HTTPS 与浏览器

证书需包含 `subjectAltName=IP:192.168.137.12`，不能只填 CN。公共实验 CA 可分发，CA 私钥单独保管，不能放到安装材料或 Web 目录。Windows 将公共 CA 导入当前用户受信任根；麒麟加入系统 CA，并在实际使用的 Chromium/NSS 用户证书库信任。验证过程没有使用忽略 TLS 错误的选项。

访问固定入口后检查：无证书警告，`window.isSecureContext === true`，`navigator.locks` 可用；再实际打开 IDE、保存和运行页面。Nginx 必须保持 Host/Forwarded 端口和协议，API 与 Agent 流式响应不缓冲，WebSocket 转发包含 Upgrade/Connection 头。仅打开首页不能作为 HTTPS 功能验收。

## 启停和故障处理

systemd 服务：`vastbase`、`locode-redis`、`locode-backend`、`locode-agent`、`locode-tasks`、`locode-web`。应用服务启用开机启动和 on-failure 恢复。`After/Wants` 控制进程启动先后，不代表 Java 已经就绪，必须等待检查成功。

```bash
sudo bash /home/locode/tools/deploy/control.sh status
sudo bash /home/locode/tools/deploy/control.sh check
sudo bash /home/locode/tools/deploy/control.sh restart
sudo journalctl -u locode-backend -u locode-agent -u locode-tasks --since '10 min ago'
```

| 现象 | 检查与处理 |
| --- | --- |
| 首装提示非空/已有对象 | 对照安装回执和目标库，禁止删库后重试。仅允许在明确的新测试库重做 |
| DDL 已执行但发布结果未知 | 保存 attempt/fingerprint，独立核对物理表和正式元数据，按预览剩余差异恢复；不要盲目再次执行建表 |
| PDF 抽取失败 | 检查 Poppler 路径、类型和大小；本地提取器有 30 秒/16 MiB 文本输出限制，失败后用有效 PDF 再测 |
| Graal 不支持 loongarch64 / 找不到 attach 库 | 核对两项 Truffle 参数、旧 ABI libtruffleattach.so 与权限；本机采用解释执行 |
| SQLite 找不到本地库/目录 | 核对 org.sqlite.lib.path、libsqlitejdbc.so、data/backend/dbs 及可写权限 |
| IM 连接不是 101 | 检查 Nginx API WebSocket 头及 Origin，不能通过关闭认证绕过 |
| 通知提示找不到发送器 | 核对当前 JAR 已包含本次默认 IM 发送器注册修复 |
| Nginx 配置检查打印默认 error.log 权限提示 | 用 root 执行检查；实际进程使用私有日志目录 |
| 401 | 核对会话到期、Redis/登录；测试工具应重新走验证码登录，不关闭验证码 |

当前 workflow timer 只在后台启用；调度服务关闭该同类 timer，独立 DDE Quartz/JobRun 调度仍启用。保留的示例定时接口每天 03:00 只读查询，按业务日期去重。

## 协调备份与独立恢复

```bash
sudo bash /home/locode/tools/deploy/backup.sh
sudo bash /home/locode/tools/deploy/restore-isolated.sh /home/locode/backups/具体时间 acceptance_new
sudo bash /home/locode/tools/deploy/start-isolated.sh /home/locode/restore/acceptance_new
sudo bash /home/locode/tools/deploy/stop-isolated.sh /home/locode/restore/acceptance_new
```

备份会停止 Web、调度、Agent、后台和 Redis 的应用写入，Vastbase 与原有 MySQL 保持在线；分别以 vb_dump custom 格式备份两库，同时备份文件/Git、Agent、Redis AOF、配置/证书、当前程序、Node/Redis/原生库及 unit。退出时恢复原先运行的应用服务。`receipt.json=complete` 和 SHA256SUMS 同时有效才是完整备份。备份包含真实口令和私钥，必须受限保存并复制到独立介质。

恢复只接受新目录、新数据库名，先验摘要；以数据库安装管理员恢复后，将用户对象交回平台/业务角色。G100 本机行为不允许直接借用非初始用户的 local trust 或无口令 SET ROLE。恢复还会重定向业务资源 URL、全部应用路径和 Agent 链接。启动独立恢复实例使用 HTTPS 18088、后台 18080、Agent 13100、Redis 16379；不启动重复调度器。它不是替换在线实例的自动回切操作。

独立恢复后必须再运行审批订单查询、发布页面、文件摘要、扩展算子，并向恢复业务库写入专用标记后确认在线库不存在该标记。恢复确认后停止临时服务。失败演练目录和部分备份保留其失败回执，不得作为可用恢复点。

IDE 对话历史由浏览器 IndexedDB 保存，与服务器 Agent 状态目录分别管理。本次将受限浏览器状态单独保存在 Windows 私有阶段目录，并在重启/恢复复测时回填；服务器备份本身不包含用户电脑上的浏览器历史。生成并保存的页面/API/流程属于平台数据，已随系统库和 Git 备份恢复。

## 验收环境的模型和外部依赖

本次复用获授权的 OpenCode 测试模型服务，实际模型 `deepseek-v4.1-flash`、`deepseek-v4-pro`，并完成真实对话、流式、工具调用、附件、多轮及工件发布运行。它需要当前网络和有效测试密钥，不能据此宣称离线内网模型验收完成。短信、邮件、第三方 SSO、外部 Git 远端推送均未接真实外部账户，依赖条件和未覆盖事项统一见 [operations backlog](../backlog.md)。


## 当前后台修订

2026-10-22 追加 R9 租户偏好修复，实际后台已更新。重建部署使用 R8 runtime 后再覆盖 `locode-backend-r9-hotfix.tar.gz` 中的 backend.jar；范围、摘要及新增验证见兼容记录。其余运行组件仍为 R8。原 R8 协调备份是改密及 R9 之前的历史检查点，恢复后需应用 R9，并按私有现行凭据重新修改管理员密码。
