<script setup>
import { withBase } from 'vitepress';
</script>

# 移动端壳与打包

完成移动端页面（`.mobile.json`）与菜单发布后，除了直接通过手机浏览器访问 H5 链接外，Locode 仓库内置了基于 **Expo SDK 56 + React Native 0.85** 的企业级原生混合壳工程 **`@shenbi/mobile-shell`**（位于 `locode-www/apps/mobile-shell`），开箱提供原生登录、安全令牌持久化、原生二进制即时通讯（IM）、底部动态业务导航与一键 Android APK 打包能力。

## 1. `@shenbi/mobile-shell` 混合架构全景

`@shenbi/mobile-shell` 采用 **「高频系统底座纯原生 + 业务单据页面动态 WebView 承载」** 的混合架构，兼顾原生流畅度与低代码页面热更新免发版优势：

| 层级                   | 核心模块（真实工程实现）                   | 职责说明                                                                                                                                                                      |
| ---------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **原生认证与安全存储** | `Login` + `expo-secure-store`              | 支持 **内部登录（先腾 LDAP）** 与 **普通登录** 双模式，接入 `/sys/auth/beginSlide` 向右滑动安全验证，加密持久化登录态并支持启动自动续登                                       |
| **服务器动态配置**     | `ServerSettings` + `src/settings.ts`       | 支持在登录页随时修改 `API 地址`、`H5 地址` 与目标 `应用 ID`（默认指向 `Pntkpkaw`），无需重新编译即可切换本地联调或云端生产环境                                                |
| **混合底部 Tab 导航**  | 固定原生 Tab + 动态业务 Tab                | 左侧固定原生 **`聊天`**，中间动态拉取 `/app/runtime/{applicationId}/menus` 排名前列的移动端菜单，右侧固定 **`更多`** 与 **`我的`**                                            |
| **原生即时通讯（IM）** | `NativeImProvider`（STOMP over WebSocket） | 基于 `/ws/websocket` 二进制 STOMP 长连接承载企业单聊、项目群聊与审批催办消息推送                                                                                              |
| **免登单页容器**       | `RuntimeWebView`                           | 加载 `{h5BaseUrl}/{applicationId}/page/{pageId}?view=standalone`，自动隐藏 H5 重复顶栏，并通过 `locodeShell` Cookie 向内嵌页面同步 `locode2_store.accessToken` 实现零二次登录 |

## 2. 真机/模拟器原生登录与服务器绑定

在本地启动移动壳调试或安装 APK 后，首先进入原生登录页；点击底部 **`服务器配置`** 可直接核对或切换绑定的应用：

<div class="tutorial-phone-pair">
  <figure>
    <img :src="withBase('/screenshots/zero-to-one/mobile-shell-login.png')" alt="Locode 移动工作台原生登录界面" />
    <figcaption>Android 实机截图：原生登录页（支持先腾 LDAP 内部登录、普通登录、中英切换与向右滑动登录）</figcaption>
  </figure>
  <figure>
    <img :src="withBase('/screenshots/zero-to-one/mobile-shell-server-config.png')" alt="Locode 移动工作台服务器配置界面" />
    <figcaption>Android 实机截图：服务器动态配置页（绑定 API 地址、H5 地址与应用 ID Pntkpkaw）</figcaption>
  </figure>
</div>

默认运行配置位于 `apps/mobile-shell/src/settings.ts`（连接本地开发机时，真机需将 `localhost` 替换为开发电脑的局域网 IP）：

```ts
// apps/mobile-shell/src/settings.ts 核心默认配置结构
export const DEFAULT_SERVER_SETTINGS = {
  apiBaseUrl: 'https://cloud.centit.com/locode/v2/api',
  h5BaseUrl: 'https://cloud.centit.com/locode/v2/applications',
  applicationId: 'Pntkpkaw',
  entryPageId: 'b47297c03c5fccc96f7f39babff17790', // 对应「移动工作台」页面 ID
};
```

本地开发调试可直接运行：

```bash
# 启动 Expo Metro 开发服务并在已连接的 Android 真机/模拟器上运行
pnpm --filter @shenbi/mobile-shell start
pnpm --filter @shenbi/mobile-shell android
```

## 3. 一键打包 Android Release APK（Windows / Linux / macOS）

`@shenbi/mobile-shell` 内置了完整的自动化构建脚本（`scripts/build-apk.mjs` 与 Windows 专用封装 `scripts/Build-Apk.ps1`），自动串联参数注入、Expo 原生工程复用与 Gradle `:app:assembleRelease` 编译。

### 打包前置环境检查

- **JDK 17**（标准 OpenJDK / Oracle JDK 17，配置 `JAVA_HOME`）
- **Android SDK**（包含 `buildTools 36.0.0`、`compileSdk 36`、`ndk 27.1.12297006`，配置 `ANDROID_HOME`）
- 工作区依赖已安装（在 `locode-www` 根目录执行过 `pnpm install --frozen-lockfile`）

### 执行打包命令

在 `locode-www` 根目录下打开 PowerShell 执行：

```powershell
# Windows 一键指定服务端环境地址与 Android 包名打出 Release APK
pnpm --filter @shenbi/mobile-shell build:apk:windows `
  -Url https://cloud.centit.com/locode/shenbi `
  -ApplicationId com.centit.locode.shenbi

# macOS / Linux 等价命令：
# pnpm --filter @shenbi/mobile-shell build:apk --url https://cloud.centit.com/locode/shenbi --application-id com.centit.locode.shenbi
```

构建脚本会自动推导对应的 `API` 与 `H5` 地址并驱动 Gradle 完成打包，实测构建日志如下：

```text
环境：https://cloud.centit.com/locode/shenbi
API：https://cloud.centit.com/locode/v2/api
H5：https://cloud.centit.com/locode/v2/applications
Android 包名：com.centit.locode.shenbi
签名：沿用工程 release 配置（默认 debug 签名）
复用已配置的 Android 工程；原生图标/插件配置变化后需重新 prebuild
...
> Configure project :
[ExpoRootProject] Using the following versions:
  - buildTools:  36.0.0
  - minSdk:      24
  - compileSdk:  36
  - targetSdk:   36
  - ndk:         27.1.12297006
  - kotlin:      2.1.20
...
> Task :app:packageRelease
> Task :app:assembleRelease

BUILD SUCCESSFUL in 30s
379 actionable tasks: 30 executed, 349 up-to-date
APK：...\locode-www\apps\mobile-shell\output\apk\com.centit.locode.shenbi-0.1.0-1-release.apk
大小：78541446 字节（74.90 MiB）
SHA256：b1d4c74852edaa5b3ecf55103c5a806a96b...
```

> [!TIP]
> **离线应用内容包同步导出**：若目标客户属于内网隔离环境，可在 IDE 左侧 **`版本与发布 -> 导出内容`** 中将应用已发布的页面、接口、本体、流程与表结构元数据一键导出为离线内容包，与生成的 `.apk` 安装包一同交付部署：

![Pntkpkaw 版本与发布 -> 导出内容实拍：导出开发态或指定 Git Release 快照的完整应用内容包](/screenshots/zero-to-one/mobile-shell-export-pack.png)

---

## 全流程通关复盘

恭喜！通过以上 7 个步骤，我们已经走完了 Locode 企业级全栈应用的真实交付闭环：

1. **租户立项与双通道接入**：后台建应用挂载 H2 库，`Locode MCP 配置向导` 签发受控 PAT 令牌。
2. **需求与计划先行**：Markdown 分栏沉淀 SRS 与重设计计划，驱动内置 `ShenBi Max` 收敛边界。
3. **语义与物理双层建模**：字典枚举 + `21 对象` 业务本体（含动作与状态机）+ `tableDesign` 物理表结构。
4. **接口与多模式工作流**：11 节点复合校验保存 Gateway 接口 + `S/O/W/L/F` 五类审批流规则。
5. **PC 与移动双端协同**：`1200 × 800` 桌面管理页与 `375 × 667` Ant Design Mobile 掌上工作台/审批页。
6. **白盒权限与版本固化**：IDE `权限管理` 角色×菜单×接口矩阵、`发布中心` 正式升版与 `Git 保存` 快照。
7. **原生混合壳交付**：接入 `@shenbi/mobile-shell`（Expo + React Native）完成原生登录、IM 与 Release APK 打包。
