# 后台镜像构建与云端部署

Run `./locode-background-apis/scripts/publish-image.ps1` from the repository root (or use its full path).
The script pulls Git, builds the Maven modules, builds the image, pushes it,
and verifies the tag in Harbor. Add `-Deploy` to update KubeSphere after verification.

Copy `locode-background-apis/.harbor.env.example` to `locode-background-apis/.harbor.env` and supply the Harbor credentials.
The Centit push endpoint is `http://hub.centit.com:80`:

```dotenv
HARBOR_PUSH_REGISTRY=hub.centit.com:80
HARBOR_PUSH_PROTOCOL=http
HARBOR_API_BASE=http://hub.centit.com:80
```

Keep registry values as `host:port`, without a URL scheme. The protocol is
configured separately. Existing `HARBOR_PUSH_REGISTRY=hub.centit.com` settings
also resolve to HTTP port 80. Other registries default to HTTPS.

For HTTP, Docker handles image creation. The script exports the image and
imports it through regctl with explicit HTTP transport. This avoids Docker
Desktop/containerd attempting HTTPS on port 80 or HTTP uploads on port 443.
The Windows amd64 regctl v0.11.6 binary is downloaded from its official GitHub
release on first use, SHA-256 checked, and cached in
`%LOCALAPPDATA%/locode-publish/v0.11.6`. Later runs reuse the verified binary.
The script passes the configured Harbor credentials directly to regctl over stdin,
using an isolated configuration and repository-scoped authentication. Login and
upload use the same `host:port` endpoint, including the port returned in Harbor's
upload locations. This avoids stale Docker credential helpers and missing credentials
when an upload changes from `hub.centit.com` to `hub.centit.com:80`.
Temporary archive/config files are cleaned up. `-SkipDockerLogin` retains its
existing meaning: reuse Docker credentials instead of the configured credentials.
HTTPS registries continue to use `docker push`.

Retry a failed upload using an already-built local image:

```powershell
./locode-background-apis/scripts/publish-image.ps1 -Version 34 -SkipGitPull -SkipPackage -SkipBuild
```

`-SkipBuild` checks that the specified local image exists. Always specify the
original version when retrying. `-NoPush` builds only; `-SkipDockerLogin` reuses
existing Docker credentials. Maven builds follow the project's test settings.

## KubeSphere deployment (explicit opt-in)

Sessions and MCP personal access tokens use Redis by default, including the
`local-mysql` and `local-h2` profiles. The latter selects H2 for domain data only.
Keep `framework.session-redis.enabled=true` in deployed configuration. Verify
the existing Redis connection before restarting; changing the session store
does not migrate existing sessions or tokens. Preserve the cache Redis setting
separately, since SSO and the Redis-backed rate limiter depend on it.

For an existing backend that is unresponsive and needs a coordinated MySQL restart,
use the [backend and MySQL restart runbook](../../../locode-www/scripts/restart-locode-platform-services.md).
It stops the backend first, restarts MySQL using its existing PVC, waits for the
database protocol handshake, then starts the backend. Deployment of the same image
with the commands below does not by itself restart the running Pod.

Copy `.env.local.example` from the module directory to `locode-background-apis/.env.local` and fill in
the login credentials. `locode-background-apis/.env.local` is Git-ignored. Do not put credentials into
scripts or commit them. Existing local configuration already targets:

- Console: `http://192.168.134.250:30880`
- Cluster/namespace: `default/platform-prev`
- Deployment: `locode-backgound-apis` (the deployed name intentionally lacks `r`)
- Image repository: `hub.centit.com/locode/locode-background-apis`

Deployment and image repository names are independent. This console uses the
single-cluster API prefix `/apis`. For multi-cluster consoles, configure
`/apis/clusters/<cluster>` instead. Set `KUBESPHERE_CONTAINER` when the Deployment
contains more than one container.

```powershell
# Build, push, verify Harbor, then deploy and wait for ready replicas.
./locode-background-apis/scripts/publish-image.ps1 -Deploy

# Deploy an already-published version without Git, Maven, Docker build, or push.
./locode-background-apis/scripts/publish-image.ps1 -DeployOnly -Version 34

# Add a missing HTTP readiness probe together with the image change, in one rollout.
./locode-background-apis/scripts/publish-image.ps1 -DeployOnly -Version 34 -EnsureReadinessProbe

# Read the target and current image without changing anything.
./locode-background-apis/scripts/deploy-kubesphere.ps1 -CheckOnly

# Local rollout logic regression tests (no cluster access).
./locode-background-apis/scripts/deploy-kubesphere.test.ps1

# Local HTTP upload authentication regression tests (no registry access).
./locode-background-apis/scripts/publish-image.test.ps1
```

A plain publish command still only publishes the image. Deployment always checks
that the tag exists in Harbor, even if `-NoVerify` is passed. `-NoPush` never
updates the cluster and cannot be combined with deployment switches.

The deployment script uses the installed console's login encoding and keeps the
session in memory. It patches only the selected container image using strategic
merge and a resource-version guard. It leaves the image registry name unchanged
from `HARBOR_REGISTRY`, so the cluster can reuse its existing pull credentials.
Success requires the new generation to be observed and every desired replica to
be updated, ready, and available, with old replicas gone. Paused or scaled-to-zero
deployments, concurrent changes, rollout failures, and timeouts return errors.
The default wait limit is 300 seconds; the standalone deployment script accepts
`-TimeoutSeconds` to override it. A failed rollout is reported without automatic
rollback or additional cluster changes.

`-EnsureReadinessProbe` explicitly adds a missing HTTP readiness check on
`/apis/sys/auth/heartbeat:8080` in the same guarded image patch. It starts after
5 seconds, repeats every 5 seconds and times out after 3 seconds. Existing
readiness probes and all liveness settings are preserved. This prevents a newly
started Pod from receiving traffic before the application responds. Confirm that
the rolling-update strategy retains the old available replica and allows a surge
Pod; readiness does not replace post-deployment business and authentication checks.


## 已有认证发布与回滚边界

2026-10-12公司云端认证版本为后台52/cloud-v0.1.65，功能为验证码策略、安全自助改密和共用登录宿主。历史制品摘要、Kubernetes资源版本和配置备份在Git b9177d40d原 `locode-background-apis/docs/releases/52-auth-cloud.md` 可追溯；不是本轮重新发布。

原发布只改变选定镜像并保留环境、卷、资源与现有探针；真实云端浏览器检查匿名策略，不改生产用户密码。本轮没有发布MCP/Skills/npm。回滚必须核对部署后并发修改和已有备份，不直接覆盖当前资源。

publish-image与deploy-kubesphere是有效运维代码；纯函数测试读取同目录脚本AST，不进行真实registry/Kubernetes登录或rollout。README说明合并后这些脚本保持代码目录，不作为classpath运行文档打包。
