# locode-background-apis 镜像构建与推送说明

本文档说明 `locode-background-apis` 后端服务如何打包、构建 Docker 镜像并推送到 Harbor。

## 环境要求

- JDK 17
- Maven 3.x
- Docker CLI / Docker Desktop，并确保 Docker Linux 引擎已经启动
- Harbor 账号，需要有 `hub.centit.com/locode/locode-background-apis` 推送权限

## 更新代码

在平台根目录执行：

```shell
git pull
```

## Maven 打包

先在平台根目录构建公共模块：

```shell
mvn clean package
```

当前根 `pom.xml` 未将 `locode-background-apis` 纳入 `<modules>`，因此还需要进入后端模块单独打包：

```shell
cd locode-background-apis
mvn clean package
```

打包成功后，应生成：

```text
target/locode-background-apis-1.0-SNAPSHOT.jar
```

## Dockerfile

后端模块根目录需要存在 `Dockerfile`：

```dockerfile
FROM hub.centit.com/library/openjdk:17.0.2
COPY target/locode-background-apis-1.0-SNAPSHOT.jar /locode.jar
EXPOSE 8080
ENTRYPOINT ["java","-jar","/locode.jar"]
```

## 查询最新镜像版本

推送目标仓库：

```text
hub.centit.com/locode/locode-background-apis
```

可用 Harbor API 查询当前 artifact：

```shell
curl "http://hub.centit.com/api/v2.0/projects/locode/repositories/locode-background-apis/artifacts?page_size=100"
```

从返回的 `tags[].name` 中取最大的数字版本，然后加 1 作为新版本。

2026-06-03 本次查询结果：`locode/locode-background-apis` 最新数字标签为 `25`，下一版本为 `26`。`library/locode-background-apis` 查询结果为空，因此实际推送应使用 `locode` 项目。

## 一键发布脚本

推荐在 Windows / Docker Desktop 环境下使用 PowerShell 发布脚本：

```powershell
cd C:\Users\zhang\Code\Centit\locode-platform\locode-background-apis
.\scripts\publish-image.ps1
```

脚本会自动执行：

1. `git pull`
2. 根目录公共模块 Maven 构建
3. `locode-background-apis` 模块 Maven 打包
4. 查询 Harbor 最新数字标签并自动加 1
5. 构建 Docker 镜像
6. 登录 Harbor
7. 推送镜像
8. 查询 Harbor 验证新标签

可指定版本号：

```powershell
.\scripts\publish-image.ps1 -Version 27
```

仅构建不推送：

```powershell
.\scripts\publish-image.ps1 -NoPush
```

跳过 `git pull`：

```powershell
.\scripts\publish-image.ps1 -SkipGitPull
```

脚本默认配置：

```text
HARBOR_REGISTRY=hub.centit.com
HARBOR_PUSH_REGISTRY=hub.centit.com
HARBOR_API_BASE=http://hub.centit.com
HARBOR_PROJECT=locode
HARBOR_REPOSITORY=locode-background-apis
```

Docker 镜像名不能包含 `http://` 协议前缀，因此推送地址使用无端口的
`hub.centit.com`；Harbor API 查询单独通过 `HARBOR_API_BASE=http://hub.centit.com` 使用
HTTP。脚本会自动兼容旧配置中的 `hub.centit.com:80` 并归一化为无端口地址；构建时会关闭
BuildKit provenance，避免旧版 Harbor 拒绝 attestation manifest。

凭据不要写入脚本。可以二选一配置：

```powershell
[Environment]::SetEnvironmentVariable('HARBOR_USERNAME', '<harbor-username>', 'User')
[Environment]::SetEnvironmentVariable('HARBOR_PASSWORD', '<harbor-password>', 'User')
```

或者复制示例文件：

```powershell
Copy-Item .\.harbor.env.example .\.harbor.env
notepad .\.harbor.env
```

`.harbor.env` 已加入 `.gitignore`，不要提交真实凭据。

## 登录 Harbor

如果 `docker login hub.centit.com` 报证书域名不匹配，例如证书签发给 `demo.centit.com` 而不是
`hub.centit.com`，需要先将 Harbor 配置为 Docker insecure registry。

Docker Desktop 可编辑用户 Docker daemon 配置：

```json
{
  "insecure-registries": [
    "hub.centit.com"
  ]
}
```

配置文件通常位于：

```text
C:\Users\<用户名>\.docker\daemon.json
```

保存后重启 Docker Desktop：

```shell
docker desktop restart
docker info
```

确认 `docker info` 的 `Insecure Registries` 中包含 `hub.centit.com`。

不要把密码写入脚本或提交到代码仓库。执行：

```shell
docker login hub.centit.com
```

根据提示输入 Harbor 用户名和密码。

也可以使用标准输入方式输入密码：

```shell
echo "<harbor-password>" | docker login hub.centit.com -u "<harbor-username>" --password-stdin
```

## 构建镜像

在 `locode-background-apis` 目录执行：

```shell
docker build -t hub.centit.com/locode/locode-background-apis:26 .
```

如果 Harbor 最新版本已变化，将 `26` 替换为最新数字版本 + 1。

## 推送镜像

```shell
docker push hub.centit.com/locode/locode-background-apis:26
```

推送后可再次查询 Harbor API，确认新标签已出现。

## MCP PAT 运行配置

`locode-background-apis` 默认启用 Locode MCP 个人访问令牌接口，部署时无需额外增加
`LOCODE_MCP_TOKEN_ENABLED`。如某个环境不允许使用 PAT，可在 Deployment 容器环境变量中
显式关闭：

```text
LOCODE_MCP_TOKEN_ENABLED=false
```

修改运行环境变量后需要滚动更新 Deployment 才会生效。关闭此开关不会影响浏览器 Session
登录。

PAT 使用 `framework.session-redis.enabled` 选择与浏览器 Session 相同的存储后端：

- `true`：使用 Session Redis 连接，PAT 数据放在独立的 `locode:mcp:pat:v1` 键空间。
- `false`：使用现有 `${framework.app.file-db-dir}/locode-sessions` H2 文件数据库的独立表，
  启动时自动创建表，无需为 PAT 启用缓存 Redis。容器部署时需持久化该文件目录。

两种存储都只保存令牌元数据和 secret hash，不保存令牌明文。PAT 按自身有效期与撤销状态
管理；浏览器退出或 Session 过期不会撤销 PAT，撤销 PAT 也不会退出浏览器。清空整个共享
Redis 数据库或删除 H2 文件会同时删除 PAT 与 Session 数据。切换存储后端不会自动迁移数据。

## 前端来源配置

后台默认允许 `https://cloud.centit.com` 及本地开发地址发起 CORS、CSRF 写请求和
WebSocket 连接，生产云端无需额外配置。如果私有化部署使用其他前端域名，可在 Deployment
容器环境变量中覆盖：

```text
LOCODE_PUBLIC_ORIGIN=https://locode.example.com
```

只填写 `scheme://host[:port]`，不要带路径或末尾斜杠。如需允许多个额外来源，可使用 Spring Boot
配置 `framework.cors.allowed-origins` 和 `framework.websocket.allowed-origins` 覆盖完整列表。

## 常见问题

- `docker` 命令不可用：先安装 Docker Desktop 或把 Docker CLI 加入 `PATH`。
- Docker daemon 未运行：启动 Docker Desktop，等待 Linux 引擎就绪后重新执行脚本。
- 基础镜像拉取失败：确认已 `docker login hub.centit.com`，并且账号有 `library/openjdk` 拉取权限。
- 推送遇到 EOF：脚本会自动有限重试；若重试耗尽，检查 Harbor Registry 和 token 服务状态。
- 推送返回 attestation 或 provenance 相关的 `400 Bad Request`：确认使用最新脚本，构建命令应包含 `--provenance=false`。
- 推送失败：确认账号有 `locode/locode-background-apis` 推送权限，并确认标签未被 Harbor immutable rule 锁定。
