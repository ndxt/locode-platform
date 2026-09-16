# 09 P0 契约发布与部署准备

> 2026-09-16；`codex/opt-agent`。已完成六个试点契约发布，P0 整体仍未验收。

## 1. 已完成的线上元数据操作

通过已有 UserD 项目开发身份，调用正式 `/dde/info/draft` 保存、`/dde/info/publish/{id}` 发布六个接口。没有改角色或数据范围，没有执行新的业务写操作。

每个接口在保存前比较完整草稿及原执行定义/元数据摘要；保存后、发布后分别回读，确认完整 extProps 与目标一致，执行图保持不变。保存前比较是并发变更探测，不替代服务端原子版本控制。

初次使用通用管理账号被开发者权限检查拒绝（403），未写入；随后使用已存在的 UserD 权限完成操作，未绕过权限检查。

相关材料：

- [已发布契约](./p0-pilot-contracts.json)
- [发布及目录验证证据](./acceptance/p0-publication-2026-09-16.json)
- [发布脚本](./scripts/p0-apply-pilot-contracts.mjs)：仅显式 `--apply` 执行，失败停止，不自动重试写入。
- [发布前元数据备份](./rollback/p0-contracts-before-2026-09-16.json)：已保存到版本化目录，不依赖会被清理的 target。

回滚时先核对当前执行定义和已发布契约是否仍与本次版本一致，再读取当前完整草稿，仅替换备份里的 extProps，经同一正式保存/发布入口操作。不要用过期完整草稿覆盖后续业务修改，不直接改数据库。

## 2. 验证与部署差异

| 对象 | 结果 |
| --- | --- |
| 当前代码临时后端 + 已发布契约 | 67/67 项目录检查通过，包括 A/B/U/O、分页、详情授权、发布态、嵌套结构、输出及 POST 只读效果 |
| 独立完整 jar 临时实例（1154） | 67/67 项目录检查通过；嵌入 core 与本轮编译结果 SHA-256 一致 |
| 现有 8080 进程 + 已发布契约 | 39/67 通过，28 项失败；仍在运行旧版目录代码 |
| 六个接口业务响应 | 上一轮 9 次成功调用覆盖六个接口，Ajv 校验通过；见 08 |
| 发布后 8080 真实只读查询 | HTTP 200/code 0、10 行、Ajv 通过；两张样本分别保持 approved/rejected |

临时验证实例使用系统分配的本机空闲端口，关闭 Quartz 自动启动和流程/清理定时任务。没有停止用户原有 8080 进程。源码包含工作区改动，不能把 HEAD 提交号当作部署版本。

完整 jar 的首次业务查询返回 code 800：临时启动只设置了 `-Dframeworkhome`，没有设置实际生效的 `framework.app.home`，内置 H2 定位到默认目录中的空库，缺少 `P2_PURPOSE_REQUEST`。因此这次查询不通过成功响应契约校验，不能算作契约或业务代码缺陷，也不能算完整 jar 的业务验收通过。原 8080 使用正确实例目录，发布后同一只读查询通过。所有本轮临时验证实例均已停止；后续需在正确实例目录下复验新包的业务查询。

## 3. 需要用户手工执行

### M01：重启 8080 后端以加载新代码（后续已完成）

2026-09-16 后续更新：已按用户要求设置 `LOCODE_APP_HOME=D:\projects\RunData\locodeHome`、复制运行数据，并移除原目录参数重启 8080。目录检查 67/67 和真实业务只读查询均通过，见 [10 本机运行目录迁移](./10-local-app-home.md)。以下保留当时的部署处理记录；今后使用环境变量，无需恢复旧目录参数。

本轮已构建独立部署包：

`locode-background-apis/target/locode-background-apis-opt-agent-p0.jar`

默认路径 `locode-background-apis/target/locode-background-apis-1.0-SNAPSHOT.jar` 也已恢复为同一完整可执行包。**请在原来的启动终端、IDE 或服务管理器中重启 8080 后端，沿用原 JVM 参数和环境配置。** 不要另起第二个进程占用 8080。

特别保留原实例参数 `--framework.app.home=D:\projects\centit\locode-platform\locode-background-apis\target\ontology-runtime`，否则内置 H2 会指向另一份数据库。完整包 SHA-256：`5D4C435FE8B5A18174B8EC885201CE9C833CCD843BDCC26B96ABA508FC3B9090`。

打包过程中，增量打包先复用了旧 jar；强制重建后，默认路径重打包因文件占用失败，产生了普通 jar。随后改用独立名称成功打包，核对嵌入的 core 与本轮编译结果 SHA-256 一致，并恢复默认路径为完整可执行包。现有 8080 进程未重启；匿名存活探测仍返回 401。以重启后的检查结果为部署验收依据。

重启后运行：

```powershell
$env:OPT_AGENT_HTTP_BASE = 'http://127.0.0.1:8080/apis'
node document/im/process/optAgent/scripts/p0-preflight.mjs
```

预期 67 项全部通过。该脚本只登录和读取元数据，不创建业务单据。

### M02：使用更新后的 Gateway 前端

如果使用本仓库 Vite 开发服务，重新打开接口文件，核对 JSON 中携带完整 extProps；若使用部署的静态前端，则需更新包含本分支 Gateway 修复的前端版本。旧前端非空但不完整的 extProps 保存仍可能覆盖已补齐契约，不应继续用它编辑试点接口。

目前不需要手工改数据库、补授权或重新执行审批样本。两张测试单已分别 approved/rejected。

## 4. 构建与后续 P0

根 pom 实际仅聚合 adaptor/core，API 应用需要单独构建。可复现构建步骤：

```powershell
mvn -o -pl locode-platform-core -am install '-DskipTests'
# 停止原后端后再重建默认名字，或配置独立 finalName，避免占用冲突。
mvn -o -f locode-background-apis/pom.xml package '-DskipTests' '-Dmaven.jar.forceCreation=true'
```

上述是打包命令，不是测试证据；此前后端 39 项、Gateway 198 项回归及类型检查另有记录。

下一块研发是 Node Runtime 的可信身份及租户/应用会话绑定。当前 `readRuntimeUserId()` 仍读取客户端身份头并回退 anonymous；server 装配也尚未注入可信身份验证。这一项需要研发实现，不能靠用户填写 UserB 权限解决。

应用助手开关、能力范围与版本/限额配置、Surface/Action/Result 最小契约、统计 API 和写结果查证也未全部完成。`x-agent.admission` 当前仅为元数据声明，不等同于已实现服务端准入拦截；P0 尚不能整体关闭。
