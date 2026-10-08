# Locode 后台与 MySQL 联合重启

## 适用场景

后台无响应、数据库请求持续超时、连接池耗尽或数据库连接失效时，优先排查 MySQL。根据现场反馈，数据库相关故障较常见，只重启后台可能很快再次阻塞。确认数据库异常或运维明确要求联合重启时，采用本流程。

这属于当前已部署服务的维护，不编译代码、不发布镜像、不更改镜像版本。不要将“重启后恢复”写成已证实的 MySQL 根因；网络、Redis、磁盘、内存及应用线程问题也会造成后台无响应。

## 目标与重启顺序

| 资源                       | 固定目标                                                  |
| -------------------------- | --------------------------------------------------------- |
| KubeSphere                 | `http://192.168.134.250:30880`，`default` 集群            |
| 后台 Deployment            | `platform-prev/locode-backgound-apis`（线上名称如此拼写） |
| MySQL Deployment / Service | `platform5-2/mysql8`                                      |
| MySQL 数据卷               | `platform5-2/mysql8` PVC，挂载 `/var/lib/mysql`           |

脚本按以下顺序执行，期间数据库及依赖它的业务会短暂不可用：

1. 后台副本降为 `0`，等待本次后台 Pod 完全退出。
2. MySQL 副本降为 `0`，等待本次数据库 Pod 完全退出。
3. MySQL 副本恢复为 `1`，等待 Deployment / Pod 就绪，并验证 MySQL 协议握手。
4. 后台副本恢复为 `1`，等待 Deployment / Pod 就绪。

脚本不删除 PVC，不初始化数据库，不执行 SQL，不强制删除 Pod。预检之前已经存在的历史 Terminating Pod 会单独告警；本次新产生的 Terminating Pod 必须退出才继续。历史残留需另查节点和存储状态，不要使用强制删除代替诊断。

## 执行方法

在 `locode-www` 目录、可信内网内使用 PowerShell 7：

```powershell
# 只检查目标、存储、服务及当前数据库握手，不改变副本数。
pnpm ops:restart:locode -CheckOnly

# 联合重启；输入 KubeSphere 凭据后，预检通过即执行。
pnpm ops:restart:locode
```

凭据通过安全输入或脚本的 `-Credential`（PSCredential）参数传入，不在命令行、文档或日志中粘贴明文密码。仓库命令包含 `-AllowInsecureHttp -Yes`，对应已确认的固定内网入口和执行意图；仍需登录凭据。

当前控制台的单集群请求入口是 `/apis/apps/v1`、`/apis/autoscaling/v2beta2` 和 `/api/v1`。默认 `-ApiPrefix /apis` 已适配；错误使用 `/apis/clusters/default` 会导致该控制台返回 404，不能据此判断 MySQL 已停止。仅在控制台确实提供多集群代理时使用：

```powershell
pnpm ops:restart:locode -ApiPrefix /apis/clusters/default -CheckOnly
```

默认等待停止为 180 秒，启动 MySQL 为 600 秒，启动后台为 300 秒。可用 `-StopTimeoutSeconds`、`-MySqlStartTimeoutSeconds`、`-BackendStartTimeoutSeconds` 调整。等待中不要重复执行重启；本机脚本互斥锁不能阻止其他运维人员从另一台机器操作。

KubeSphere 状态查询偶发返回 HTTP 408、429、500、502、503、504 时，脚本在单次请求的时间预算内最多尝试三次。401/403、404 立即报告；修改副本数的 PATCH 不自动重发，因为请求报错时集群可能已经应用修改。持续查询失败仍进入失败恢复流程，不将未知状态当作服务就绪。

MySQL 协议探测的 socket 超时与 KubeSphere 查询超时分开：前者最多 3 秒，握手前的控制台单次查询预算为 30 秒。不能因为控制台查询超过 3 秒就判断 MySQL 不健康。各阶段超时在轮询之间检查，最后一次查询或握手可能跨过阶段截止时间。

## 重启前保留的排查信息

- 后台及 MySQL 的近期日志、Pod 重启次数、OOMKilled / 磁盘 / 调度事件和节点状态。
- 后台连接池超时、连接失效、SQL 锁等待等错误的原文与时间。
- 有数据库诊断权限时查看 `SHOW FULL PROCESSLIST`、`SHOW ENGINE INNODB STATUS`、`SHOW GLOBAL STATUS LIKE 'Threads_connected'` 和 `SHOW GLOBAL VARIABLES LIKE 'max_connections'`。保存诊断结果时去除业务敏感内容。
- 若只是登录超时，同步检查网络与 Redis 会话存储。写请求超时应先核对实际结果，不能直接重复提交或发布。

## 恢复后验收

脚本通过意味着两项 Deployment 的期望、更新、就绪、可用副本均为 `1`，各有一个活动 Ready Pod，并且 MySQL 返回协议握手。

MySQL 握手只能证明端口已提供数据库协议，不验证账号权限、业务 SQL、锁等待或后台连接池。恢复后还需要：

1. 确认 MySQL 数据 PVC 仍为原卷，镜像版本没有变化。
2. 用业务账号登录，再执行一项依赖数据库的只读业务查询；不能仅用首页 HTTP 200 判断业务恢复。
3. 检查后台连接池和 SQL 错误是否继续增长，记录重启时间和恢复结果。

## 失败处理

- 退出码 `0`：本次预检或重启成功。`-CheckOnly` 返回 `0` 不代表执行过重启；若输出握手警告，也不能当作数据库健康。
- 退出码 `1`：预检失败且未操作，或者执行失败后脚本已恢复 MySQL 和后台。查看错误定位原因，不能当作重启成功。
- 退出码 `2`：自动恢复未完成。先确认 MySQL 为 `1` 且数据库可用，再恢复后台为 `1`；数据库未恢复时后台可能保持停止。

预检会检查 Deployment、PVC、Service 身份和 selector，阻止 HPA 干扰、非预期副本数及资源被替换后的操作。不要通过删除数据卷、跳过检查、强制删除数据库 Pod 来处理这些错误。

脚本路由回归测试不访问集群、不修改资源：

```powershell
pwsh -NoProfile -File scripts/restart-locode-platform-services.test.ps1
```
