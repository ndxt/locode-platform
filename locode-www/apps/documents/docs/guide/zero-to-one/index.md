<script setup>
import { withBase } from 'vitepress';
</script>

# 总览

本专栏基于租户 **「测试与演示（`topUnit=Toftxj8v`）」** 下的真实工程 **《库存管理系统（`TestOnt01`）》** 与 **《移动端壳测试（`Pntkpkaw`）》** 实机录制编写，完整演示如何以 **IDE 内置 `ShenBi Max` 智能体 + 外部 Locode MCP 客户端** 作为主力构建者，从立项一路交付 **PC 管理端、移动端 H5 页面与独立 Android 原生安装包（APK）**。

![库存管理系统（TestOnt01）IDE 实机工作台：左侧文件树与流程组件栏、中间审批流画布、右侧节点属性与 ShenBi Max 实时分析结果](/screenshots/zero-to-one/deliverables-overview.png)

## 1. 双通道智能研发分工

Locode 将同一套受控工程能力同时开放给 **IDE 右侧内置智能体（`ShenBi Max`）** 与 **外部 MCP 客户端（Codex / Claude Code / OpenCode 等）**，两路通道围绕同一应用工作区无缝接力：

| 研发通道                               | 核心定位与优势环节                                                                                                                                                                                                            | 实机交互方式                                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **内置 `AI 智能助手`（`ShenBi Max`）** | 按任务加载领域技能（`locode`、`locode-requirements`、`locode-ontology`、`locode-db`、`locode-api`、`locode-flow`、`locode-page`、`locode-mobile` 等）与工作区上下文，适合需求梳理、重设计计划、多模式审批流对比与双端页面精修 | 直接在 IDE 右侧面板选择模型（如 `centit/qwq`）输入自然语言，实时观察 `思考中` 与工作区工具调用徽标          |
| **外部客户端 `Locode MCP`**            | 通过个人访问令牌（PAT）在本地终端或外部 AI IDE 调用 `context_get`、`db_read_context`、`ontology_summary`、`artifact_stage`、`gateway_run` 等标准 MCP 工具，适合批量建模、接口契约校验与自动化联调                             | 在 IDE 顶栏打开 **`Locode MCP 配置向导`** 生成客户端命令，并通过 WebSocket 状态通道实时回传最近调用的工具名 |
| **开发者白盒门禁（Human Gate）**       | 对物理表 DDL 执行、角色权限矩阵（PAT 令牌默认禁止直接越权改权限）与正式版本发布做最终把关                                                                                                                                     | 在 `tableDesign`、`权限管理`、`发布中心` 与 `版本与发布（Git）` 面板核验后确认提交                          |

## 2. 实战样板工程与核心工件全景

为覆盖完整的桌面端复杂业务建模与真机原生壳打包，本教程串联两个真实应用：

| 样板应用         | 应用 ID     | 承载的实战内容与真实工件规模                                                                                                                                                                                                                                                                                               |
| ---------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **库存管理系统** | `TestOnt01` | 完整软件需求文档（SRS）与重设计执行计划、`21 对象 · 16 关系 · 180 字段` 业务本体（`ontology`）、`TestOnt01:H2` 物理表设计（`P2_PURPOSE_REQUEST` 等）、复合 Gateway 接口（`出库审批宏-保存验收出库单`）、五种审批流（`S会签 / O或签 / W票决 / L逐层 / F自由`）、PC 页面、6 角色 × 28 模块权限矩阵、`发布中心` 与 `Git 保存` |
| **移动端壳测试** | `Pntkpkaw`  | `375 × 667` 手机视口下的 `移动工作台` 与 `请假详情` 审批页（基于 Ant Design Mobile 组件契约），以及 `@shenbi/mobile-shell`（Expo SDK 56 + React Native）默认绑定的真机运行与 APK 打包目标                                                                                                                                  |

<figure class="tutorial-media">
  <video
    class="tutorial-video"
    :src="withBase('/screenshots/zero-to-one/v2-agent-sop-plan.mp4')"
    :poster="withBase('/screenshots/zero-to-one/agent-plan-thinking.png')"
    autoplay
    loop
    muted
    playsinline
    controls
    preload="metadata"
  ></video>
  <figcaption>实机录屏：在《库存管理系统》中分栏查阅需求文档，右侧调用内置 ShenBi Max（centit/qwq）实时读取工作区工件并输出五种审批模式对比与架构拆解</figcaption>
</figure>

## 3. 七步通关目录

1. **[新建项目与 MCP](./step-1-project-and-ai.md)**：在租户后台创建应用并挂载内置 H2 数据库，打开 `Locode MCP 配置向导` 管理 PAT 令牌并实调 MCP 工具。
2. **[需求与研发计划](./step-2-requirements-and-plan.md)**：使用 Markdown 分栏维护 SRS 需求说明书与重设计执行计划，驱动内置 `ShenBi Max` 拆解实施边界。
3. **[数据与本体建模](./step-3-data-and-ontology.md)**：用 MCP 与内置技能构建 `21 对象 · 16 关系 · 180 字段` 业务本体（含动作与状态机），并落地 `P2_PURPOSE_REQUEST` 主从物理表。
4. **[接口与审批流程](./step-4-api-and-workflow.md)**：编排 11 节点复合校验保存接口（`.api.json`），配置 `S会签 / O或签 / W票决 / L逐层 / F自由` 审批流节点规则。
5. **[PC 与移动页面](./step-5-pc-and-mobile-pages.md)**：在桌面 `1200 × 800` 与移动 `375 × 667` 双视口下构建 PC 业务表单页与掌上工作台、审批详情页。
6. **[权限配置与发布](./step-6-permission-and-release.md)**：通过 MCP 编排菜单树，在 IDE `权限管理` 完成角色×菜单×接口矩阵授权，经 `发布中心` 与 `Git 保存` 固化版本。
7. **[移动端壳与打包](./step-7-mobile-shell-and-apk.md)**：深入 `@shenbi/mobile-shell` 原生混合壳（LDAP 滑块登录、STOMP 即时通讯、`RuntimeWebView` 免登桥接），在 Windows 下打出签名 Release APK。
