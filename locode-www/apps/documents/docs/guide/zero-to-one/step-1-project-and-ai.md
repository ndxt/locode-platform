<script setup>
import { withBase } from 'vitepress';
</script>

# 新建项目与 MCP

项目实战的第一步是在租户管理后台完成应用立项与数据库初始化，随后在 IDE 工作台中打通 **内置 `ShenBi Max` 助手** 与 **外部 `Locode MCP` 客户端** 双路 AI 通道。

## 1. 在租户管理后台新建应用

按照平台租户契约，应用由租户管理员在管理台（`/admin?topUnit=Toftxj8v`）统一创建，开发 IDE 负责打开与切换已有应用：

1. 确认左上角租户切换器处于目标租户（如 **`测试与演示`**），在 **`我的应用`** 列表右上角点击 **`+`** 按钮打开 **「新建应用」** 弹窗。
2. 填写 **应用名称**（例如 `物资库存协同系统`，或直接进入已建好的样板应用 **`库存管理系统（TestOnt01）`**）、选择 **项目经理**。
3. 勾选 **「同时创建应用本地数据库」**：平台会自动为该应用初始化独立的内置 H2 文件库资源（如 `TestOnt01:H2`），开箱即可进行物理建表、主外键同步与 Gateway SQL 调试。

![租户管理中心实拍：测试与演示租户下的应用列表与新建应用弹窗](/screenshots/zero-to-one/admin-create-app.png)

点击应用名称即可进入 Locode IDE 主工作区。左侧为应用全量工件树（业务模块目录、`.ontology.json`、`.api.json`、`.flow.json`、`.md` 与 `tableDesign`），右侧常驻 **`AI 智能助手`（`ShenBi Max`）** 面板：

![进入库存管理系统（TestOnt01）IDE 工作台：左侧 118 节点文件树与右侧 ShenBi Max 助手面板](/screenshots/zero-to-one/ide-workspace-overview.png)

## 2. 打开 Locode MCP 配置向导管理令牌

当您希望在本地终端或外部 AI 编程工具（**Codex**、**Claude Code**、**OpenCode**、**Antigravity** 等）中直接读写当前应用工件时，点击 IDE 顶栏右侧的 MCP 图标打开 **`Locode MCP 配置向导`**：

![Locode MCP 配置向导（Claude Code 标签页）：查看当前生效的历史令牌与过期时间](/screenshots/zero-to-one/mcp-setup-dialog.png)

展开底部的 **`高级设置与故障排查`**，可以看到平台对 MCP 鉴权与租户上下文绑定的真实运行机制：

- **用户级独立 PAT 凭证**：`LOCODE_AUTH_MODE = bearer (PAT)`，使用独立个人访问令牌，不依赖浏览器 Cookie，也不会替换当前浏览器登录 Session；若令牌泄露可在 **「历史令牌」** 列表随时一键 **「撤销」**。
- **应用与租户精确绑定**：向导自动识别当前打开的目标租户与目标应用（例如 `topUnit=Toftxj8v`、`applicationId=TestOnt01`），并生成连接状态作用域 `LOCODE_MCP_STATUS_SCOPE`，让 IDE 顶栏通过 `/api/agent/mcp/status/ws` WebSocket 实时感知外部 MCP 客户端在线状态与最近一次调用的工具名称。

![展开历史令牌与高级设置与故障排查：核对目标租户 Toftxj8v、应用 TestOnt01 与连接作用域](/screenshots/zero-to-one/mcp-client-connect.png)

典型客户端注册命令如下（以 Claude Code / Codex HTTP 模式为例）：

```bash
# Claude Code 注册 Locode MCP 服务
claude mcp add --transport http locode http://localhost:5188/apis/locode/mcp/http \
  --header "Authorization: Bearer lcmcp_<你的个人访问令牌>"

# Codex 注册 Locode MCP 服务
codex mcp add locode --url http://localhost:5188/apis/locode/mcp/http \
  --bearer-token-env-var LOCODE_MCP_TOKEN
```

<figure class="tutorial-media">
  <video
    class="tutorial-video"
    :src="withBase('/screenshots/zero-to-one/v1-mcp-connect-and-follow.mp4')"
    :poster="withBase('/screenshots/zero-to-one/mcp-client-connect.png')"
    autoplay
    loop
    muted
    playsinline
    controls
    preload="metadata"
  ></video>
  <figcaption>实机录屏：从租户后台新建应用 → 进入 TestOnt01 工作台 → 打开 Locode MCP 配置向导查看 Codex / Claude Code 令牌与高级诊断参数</figcaption>
</figure>

## 3. 外部客户端实调 MCP 工具验证连通性

配置完成后，在外部客户端可直接调用只读探测工具验证链路。以下是针对 `TestOnt01` 实测调用的三个核心入门工具：

1. **`application_list`**：列出当前令牌可访问的全部租户应用（确认返回 `TestOnt01` `库存管理系统` 与 `Pntkpkaw` `移动端壳测试`，`topUnit: "Toftxj8v"`）。
2. **`context_get`**：读取应用模块索引、工件统计与已挂载的平台技能清单（不拉取大体积草稿正文，节省上下文窗口）：

```json
// MCP Tool Call: context_get
{
  "applicationId": "TestOnt01"
}
```

3. **`db_list_resources` + `mcp__locode_dictionary__list`**：核查应用绑定的数据源与租户字典目录：

```json
// MCP Tool Call: db_list_resources
{
  "applicationId": "TestOnt01"
}
// 实测返回核心字段摘录：
// defaultDatabaseId: "TestOnt01:H2"（库存管理系统【内置文件数据库】）
```

> [!IMPORTANT]
> **无默认应用时的显式传参规范**：当你的 MCP 配置未固定 `LOCODE_APPLICATION_ID` 环境变量时，每次调用 `context_get`、`file_search`、`db_read_context`、`ontology_summary` 等工具均需显式传入 `"applicationId": "TestOnt01"`，避免跨应用误写。

下一节我们将打开应用内的 Markdown 需求说明书与重设计计划，驱动内置 **`ShenBi Max`** 完成业务范围收敛与实施路线拆解。
