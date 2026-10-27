# 龙芯麒麟 Vastbase 原生部署材料

本目录对应 192.168.137.12 的实验实现，使用济拓 2026-10-21 0.1.67 精确源码及本次兼容补丁。完整步骤、环境与权限见 [部署手册](../../../document/operations/Description/loongarch-vastbase-deployment.md)，实际通过/失败/未测见 [验证报告](../../../document/operations/Description/loongarch-vastbase-validation-20261022.md)。程序包、公开证据和 SHA256SUMS 位于该报告的交付索引；真实配置与凭据单独保管。

## 安装顺序

1. 核验并解压 locode-runtime-r8、locode-native-tools-r8；保留既有 Java/Node/Vastbase 和其他应用。
2. 创建 locode 服务账户，建立 `/home/locode/{releases,config,data,logs,backups,tools}`，将全新发布目录链接为 current；安装模板与私有配置及 IP 证书。
3. root 执行 `python3 create-databases.py`，只创建全新平台/业务库与分离角色；如目标已经存在则拒绝。
4. root 执行 `bash install-services.sh`，检查 `bash preflight.sh`；locode 执行 `bash initialize.sh`。
5. root 执行 `bash control.sh start`；待后台和 Agent 可用后执行 `bash control.sh check`，再进行实际验证码登录和业务链验证。

脚本按本机已核验路径编写；迁移到另一系统时先审查 Java/Vastbase 路径、IP、用户及 ABI，不把它当作跨系统通用安装器。`create-databases.py` 的失败可能留下已创建的角色或数据库，后续会拒绝覆盖；核对后人工决定恢复方式。

| 文件                                 | 用途 / 执行者                                              |
| ------------------------------------ | ---------------------------------------------------------- |
| preflight.sh                         | 本机架构、运行时、数据库服务、目录与版本检查 / root        |
| install-services.sh                  | 独立 unit、目录、持久链接、自启和恢复 / root               |
| initialize.sh                        | 本地 flock + 数据库内锁及海量首装 / locode                 |
| control.sh                           | status/check/start/stop/restart / root                     |
| backup.sh                            | 停应用写入、协调两库及文件备份，退出恢复原服务 / root      |
| restore-isolated.sh                  | 仅新目录和新 DB 的隔离恢复 / root                          |
| start-isolated.sh / stop-isolated.sh | 18088 等独立端口恢复验收，不启动重复调度 / root            |
| build-native-libraries.sh            | 固定源码摘要，本机编译 Graal attach 与 SQLite JNI / locode |
| probe.mjs                            | 实际授权模型探测，私有环境提供密钥 / locode                |
| monitor.py                           | MainPID RSS/CPU 和主机内存 5 秒采样 / root                 |
| native-browser.cjs                   | 本机已启动调试浏览器的关键链检查示例，使用私有登录存储     |

所有 `.sh` 使用 LF。不得把 backend.env、agent.env、credentials.json、浏览器存储或 CA 私钥加入公共产物。备份包含这些私有材料，因此也不属于公共制品。

## 原生编译

Redis 固定 7.4.11 官方 tag：解压后在本机运行 `make -j2 MALLOC=libc REDIS_CFLAGS="" REDIS_LDFLAGS=""`，再安装到 tools/redis。原始源摘要见兼容记录。

原生库源目录须包含 `truffle_attach.c`、`sqlite-jdbc-3.49.1.0.tar.gz`、`sqlite-amalgamation-3490100.zip`；脚本先校验摘要。该重建入口要求全新 build 目录，拒绝覆盖旧构建树；库文件通过原子替换安装。已运行 JVM 仍使用旧映射，完成后安排受控重启再验收。

本目录模板固定实验 IP 和路径。模型示例是本次获授权联网测试配置；迁移到内网模型时必须改为获授权端点、模型、密钥并运行真实探测，不能仅替换名称后声称通过。

## 源码归档

精确基线与代码补丁见 [source/README.md](source/README.md)。该目录已验证代码回放，运行程序和私密材料继续独立保存；不直接将实验补丁合入当前主分支。
