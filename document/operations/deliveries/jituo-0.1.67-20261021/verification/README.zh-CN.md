# 济拓 Ubuntu 22.04 验证手册与本轮记录

日期：2026-10-21。业务版本 0.1.67；镜像标签 0.1.67-jituo-r1-g4bf723a5e54f-w5460619ac74f。本轮三个业务镜像重新构建，未复用旧版业务镜像。安装兼容性通过，客户实机与完整业务仍待验收。

## 1. 环境与证据边界

| 项目 | 实际值 |
| --- | --- |
| Ubuntu 用户态 | 22.04 / x86_64 |
| Docker 客户端 / 服务端 | 28.3.2 / 28.3.2 |
| Docker 客户端 build | 578ccf6 |
| Docker Compose | 2.24.7 |
| 内核 | 6.6.114.1-microsoft-standard-WSL2 |
| 隔离 | network=none，无宿主 Docker socket；独立嵌套 Docker |

这证明固定 Ubuntu 用户态和 Docker/Compose 工具链下的安装兼容性，不代表客户 Ubuntu 内核、systemd 或整机重启已通过。本轮没有访问客户服务器，也没有连接真实内网模型。

## 2. 本轮自动化与初始化

| 检查 | 结果 |
| --- | --- |
| 安装/打包/模型配置探针专项 | 28 项通过，0 失败、0 跳过 |
| 后台初始化单元与真实 MySQL 集成 | 10 项通过，0 跳过；含当前实体表/字段扫描和种子规则正反例 |
| 字典与权限插件资源回归 | 36 + 95 项通过 |
| 页面、命令适配器和 HTTP 客户端组合 | 21 项通过；其中后端响应模拟，不记为实机业务验收 |
| 表结构序列化及数值 scale | 11 项通过 |
| 合计 | 201 项；不重复累计重跑 |

初始化使用领导更新的完整 createTables.sql，不重放历史增量 DDL 或存量数据回填。基线 mysql8-first-install-20261021-v2。修正身份证变量、电话/手机正则、字典校验参数顺序及三条规则的参数数量。账号由首次安装程序生成，发行 JAR 不含开发 application.yaml、固定账号 initData.sql 或私钥证书。

最新远端存在 lint 规则错误；合并提交未以修改上游代码来规避，记录为未通过项。新镜像的生产构建、类型检查和本表专项通过不等于全仓 lint 通过。

## 3. 断网安装实际检查

- existing-runtime-versions-and-preservation
- compose-2.24.7-config-and-cli-flags
- image-import-and-identities
- first-install
- repeat-init-preserves-credentials
- two-admin-logins-and-tenant-boundaries-test-only-captcha-disabled
- model-deferred-exit-3
- database-files-config-backup-restore
- production-captcha-enabled
- nested-docker-daemon-restart-and-persistence
- diagnostics

执行 install.sh 的首次安装、重复初始化、双管理员真实登录和租户权限、配置/数据库/文件备份恢复、嵌套 Docker 进程重启及持久化。登录接口自动化只在本测试副本临时关闭验证码，最后恢复并确认生产默认启用；不把它写成验证码图像人工验收。

## 4. 真实浏览器与 Agent 镜像

本地 Chromium 检查记录见 browser-acceptance.json，使用本轮实际五服务镜像；该浏览器测试运行在本机 Docker29.7.2 的独立项目中，与上面的 Docker28.3.2 断网安装演练分别记录。测试账号仅保存在私密配置中，界面检查期间仅对测试副本关闭验证码。截图在 browser-evidence/。已执行项目：platform-admin-personal-login, jituo-admin-personal-login, create-project-with-manager-and-local-H2-through-UI, created-local-H2-visible-in-global-database-list。

Agent 在禁网、只读镜像测试中检查健康及两条 PDF 路由，覆盖真实 PDF 抽取、无效文件失败后重试；详见 agent-image.json。未配置内网模型，不宣称对话或工具调用已验收。

## 5. 客户现场验收清单

| 项目 | 操作与判定 | 当前状态 |
| --- | --- | --- |
| 系统与容器运行时 | 核对 Ubuntu22.04、amd64、客户端/服务端 Docker28.3.2、build578ccf6、Compose2.24.7；已有服务保持运行 | 待客户实机 |
| 完整性与安装 | 校验归档 .sha256，解压后 sha256sum --check SHA256SUMS，再 configure/preflight/install/check | 隔离演练通过，实机待验 |
| 账号与租户 | 生产验证码开启，个人登录 admin/jituo-admin；核对所属租户、额度、有效期及越权拒绝 | 接口及本地 UI 记录见本轮证据，实机待验 |
| 数据与项目 | 新增数据库、关联/解除、列表刷新、元数据编辑；项目切换后的写入版本保护 | 专项通过，客户业务待验 |
| 页面/API/流程 | 创建、编辑、保存、发布、运行；真实上传下载、通知及已启用能力 | 按合同逐项待验 |
| HTTPS 与 Agent | 证书 SAN 匹配客户域名/IP，导入信任链，浏览器安全上下文有效 | 现场证书待配置 |
| 内网模型 | 私密 .env 配置 OPENAI_BASE_URL、OPENAI_MODEL、按需 API_KEY 后 start/check-model；验证对话、流式、工具调用及多轮 | 按用户要求留待配置 |
| 恢复与主机重启 | 验证完整备份恢复及 systemd、实际整机重启，确认数据与配置持久化 | 嵌套 Docker 演练通过，实机待验 |

历史版本记录过 Git 恢复、帮助内容、默认模型、个人设置引用问题，本轮未逐项复现的项目不宣称已修复。模型、外网 Git、搜索、地图、Figma 和外链图片等需要相应服务，不能默认在断网现场可用。

## 6. 证据索引

- ubuntu-e2e.json、runtime-versions.json、tested-runtime-sha256.txt：本轮断网回执与固定运行文件散列。
- backend-initialization.json、backend-artifact-check.json：后台测试和制品排除检查。
- agent-image.json：镜像 PDF 与健康校验。
- browser-acceptance.json、browser-evidence/：独立本地网页检查。
- logs/：本轮经筛查的测试与安装日志，不包含现场 .env、账号或备份。

不附带旧包的通过记录充当本轮结论。最终所有静态文件（含 PDF）由根目录 SHA256SUMS 校验。
