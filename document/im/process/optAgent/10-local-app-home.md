# 10 本机运行目录迁移

日期：2026-09-16。用户指定将本机运行目录迁移至 `D:\projects\RunData\locodeHome`。

## 配置与原因

`locode-background-apis/src/main/resources/application.yaml` 已定义：

```yaml
framework:
  app:
    home: ${LOCODE_APP_HOME:${user.home}/.locode}
    temp-dir: ${framework.app.home}/temp
    file-dir: ${framework.app.home}/files
    file-db-dir: ${framework.app.home}/dbs
    repo-dir: ${framework.app.home}/repo
    log-dir: ${framework.app.home}/logs
```

原命令行参数用于定位实际存在的 H2 数据库，不是业务助手必须保留的特殊配置。完成迁移并设置环境变量后即可去掉该参数。命令行 `--framework.app.home` 优先级更高，旧启动配置若仍保留它，会覆盖环境变量。

本机已持久设置当前 Windows 用户级环境变量：

```text
LOCODE_APP_HOME=D:\projects\RunData\locodeHome
```

这不是仓库内写死的默认路径，也不是机器级变量；其他 Windows 用户或服务账号需分别设置。

## 已执行

1. 核实本地后端后停止 PID 23564，避免复制写入中的 H2 文件。
2. 将原 `locode-background-apis/target/ontology-runtime` 的 77 个文件复制至新目录，校验复制内容的 SHA-256。其他服务仍占用的日志通过共享读取快照复制；不停止这些服务。
3. 原目录完整保留作迁移前备份。PID 文件属于运行记录，不代表其进程今后一定存在。
4. 设置用户级变量，以进程环境传递同一值启动新后端 PID 28828。移除 `--framework.app.home`，其余原会话及定时任务参数保持原值；新日志在 `backend-home-migration.stdout.log` 和 `backend-home-migration.stderr.log`。
5. 8080 目录预检 **67/67 通过**。真实只读查询 HTTP 200/code 0，返回 10 行并通过契约校验；两张既有样本仍为 approved/rejected。运行日志确认连接 `jdbc:h2:file:D:/projects/RunData/locodeHome/dbs/h2/TestOnt01`。

证据见 [迁移与验证记录](./acceptance/local-app-home-2026-09-16.json)。未修改授权或业务记录；共享 MySQL、Redis、Elasticsearch 等外部服务不属于本地目录复制范围。

## 后续启动

重新打开启动用的终端或 IDE，使其继承用户环境变量；移除启动配置中旧的 `--framework.app.home`。若继续使用已有 PowerShell，可先执行：

```powershell
$env:LOCODE_APP_HOME = [Environment]::GetEnvironmentVariable('LOCODE_APP_HOME', 'User')
```

随后沿用原启动命令即可，应用主目录由默认配置解析，无需再传目录参数。原有前端/Agent 进程的输出日志仍可能写向旧目录；复制日志不会改变这些进程的输出重定向，不要立即删除旧目录。新后端业务文件已使用新目录。

迁移后原目录是旧快照；一旦新目录产生业务更新，不应直接切回旧目录，否则会丢失迁移后的业务变化。
