# locode-background-apis 镜像构建与推送说明

本文档说明 `locode-background-apis` 后端服务如何打包、构建 Docker 镜像并推送到 Harbor。

## 环境要求

- JDK 17
- Maven 3.x
- Docker CLI / Docker Desktop，并确保 `docker --version` 可执行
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
HARBOR_PUSH_REGISTRY=hub.centit.com:80
HARBOR_API_BASE=http://hub.centit.com
HARBOR_PROJECT=locode
HARBOR_REPOSITORY=locode-background-apis
```

`HARBOR_PUSH_REGISTRY` 使用 `hub.centit.com:80` 是因为当前 Harbor 无端口推送会返回
`http://hub.centit.com:443/...`，导致 `400 Bad Request`；使用 `:80` 推送后 Harbor 中仍显示为
`locode/locode-background-apis` 仓库标签。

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

当前 Harbor 的无端口推送可能返回错误的上传地址 `http://hub.centit.com:443/...`，导致
`400 Bad Request`。实际推送时可将 `hub.centit.com:80` 也加入 `insecure-registries`，并使用
`hub.centit.com:80` 登录和推送：

```shell
docker login hub.centit.com:80
docker tag hub.centit.com/locode/locode-background-apis:26 hub.centit.com:80/locode/locode-background-apis:26
docker push hub.centit.com:80/locode/locode-background-apis:26
```

推送后 Harbor 中仍显示为 `locode/locode-background-apis` 仓库标签。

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

## 常见问题

- `docker` 命令不可用：先安装 Docker Desktop 或把 Docker CLI 加入 `PATH`。
- 基础镜像拉取失败：确认已 `docker login hub.centit.com`，并且账号有 `library/openjdk` 拉取权限。
- 推送失败：确认账号有 `locode/locode-background-apis` 推送权限，并确认标签未被 Harbor immutable rule 锁定。
