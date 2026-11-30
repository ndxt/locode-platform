# AGENTS.md — `docker/`

本目录只负责构建两个镜像：`locode-web`（前端 + nginx）与 `locode-agent`（Agent API）。
不在这里放业务代码、不复制 `locode-www/` 的源码、不引入第三个服务。

> **修改镜像相关问题时，优先在本目录内解决**，不要先去改 `locode-www/` 的业务代码。
> 只有当问题确实源于源码（如硬编码路径）时，才跨目录修改，且必须单独说明原因。

---

## 0. 下次会话请先处理这些（按优先级）

改动前请先和用户确认下面几项的状态，不要重复实现或覆盖已有结论。

1. **未提交的改动**。`docker/` 与 `locode-www/` 共 12 处修改 + 5 处新增尚未 commit
   （`docker/web/15-locode-env.envsh`、`docker/web/snippets/`、两个子 README 等）。
   先 `git status` 确认，再决定提交还是继续改。

2. **K8s 上游必须写 FQDN**（最容易踩的坑）。nginx 的 `resolver` **不使用**
   `/etc/resolv.conf` 里的 `search` 域（已抓包验证：只发裸名查询）。因此
   `LOCODE_BACKEND_ORIGIN` 必须写成
   `http://locode-backend.<namespace>.svc.cluster.local:8080`，
   写成 `http://locode-backend:8080` 会 `host not found` → 502。
   文档已记入 `web/README.md` 排障表，尚未做成启动期告警。

3. **镜像 tag 语义混乱，需要定版本策略**。当前仓库里：

   | tag | 前缀 | resolver |
   |---|---|---|
   | `locode-web:0.1.75` | `/locode2/api` | 自动探测 |
   | `locode-web:0.1.75-apis` | `/apis` | 写死 `127.0.0.11`（有缺陷） |
   | `locode-web:0.1.75-apis-r2` | `/apis` | 自动探测（最新） |
   | `locode-agent:0.1.75` | — | — |

   问题：`0.1.75` 被覆盖过两次；web 用 `-apis` 系列而 agent 仍叫 `0.1.75`，两者不配套；
   `0.1.75-apis` 是已知有 resolver 缺陷的中间产物。下次发布应统一 tag 规则
   （建议 `<版本>-<前缀变体>`，web/agent 同名同版本），并考虑清理 `-apis`。

4. **agent 镜像未随前缀方案更新**。web 支持 `LOCODE_API_PREFIX` 后，agent 侧无对应改动，
   但 Agent 的 `LOCODE_API_BASE_URL` 仍是含 `/apis` 的完整地址，两者语义需确认一致。

---

## 1. 设计原则：非过度化

目标形态是**像成熟开源项目那样简洁**：一个镜像做一件事，配置项少而明确，机制用官方现成的。

判断标准（新增任何东西前先过一遍）：

| 问题 | 不满足就不要写 |
|---|---|
| 这个参数对应**另一种真实部署形态**吗？ | 只有一套生产环境时，写死比开参数好 |
| 有官方现成机制吗？ | 有就用官方（如 `/docker-entrypoint.d` 钩子），不要自造入口脚本 |
| 只有一处使用吗？ | 不要为单点使用抽公共层 |
| 是为「将来可能」预留吗？ | 不为未存在的场景留开关 |
| 能不能靠校验让错误在启动期暴露？ | 优先加校验，而不是加配置项 |

已落地的简化（不要再退回）：

- 删掉自定义 `entrypoint.sh`（51 行）→ 改用 nginx 官方钩子 + `NGINX_ENVSUBST_FILTER`。
- 两处重复的 8 行代理头 → `snippets/locode-proxy.conf` 单处维护。
- 后端 context-path 固定 `/apis`，不再作为参数暴露（避免 `http://host/apis` 这类双拼错误）。
- `NGINX_RESOLVER` 不设默认值，从 `/etc/resolv.conf` 自动探测（Docker/K8s 通吃）。
- OCI 标签 4 个 → 2 个（`revision` + `release-tag`）。

保持简洁不等于可以简化掉必需的：

- `resolver` **不能删**（变量形式 `proxy_pass` 必需，删了所有反代 502 而页面正常）。
- `git init -q .` 与 `node:22-bookworm` 不能改成 `-slim`（见第 6 节）。
- `pnpm --filter ...` 的 `...` 依赖闭包不能去掉。

---

## 2. 硬约束

1. **构建上下文永远是仓库根目录。** 命令形如
   `docker build -f docker/web/Dockerfile -t locode-web:dev .`。
   `COPY` 源路径必须以 `locode-www/` 或 `docker/` 开头，禁止 `COPY ../`。

2. **`.dockerignore` 与 Dockerfile 同名成对存在。** 首两行 `*` + `!locode-www` 是
   「只送前端进上下文」的关键，`!docker` 让镜像能拷到模板与脚本。删改了会因
   `failed to calculate checksum ... not found` 失败或显著拖慢传输。

3. **构建失败不改业务代码绕开。** 构建失败回到 `locode-www/` 修源码，不要在本目录
   绕开（不要跳过 `tsc`、不要砍依赖闭包、不要 `|| true`）。若问题确实源于源码
   （如前端硬编码 API 前缀），可以改 `locode-www/`，但要在提交说明里写明动机，
   并同步更新本目录文档。

4. **`backup/` 是历史快照，不是活跃输入。** 其中的 `.env` 含真实口令，由
   `backup/.gitignore` 排除，**不得**入库。两个 `Dockerfile.dockerignore` 已排除该目录。

5. **不要动 `locode-www/docker/`。** 那两套 Dockerfile 仍是济拓 / 云端交付路径
   （`package-jituo-offline.mjs`、`publish:cloud:*` 引用），与这里并存。

---

## 3. 镜像约定

| 约定 | web | agent |
|---|---|---|
| 构建阶段 | `node:22-bookworm`（需自带 git） | `node:22-bookworm-slim` |
| 运行阶段 | `nginx:1.27-alpine` | 同构建阶段镜像（原生依赖必须 glibc） |
| 依赖安装 | `pnpm@11.9.0`（corepack pin） | 同 |
| 入口 | nginx 官方 `/docker-entrypoint.sh` + `/docker-entrypoint.d` 钩子 | `node server.cjs` |
| 用户 | nginx 默认用户 | `USER node`，文件用 `COPY --chown=node:node` |
| 健康检查 | `GET /health`（nginx `return 200`） | `GET /health`（web-api 真实路由） |
| 信号 | `STOPSIGNAL SIGQUIT` | `STOPSIGNAL SIGTERM` |

不要用 `RUN chown -R` 处理大目录：会把整层内容再复制一遍（历史教训：agent 镜像从
240MB 涨到 600MB）。用 `COPY --chown=...`，或只对空目录 `chown`。

`pnpm` 版本必须与 `locode-www/package.json` 的 `packageManager` 一致，升级时同时改两个
Dockerfile。

---

## 4. 新增 / 修改一个配置项

**先过第 1 节的判断标准**：如果这个参数只服务当前唯一环境，就不要加，直接写死。

1. **默认值**：`ENV` 写进 Dockerfile（运行期可变），构建期常量才用 `ARG`。
   能从环境推断的值不要设默认（如 `NGINX_RESOLVER` 由 resolv.conf 探测）。
2. **注入点**：
   - web：模板里用 `${VAR}`，并把变量名加入 Dockerfile 的 `NGINX_ENVSUBST_FILTER`。
     该过滤器是安全边界——不在此列的 nginx 变量（`$host`、`$uri`）不会被误替换。
     需要校验就写进 `web/15-locode-env.envsh`（`.envsh` 会被 source，可 export 归一化后的值）。
   - **同一语义若既有构建期也有运行期形态**（如 `VITE_LOCODE_API_PREFIX` /
     `LOCODE_API_PREFIX`），必须在构建阶段把值写入 `/etc/locode-build-prefixes` 并在
     `15-locode-env.envsh` 里比对，不一致就拒绝启动。否则会出现「前端发新前缀、nginx 只认
     旧前缀」的静默 404。
   - agent：确认 `web-api` 真的读这个名字
     （`grep -r "process.env.LOCODE_FOO" locode-www/vendor/claude-lib/apps/web-api/src`），
     不要造没人读的「装饰性环境变量」。
3. **文档**：更新对应子 README 的表格，并注明「改了要不要重建镜像」。

命名统一 `LOCODE_*`；前端构建期变量沿用 `VITE_*`。

---

## 5. 禁止事项

- ❌ 在模板 / 脚本里写死上游地址、`127.0.0.11`、端口、API / Agent 前缀。
- ❌ `envsubst` 不带白名单（会误替换 nginx 自身的 `$host` / `$uri`）。
- ❌ 省掉 `nginx -t`（由 `web/99-locode-nginx-check.sh` 保证）。
- ❌ 用 `ARG` / `echo` 传密钥。
- ❌ 用 `latest` 作为基础镜像。
- ❌ 删除 `/app/skills`、`runtime-dependencies.json`、`prepare-runtime.mjs` 相关步骤。
- ❌ 为单一场景引入开关 / 抽象层（见第 1 节）；参数不是「越多越灵活」。
- ❌ 用同名 tag 覆盖已发布镜像（会破坏可追溯性，见第 0 节第 3 条）。

---

## 5.1 提交前验证

```bash
# 静态检查（秒级）
docker build --check -f docker/web/Dockerfile .
docker build --check -f docker/agent/Dockerfile .

# web 冒烟（不依赖真实后端）
docker run -d --rm --name web-check -p 18080:80 \
  -e LOCODE_BACKEND_ORIGIN=http://127.0.0.1:1 locode-web:dev
curl -fsS http://127.0.0.1:18080/health
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18080/home        # 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18080/locode2/api/x  # 502

# 反向验证：缺必填项必须退出，而不是带病启动
docker run --rm -e LOCODE_BACKEND_ORIGIN= locode-web:dev

# 检查渲染结果（不启动 nginx）
docker run --rm -e LOCODE_BACKEND_ORIGIN=http://x:8080 --entrypoint sh locode-web:dev -c '
  . /docker-entrypoint.d/15-locode-env.envsh
  sh /docker-entrypoint.d/20-envsubst-on-templates.sh
  grep -nE "resolver|java_backend|agent_backend" /etc/nginx/conf.d/default.conf'
```

改了前缀参数时必须额外验证：用匹配的 `--build-arg` 重建 + 相同的 `-e` 启动，
确认旧前缀返回 404、新前缀正常转发。

---

## 6. 构建期已知耦合（改动前先看）

- **preview 直接引用 `apps/documents/` 源码**（`apps/preview/src/App.tsx` →
  `../../documents/site-path`），裁剪上下文时不能剔除它。
- **`@locode2/skills` 构建会读 `locode-www/skills` 与 `scripts/check-locode-skill-contract-drift.mjs`**，
  并由 `packages/schema/contracts` 做契约校验。因此 web 必须整份 `COPY locode-www/`，
  `packages/schema` 的 `types/ validation/ contracts/` 一个都不能少。
- **git 是隐式构建依赖，两处**：
  1. `apps/documents/homepage/specialty-mcp-artifact.ts` import
     `scripts/cloud-release-utils.mjs`，该模块在 **import 时**执行 `git rev-parse --show-toplevel`；
  2. `apps/documents/docs/.vitepress/config.ts` 开了 `lastUpdated`，vitepress 用 `git log` 读时间戳。
  `.git` 被排除，所以构建阶段用自带 git 的 `node:22-bookworm`，并执行 `git init -q .` 造空仓库。
  **不要**改成 `-slim` + `apt-get install git`：Debian 源不可达时会卡在 `apt-get update`。
- **不要为了绕开上述问题去改 `locode-www/scripts/*`**（如给 `readGitRoot` 加 try/catch）。
  那是交付脚本，跨目录改动需单独评审；自包含修复放在 Dockerfile 里。

---

## 7. 相关文件

| 路径 | 作用 |
|---|---|
| `web/README.md` | web 镜像的参数表、路由表、排障、已知限制 |
| `agent/README.md` | agent 镜像的构建参数与 90+ 环境变量分组说明 |
| `web/default.conf.template` | nginx 站点模板（`${VAR}` 占位） |
| `web/snippets/locode-proxy.conf` | 反代公共头与 SSE 设置 |
| `web/15-locode-env.envsh` | 启动期校验 + 归一化 + DNS 探测 + 前缀一致性（被官方 entrypoint source） |
| `web/99-locode-nginx-check.sh` | 渲染后 `nginx -t` |
| `locode-www/docker/agent/test-image.mjs` | agent 镜像验证脚本 |
| `locode-www/.env.example` | Agent 环境变量的来源清单 |
