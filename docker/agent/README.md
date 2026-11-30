# locode-agent

Locode 的 AI Agent API。一个自包含 Node 服务（esbuild 打包的 `server.cjs`），内置 skills
与原生运行时依赖，离线可用。

- 监听端口：`3100`
- 健康检查：`GET /health` → `{"status":"ok"}`
- 运行用户：`node`（非 root）
- 工作目录：`/app`，运行期状态全部落 `/app/.agent-runtime`
- 需要持久化：`/app/.agent-runtime`（`runtime-agent-state.json`、附件、webfetch、traces）

> 状态落本地磁盘，**多副本不能共享**。要横向扩容需要共享卷 + 粘性路由。

---

## 快速开始

构建上下文**必须是仓库根目录**：

```bash
docker build -f docker/agent/Dockerfile -t locode-agent:dev .
```

准备模型配置（密钥不要写进命令行，避免进 shell history 与 `docker inspect`）：

```bash
cat > .env.agent <<'EOF'
AI_PROVIDER=qwen
AI_PROVIDERS=qwen
QWEN_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
QWEN_API_KEY=sk-xxxxxxxx
QWEN_MODELS=qwen-max
LOCODE_API_BASE_URL=http://locode-backend:8080/apis
TZ=Asia/Shanghai
EOF
chmod 600 .env.agent

docker run -d --name locode-agent -p 3100:3100 \
  --env-file .env.agent \
  -v locode-agent-state:/app/.agent-runtime \
  locode-agent:dev

curl -s http://localhost:3100/health        # {"status":"ok"}
docker logs locode-agent | head -5          # 应看到 skills 加载条数与 trace 级别
```

不带模型密钥也能启动，只是无法真正对话。

---

## 构建参数

| 参数 | 默认 | 说明 |
|---|---|---|
| `NODE_IMAGE` | `node:22-bookworm-slim` | 构建**与运行**共用同一镜像。必须 glibc（`@napi-rs/canvas` 是 `linux-x64-gnu`），不要换成 alpine |
| `NPM_REGISTRY` | `https://registry.npmjs.org` | 依赖源，仅构建阶段生效 |
| `RELEASE_TAG` | `dev` | 写入 `com.centit.locode.release-tag` |
| `RELEASE_COMMIT` | `unknown` | 写入 OCI `revision` |

```bash
docker build -f docker/agent/Dockerfile -t locode-agent:0.1.75 \
  --build-arg NPM_REGISTRY=https://registry.npmmirror.com \
  --build-arg RELEASE_TAG=0.1.75 \
  --build-arg RELEASE_COMMIT=$(git rev-parse HEAD) .
```

---

## 运行期环境变量

镜像内置默认：`NODE_ENV=production`、`TZ=UTC`、`WEB_API_HOST=0.0.0.0`、`WEB_API_PORT=3100`。

### 基础

| 变量 | 默认 | 说明 |
|---|---|---|
| `WEB_API_HOST` / `WEB_API_PORT` | `0.0.0.0` / `3100` | 监听地址与端口 |
| `TZ` | `UTC` | 容器时区，如 `Asia/Shanghai` |
| `NODE_ENV` | `production` | 不要修改 |
| `AGENT_SERVER_BUILD_ID` | 空 | `/health` 中回显，建议传 `RELEASE_TAG` |

### 后端接入

| 变量 | 说明 |
|---|---|
| `LOCODE_API_BASE_URL` | Agent 访问后端的地址，**含 context-path**，如 `http://locode-backend:8080/apis` |
| `MOBILE_AGENT_LOCODE_API_BASE_URL` | 移动端配对时下发的后端地址 |
| `LOCODE_LLM_BRIDGE_TOKEN` | LLM 网关令牌（走桥接模式时） |
| `LOCODE_LLM_TENANT_ORIGINS` | 桥接模式允许的租户 origin 列表 |
| `LOCODE_RESEARCH_PROVIDER` | 研究/检索实现选择 |

### 模型供应商

先选供应商，再按 `<PREFIX>` 配置该供应商。`<PREFIX>` 是供应商名大写后非字母数字转下划线
（`qwen` → `QWEN_`，`my-vendor` → `MY_VENDOR_`）。

| 变量 | 说明 |
|---|---|
| `AI_PROVIDER` | 当前启用的供应商，如 `qwen` |
| `AI_PROVIDERS` | 可用供应商列表（逗号分隔） |
| `<PREFIX>_BASE_URL` | 供应商 API 基址 |
| `<PREFIX>_API_KEY` | API 密钥 |
| `<PREFIX>_API_FORMAT` | 请求格式（如 `openai` / `anthropic`） |
| `<PREFIX>_MODELS` | 可用模型列表（逗号分隔） |
| `<PREFIX>_MODEL` | 默认模型 |
| `<PREFIX>_BLOCK_MODEL` | 复杂任务模型 |
| `<PREFIX>_PLANNER_MODEL` | 规划模型 |
| `<PREFIX>_THINKING` / `_THINKING_EFFORT` / `_MAX_THINKING_TOKENS` | 思考模式与预算 |
| `<PREFIX>_WEB_SEARCH` | 是否允许该供应商联网搜索 |

内置前缀：`OPENAI_`、`QWEN_`、`DEEPSEEK_`、`KIMI_`、`ZHIPU_`、`MI_`、`CENTIT_`、
`ANTHROPIC_`、`OPENCODE_`。`*_API_KEY` 为空时会回退到 `OPENAI_API_KEY`（或
`ANTHROPIC_API_KEY`）。

### 模型通用行为

| 变量 | 说明 |
|---|---|
| `MODEL_API_FORMAT` | 全局请求格式 |
| `MODEL_MAX_TOKENS` / `MODEL_MAX_TOKENS_FIELD` | 输出上限与字段名 |
| `MODEL_THINKING` / `MODEL_THINKING_EFFORT` / `MODEL_THINKING_BUDGET_TOKENS` | 思考模式 |
| `MODEL_WEB_SEARCH` / `MODEL_WEB_SEARCH_OPTIONS` / `MODEL_WEB_SEARCH_FORCE` | 联网搜索 |
| `MODEL_CONTEXT_CONFIG_JSON` / `MODEL_CONTEXT_WINDOW_TOKENS` | 上下文窗口配置 |
| `MODEL_OUTPUT_RESERVE_TOKENS` / `MODEL_AUTO_COMPACT_BUFFER_TOKENS` | 压缩与预留 |
| `MODEL_PRICING_JSON` | 计价表（用于成本统计） |
| `MODEL_REQUEST_TIMEOUT` / `MODEL_MAX_RETRIES` | 请求超时与重试 |

### 并发与端点

| 变量 | 说明 |
|---|---|
| `AGENT_MODEL_ENDPOINT_KIND` | 端点类型（本地 / 远程） |
| `AGENT_MODEL_LOCAL_MAX_CONCURRENCY` / `AGENT_MODEL_REMOTE_MAX_CONCURRENCY` | 并发上限 |
| `AGENT_MODEL_QUEUE_LIMIT` / `AGENT_MODEL_MAX_RETRIES` | 排队与重试 |

### Skills 与指令

| 变量 | 默认 | 说明 |
|---|---|---|
| `AGENT_SKILL_DIRS` / `CLAUDE_SKILL_DIRS` | `/app/skills` | skills 目录，多个用路径分隔符 |
| `CLAUDE_MANAGED_SKILLS_DIR` | 空 | 由平台管理的 skills 目录 |
| `AGENT_INSTRUCTION_FILES` / `CLAUDE_INSTRUCTION_FILES` | `/app/skills/AGENTS.md` | 指令文件 |
| `CLAUDE_CONFIG_DIR` | 空 | 配置目录覆盖 |
| `CLAUDE_CODE_EFFORT_LEVEL` | 空 | 努力程度（影响推理预算） |

### 运行时覆盖

| 变量 | 说明 |
|---|---|
| `AGENT_RUNTIME_MODEL` | 覆盖模型 |
| `AGENT_RUNTIME_VISION_MODEL` | 覆盖视觉模型 |
| `AGENT_RUNTIME_TIME_ZONE` | 业务时区（独立于容器 `TZ`） |
| `AGENT_RUNTIME_STATE_FILE` | 状态文件路径 |
| `AGENT_RUNTIME_WEB_SEARCH` | 覆盖联网搜索开关 |

### 追踪（`.agent-runtime/traces`）

`production` 下默认全关。

| 变量 | 说明 |
|---|---|
| `AGENT_TRACE_LEVEL` | `off` / `metadata` / `detailed` |
| `AGENT_TRACE_MAX_LEVEL` | 上限钳制，防止运行期调高过界 |
| `AGENT_TRACE_DIR` | 产物目录，默认 `/app/.agent-runtime/traces` |
| `AGENT_TRACE_API_ENABLED` | 是否开放追踪查询 API |
| `AGENT_TRACE_ALLOWED_ORIGINS` | 查询 API 跨域白名单 |
| `AGENT_TRACE_MAX_FILES` / `AGENT_TRACE_MAX_BYTES` | 文件数与总大小上限 |
| `AGENT_TRACE_RETENTION_DAYS` | 保留天数 |
| `AGENT_TRACE_QUEUE_MAX_EVENTS` / `AGENT_TRACE_QUEUE_MAX_BYTES` | 队列上限 |
| `AGENT_TRACE_INGEST_MAX_EVENTS` / `AGENT_TRACE_INGEST_MAX_BYTES` | 单次上报上限 |
| `AGENT_TRACE_DETAIL_MAX_BYTES` / `AGENT_TRACE_DETAIL_RETENTION_HOURS` | 明细上限 |
| `AGENT_TRACE_EXPORT_MAX_BYTES` | 导出上限 |
| `AGENT_TRACE_WRITER_BACKOFF_MS` / `AGENT_TRACE_WRITER_FAILURE_THRESHOLD` | 写入退避 |

### MCP 状态接口

| 变量 | 说明 |
|---|---|
| `LOCODE_MCP_STATUS_TOKEN` / `LOCODE_MCP_STATUS_TOKENS` | 访问令牌（单值 / 多值） |
| `LOCODE_MCP_ALLOWED_ORIGINS` | 跨域白名单 |
| `LOCODE_MCP_STATUS_RATE_LIMIT` / `LOCODE_MCP_STATUS_RATE_WINDOW_MS` | 限流条数与时间窗 |

### 抓取与 PDF

| 变量 | 说明 |
|---|---|
| `WEB_FETCH_TIMEOUT_MS` / `WEB_FETCH_MAX_BYTES` / `WEB_FETCH_MAX_MARKDOWN_CHARS` | WebFetch 限制 |
| `LOCODE_PDF_TEXT_EXTRACTOR` / `LOCODE_PDFTOTEXT_PATH` | PDF 文本抽取实现与可执行文件路径 |

> 完整默认值与示例见 `locode-www/.env.example`。数量较多，建议整份 `env_file` 注入，
> 不要在 compose / K8s 里逐条枚举。

---

## 与 web 镜像的关系

浏览器不直接访问 Agent。请求经 `locode-web` 转发：

```
浏览器 /locode2/agents/xxx
  → web nginx  rewrite  /api/agent/xxx
  → locode-agent:3100/api/agent/xxx
```

因此只需把 `locode-web` 的 `LOCODE_AGENT_ORIGIN` 指到本容器，Agent 本身**不需要对外暴露端口**。

Agent 回调后端则用 `LOCODE_API_BASE_URL`（含 `/apis`），走容器内网。

---

## 验证

```bash
# 1) 静态检查（秒级）
docker build --check -f docker/agent/Dockerfile .

# 2) 运行时验证（离线 / 只读根文件系统 / PDF 抽取 / skills / 健康检查）
cd locode-www && node docker/agent/test-image.mjs locode-agent:dev

# 3) 手动冒烟
docker run -d --name agent-check -p 13100:3100 locode-agent:dev
curl -fsS http://127.0.0.1:13100/health
docker logs agent-check 2>&1 | head -8
docker rm -f agent-check
```

---

## 排障

| 现象 | 原因 | 处理 |
|---|---|---|
| 容器一直不 healthy | `server.cjs` 启动失败 | `docker logs`；确认原生依赖与架构匹配（不可用 alpine） |
| `/health` 正常但对话报模型错误 | 模型变量缺失或不匹配 | 检查 `AI_PROVIDER`、`<PREFIX>_BASE_URL`、`<PREFIX>_API_KEY`、`<PREFIX>_MODELS` |
| 重启后会话丢失 | `/app/.agent-runtime` 未挂卷 | 挂 volume / PVC |
| 无法调用后端 | `LOCODE_API_BASE_URL` 少了 `/apis` | 补上 context-path |
| skills 未加载 | `AGENT_SKILL_DIRS` 指向了不存在的目录 | 默认应为 `/app/skills`，看启动日志的 `agent skills loaded: N` |
| 只读根文件系统下崩溃 | 状态目录不可写 | 把 `/app/.agent-runtime` 挂成可写的 emptyDir |

---

## 已知限制

- **单架构**：原生依赖按构建机架构安装，默认产出 `linux/amd64`。arm64 需在对应架构构建。
- **状态单点**：`.agent-runtime` 落本地盘，多副本不共享。
- **无优雅退出**：服务端未处理 `SIGTERM`，滚动更新会切断 SSE。用
  `terminationGracePeriodSeconds` + `preStop` 缓解。
