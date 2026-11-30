# 环境准备、构建与服务启停

## 当前服务核查

先核监听端口、PID、实际进程入口、JAR/bundle和代理目标，确认所需服务的身份。记录配置获取位置和用途，不把某次PID、私有账号或数据库快照写成永久环境事实。

本地H2启动器为 [start-local-h2.ps1](../../../locode-background-apis/scripts/start-local-h2.ps1)。它只在新库时执行代码资源db/bootstrap下的createTables/initData，已有未核验库拒绝覆盖，显式Build才构建。不要用该启动器初始化或替换现有用户库。

## Windows 公司环境一键重启

双击仓库根目录的 [start-company.cmd](../../../start-company.cmd)，或在根目录运行 `pwsh -NoProfile -File scripts/start-company.ps1`。从其他工作目录启动时，将 `-File` 后的路径换成脚本的绝对路径。验证本地改动时可在命令末尾加 `-SkipPull`，跳过远程拉取。[PowerShell 启动脚本](../../../scripts/start-company.ps1)

需要 JDK 17、Maven、Node.js 和 pnpm 11。双击入口会查找 PowerShell 7，也可使用已注册 Codex Runtime 内的 PowerShell。pnpm 可使用 Node.js 自带的 Corepack 启动器。Java 沿用 `LOCODE_APP_HOME` 和现有公司配置，前端读取 `locode-www/.env.local`，并将 Java 和 Agent 代理固定指向本次启动的本地服务。

脚本默认执行 `git pull --ff-only`，核对并停止本仓库已有的四个服务，依次安装 Java core 包、打包主 API、在 `locode-www` 执行 `pnpm install --frozen-lockfile`。构建成功后，以公司默认配置（`default`）启动 Java API（8080），再启动 Agent（3100）、开发门户（5173）和应用运行端（8890）。工作流定时器默认关闭，独立定时任务服务 `locode-timed-task-agent` 不随脚本启动。

启动后脚本验证登录配置、Agent 健康状态和前端代理。公司 `default` profile 启用领域中心，可在启动前设置 `LOCODE_SPECIALTY_ENABLED=false` 关闭。脚本直连 8080 检查 `GET /apis/specialty/capabilities`，仅当该路由返回 HTTP 404 时跳过领域专项验证。启用时分别从 8080 后端和 5173 前端代理验证分类与检索。有可用知识时继续验证样本行业筛选和关键词查询。能力接口的其他错误、检索或代理失败均会导致验收失败。[领域知识仓库启动检查](../../domain-knowledge/Description/operations.md#配置知识卷内容仓库和具名权限)

每次运行的日志保存在仓库的 `.agent-runtime/local-services/<时间戳>/` 下。构建命令跳过测试执行，脚本的接口检查单独验证实际运行结果。脚本遇到失败会返回非零退出码，可根据本次日志排查后重试。

2026-11-26 已用提交 `bcd2a2bd9` 的脚本完成一次公司环境重建、重启及领域中心接口与浏览器验证，结果见[本次执行记录](../process/company-startup-validation-20261126.md)。

## 拉取/同步/切分支后的重启

1. 验证并停止旧后台，释放Windows运行JAR。
2. 仓库根执行 `mvn -pl locode-platform-core -am install '-DskipTests' '-Dmaven.jar.forceCreation=true' -B`。
3. 执行 `mvn -f locode-background-apis/pom.xml package '-DskipTests' '-Dmaven.jar.forceCreation=true' -B`。
4. locode-www执行 `pnpm install --frozen-lockfile`，即使lockfile未变化也要恢复workspace依赖链接。
5. 全部成功后启动服务，核登录、API代理和受影响模块，skipTests构建不计测试通过。

后台重启后前端显示登录页，先刷新让已有token恢复；刷新后仍失败才手工登录。保持当前应用接口范围，不能从一个首页请求推断全模块健康。

## 数据库与恢复

显式部署SQL位于后台deploy/sql，Python迁移工具位于scripts/db；同目录公共模块加载关系须保留。变更前核目标库、DDL/数据范围和备份，变更后读取真实结果；本轮文档清理没有执行迁移工具或修改用户数据库。

文件/Git/数据库/物理DDL各自核验结果，不能把部分成功回执当跨系统原子成功。失败或unknown先读取原操作与保护状态，不重放写入。资源发布已成功但回读失败时先只读恢复状态。
