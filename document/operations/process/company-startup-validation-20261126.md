# 2026-11-26 公司环境一键启动与领域中心验证

本记录覆盖 Windows 公司开发环境在 2026-11-26 的一次完整启动，时区为 Asia/Shanghai。执行批次为 `20261126-112632-348`，源码和运行版本为 `bcd2a2bd92130bfc5f1b1b61f025eb032f5510d0`。以下结果对应这一版本和批次。

## 执行入口与配置

在仓库根目录运行已提交的入口，使用默认参数。

```powershell
.\start-company.cmd
```

脚本执行 `git pull --ff-only`，返回 `Already up to date`。当时本地 `master` 与 `origin/master` 均为 `bcd2a2bd9`。核对并停止已有的本仓库服务后，依次重建 core 和主 API、安装前端依赖，再启动四个服务。[一键启动入口](../../../start-company.cmd) · [脚本实现](../../../scripts/start-company.ps1)

Java 使用公司 `default` profile 和现有 `LOCODE_APP_HOME`。实际启动参数包含 `--platform.timed-tasks.flow-enabled=false`，工作流定时器关闭。批次结束时，独立 `locode-timed-task-agent` 进程数为 0。API 自身的第三方认证清理调度沿用默认配置。

## 构建与服务结果

| 项目 | 实际结果 |
| --- | --- |
| core 及 reactor 依赖 | `mvn -pl locode-platform-core -am install -DskipTests -Dmaven.jar.forceCreation=true -B` 成功，11:27:21 完成，耗时 43.725 秒。 |
| Java 主 API | `mvn -f locode-background-apis/pom.xml package -DskipTests -Dmaven.jar.forceCreation=true -B` 成功，11:27:27 完成，耗时 4.353 秒。 |
| 前端依赖 | `pnpm install --frozen-lockfile` 成功，覆盖 58 个 workspace 项目，本次使用 pnpm 11.25.0。 |
| 8080 Java API | 启动成功，日志于 11:27:53 记录 `Started IdePlatformApplication`。 |
| 3100 Node Agent | 监听正常，`GET /api/agent/health` 返回 `ok=true`。 |
| 5173 开发门户 | 监听正常，经 `/apis/locode` 的 Java 代理验证通过。 |
| 8890 应用运行端 | 监听正常，Java 登录配置代理和 Agent 健康检查代理验证通过。 |

主 API JAR 内嵌的 core 与本批重新构建的 core 均为 4,014,179 字节，SHA-256 均为 `2d157c77680c5c5d3170f4d927dbf2dee729bdc25419456bffb61a3a893a0abe`。

本批 Maven 构建跳过测试执行，运行验收证据为脚本自检和浏览器操作。脚本最终退出码为 0。

已有浏览器在服务就绪前产生过临时 `ECONNREFUSED` 日志，服务就绪后的代理与领域查询均通过。

## 知识仓库与接口验证

启动日志确认公司知识裸仓完成同步，发行分支 `main` 为 `8ff2683e1da5b8f7e9c39cf038ebfa588721356a`。后端直连和 5173 前端代理都验证了 `POST /specialty/facets`、`POST /specialty/search`，业务码均为 0。

| 检查入口 | 结果 |
| --- | --- |
| `http://localhost:8080/apis` | 4 个行业、69 个业务分类、1005 条公开知识。 |
| `http://localhost:5173/apis/locode` | 4 个行业、69 个业务分类、1005 条公开知识，与直连结果一致。 |
| 脚本样本查询 | 按当前分类选择行业筛选，并用已有条目的标题执行关键词查询，均返回有效结果。 |
| 8080、5173、8890 登录配置接口 | `GET /sys/auth/loginConfig` 经各自 API 前缀访问，业务码均为 0。 |
| 8890 Agent 代理 | `GET /locode2/agents/health` 返回 `ok=true`。 |

## 浏览器验证

刷新已有管理页后，保存的 token 自动恢复登录，页面显示当前用户及应用列表。随后在内置浏览器执行以下操作。

| 操作 | 可见结果 |
| --- | --- |
| 打开 `/specialty/categories` | 行业和业务标签加载成功。行业包括公共资源交易 427 条、城镇供水 390 条、政务服务 111 条、国有资本投资运营 77 条。 |
| 点击「城镇供水 390 条」 | 跳转 `/specialty/search?industry=water-utility`，显示「公开条目（390）」和知识列表。 |
| 在上述行业内输入「工单」并检索 | 显示「公开条目（103）」和匹配的知识条目。 |

## 本机证据位置

本批日志保存在执行机器的 `.agent-runtime/local-services/20261126-112632-348/`，包括 `git-sync.log`、`core-build.log`、`api-build.log`、`frontend-install.log`、`api.out.log`、`api.err.log`、`web.out.log` 和 `web.err.log`。脚本自检结果和上述浏览器可见结果记录于本文件。

批次结束时四个服务均保持运行，启动互斥锁已自动释放，Git 工作区干净。[日常启动步骤](../Description/operations.md#windows-公司环境一键重启) · [领域知识仓库运维](../../domain-knowledge/Description/operations.md)
