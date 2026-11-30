# Locode Docker

两个镜像，两种职责。所有可变配置都通过构建参数或环境变量注入，镜像里不写死域名与地址。

| 镜像 | 内容 | 端口 | 文档 |
|---|---|---|---|
| `locode-web` | 编辑器 + 运行端静态资源，外加 nginx 反向代理 | `80` | [web/README.md](web/README.md) |
| `locode-agent` | AI Agent API（bundle + skills + 原生运行时依赖） | `3100` | [agent/README.md](agent/README.md) |

后端（`locode-background-apis`）不在本目录构建，只作为 `locode-web` 的上游。

```
docker/
├── web/     Dockerfile · default.conf.template · snippets/ · 钩子脚本 · README
├── agent/   Dockerfile · README
└── backup/  历史部署配置快照，不参与构建
```

---

## 快速开始

```bash
# 仓库根目录
docker build -f docker/web/Dockerfile   -t locode-web:dev   .
docker build -f docker/agent/Dockerfile -t locode-agent:dev .

docker network create locode

docker run -d --name locode-agent --network locode \
  --env-file .env.agent -p 3100:3100 \
  -v locode-agent-state:/app/.agent-runtime \
  locode-agent:dev

docker run -d --name locode-web --network locode -p 8080:80 \
  -e LOCODE_BACKEND_ORIGIN=http://locode-backend:8080 \
  -e LOCODE_AGENT_ORIGIN=http://locode-agent:3100 \
  locode-web:dev
```

访问 `http://localhost:8080/` → 自动跳 `/home`。国内网络加
`--build-arg NPM_REGISTRY=https://registry.npmmirror.com`。

`.env.agent` 从 `locode-www/.env.example` 复制，只填 5 个必要项：

```
AI_PROVIDER=qwen
AI_PROVIDERS=qwen
QWEN_BASE_URL=...
QWEN_API_KEY=...
QWEN_MODELS=...
```

---

## 构建上下文

**上下文永远是仓库根目录**（`.`），因此 `COPY` 的源路径以 `locode-www/` 或 `docker/` 开头。
上下文由与 Dockerfile 同名的 `Dockerfile.dockerignore` 裁剪：

```
*                  # 排除一切
!locode-www        # 保留前端 monorepo
!docker            # 保留模板与脚本
docker/backup      # 历史快照不进上下文
```

`.dockerignore` 只在 BuildKit 下按「Dockerfile 名 + `.dockerignore`」生效。改名或关闭 BuildKit
会让上下文退化为整个仓库（传输变慢，Java 模块也会被送进去）。

---

## 构建期 vs 运行期

判断标准只有一条：**改它会不会让 `dist/` 里的字节变化**。

| 类型 | 例子 | 改动代价 |
|---|---|---|
| 构建期（`--build-arg`） | `NPM_REGISTRY`、`VITE_SHOW_BRAND_FOOTER`、`RELEASE_*` | 必须重建镜像 |
| 运行期（`-e` / `env_file`） | 上游地址、DNS resolver、body size、TZ、模型密钥 | 重启容器即可 |

`VITE_*` 一定属于构建期：`vite build` 把值静态替换进 JS，运行期注入任何 `VITE_*` 都无效。

---

## 验证

```bash
# 静态检查（秒级，不下载依赖）
docker build --check -f docker/web/Dockerfile .
docker build --check -f docker/agent/Dockerfile .

# web 冒烟
docker run -d --rm --name web-check -p 18080:80 \
  -e LOCODE_BACKEND_ORIGIN=http://127.0.0.1:1 locode-web:dev
curl -fsS http://127.0.0.1:18080/health

# 反向验证：缺必填项必须失败，而不是带病启动
docker run --rm -e LOCODE_BACKEND_ORIGIN= locode-web:dev   # 期望非 0 退出

# agent 运行时验证
cd locode-www && node docker/agent/test-image.mjs locode-agent:dev
```

各镜像的完整检查清单见子 README。

---

## 约定

- 基础镜像钉版本，不用 `latest`；需要升级时改默认值并记录。
- 运行期可变项一律用 `ENV` 默认值 + 允许 `-e` 覆盖；构建期常量才用 `ARG`。
- 新增配置项时同步三处：Dockerfile 默认值、注入点（模板 / 钩子）、子 README 表格。
- 不要在 Dockerfile 里用 `ARG` 或 `echo` 传密钥，构建历史会留存。
- 不要为了让构建通过而跳过 `tsc`、跳过依赖闭包或放宽 `.dockerignore` 到整个仓库。

改动本目录前先读 [AGENTS.md](AGENTS.md)。
