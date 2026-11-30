# Locode Platform - WWW

这是 Locode2 项目的 monorepo，使用 pnpm workspaces 进行管理。

## 目录结构

- `packages/*`: 包含项目中的各个独立包。
- `apps/*`: 前端应用（`preview`、`locode-shell`、`applications` 等，区别见下文[前端应用一览](#前端应用一览)）。

即时通讯使用 applications 内的聊天入口和编辑器“项目组员”，公共能力位于 `packages/im`。
旧独立门户 `apps/im`（`@locode/im`、5180 端口）已删除，不再作为启动或部署入口。

## 快速开始

1. 安装依赖：

   ```bash
   pnpm install
   ```

2. 构建所有包：

   ```bash
   pnpm -r build
   ```

3. 代码风格与质量（ESLint + Prettier）：
   - 代码检查：
     ```bash
     pnpm lint
     ```
   - 自动修复：
     ```bash
     pnpm lint:fix
     ```
   - 代码格式化（Prettier）：
     ```bash
     pnpm format
     ```
   - 检查是否符合格式：
     ```bash
     pnpm format:check
     ```

4. Git 提交前校验（husky + lint-staged）：
   - 提交时将自动对暂存文件执行 ESLint 修复与 Prettier 格式化。
   - 如遇钩子未生效，可在仓库根目录设置 hooks 路径到本项目：
     ```bash
     git config core.hooksPath ./locode-www/.husky
     ```
   - 不建议跳过钩子，必要时可使用：`git commit --no-verify`。

## 前端应用一览

三个前端应用共享同一套源码（互相 import），但定位不同：

| 应用                   | 标题           | 定位                                                                                  | 认证                               | 数据来源                                                             | 默认端口                                  |
| ---------------------- | -------------- | ------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------- | ----------------------------------------- |
| `@shenbi/preview`      | 乐扣低代码平台 | 编辑器工作台本体：页面设计器、TabManager、虚拟文件系统、Figma 导入、各类编辑器插件    | 无登录门槛                         | 默认本地（IndexedDB 虚拟文件系统 + demo fixtures），不依赖后端也能跑 | 5173（`PREVIEW_PORT`）                    |
| `@shenbi/locode-shell` | 乐扣后台编辑器 | 在 preview 外套一层平台壳：登录认证、租户/项目/应用上下文、文档中心入口，组成完整产品 | `useLocodeAuth`，未登录跳 `#login` | `LocodeApiClient` 对接真实后端（`/apis/locode` 代理）                | 5173（Vite 默认）                         |
| `@shenbi/applications` | -              | 面向最终用户的应用运行门户（登录后使用已搭建的应用，支持 password/ldap 登录模式）     | 自带登录页                         | 真实后端                                                             | 8890（`APPLICATIONS_PORT`，`strictPort`） |

代码关系：`locode-shell/src/App.tsx` 直接复用 `preview/src/App.tsx`（`PreviewShellApp`），不是两份独立实现。

选择建议：

- **调编辑器本身**（组件、画布、schema、引擎）：跑 `preview`，不需要登录，不依赖后端。
- **调完整业务流程**（登录 → 选租户/项目 → 编辑真实应用数据）：跑 `locode-shell`。
- **验收最终用户体验**：跑 `applications`。

启动命令：

```bash
pnpm --filter @shenbi/preview dev        # 只要编辑器
pnpm --filter @shenbi/locode-shell dev   # 编辑器 + 平台壳（对接后端）
pnpm preview:web                         # 三件套：preview + applications + AI web-api
```

`preview:web` 默认在 **5173** 提供乐扣产品首页。访问 `http://localhost:5173/`，点击「文档中心」阅读产品帮助，或选择「进入研发中心」打开 ShenBi 系统管理。
应用门户默认使用 **8890**，AI web-api 默认使用 **3100**。
编辑器和应用门户端口被本工作区对应的旧 Vite 服务占用时，会自动停止旧服务并等待端口释放，再继续启动，
不再自动递增到 5174、5175。其他程序或其他工作区占用时会提示并退出，需要手动处理。
需要自定义编辑器端口时，设置 `PREVIEW_PORT`，该端口同样固定。

`preview` 同时是 Playwright e2e 的宿主（`apps/preview/e2e/`、`gateway-debug.html` 等调试页）。

## 切换后端服务（启动参数）

三个应用的 `/apis/locode` 代理统一由 `apps/locode-proxy.config.ts` 控制，可用启动参数一键切换后端，优先级：**启动参数 > 环境变量 `LOCODE_API_PRESET` > 默认本机**。

| 参数                           | 目标后端                                              |
| ------------------------------ | ----------------------------------------------------- |
| `-local`（默认，不带参数同效） | 本机 `http://localhost:8080`                          |
| `-localhost`                   | 本机 `http://localhost:8080`                          |
| `-yang`                        | `http://192.168.133.23:8080`                          |
| `-company-ip`                  | `http://192.168.134.250:30659`                        |
| `-company-cloud`               | `https://cloud.centit.com/locode/v2`（重写为 `/api`） |

用法示例：

```bash
pnpm --filter @shenbi/locode-shell dev -yang      # 用 192.168.133.23 的后端
pnpm --filter @shenbi/preview dev -company-cloud  # 用云端后端
pnpm preview:web -t yang                          # 三件套切后端（preview:web 用 -t 风格）
LOCODE_API_PRESET=yang pnpm --filter @shenbi/preview dev   # 环境变量方式
```

实现说明：

- 参数由 `scripts/vite-dev-with-preset.mjs` 启动器拦截（三个应用的 `dev` 脚本均经过它或各自的 `scripts/dev.mjs`），转成 `LOCODE_API_PRESET` 环境变量后再启动 vite；其余参数原样透传。
- 直接调用 vite 时也支持 `vite -- -yang` 写法（`locode-proxy.config.ts` 会扫描命令行参数兜底）。
- 也可用 `LOCODE_API_TARGET` 直接指定任意目标地址（优先于预设目标）。

## 局域网访问开发服务器

三个应用的 dev server 均监听 `0.0.0.0`，局域网内其他机器可直接通过本机 IP 访问，例如：

```text
http://<本机IP>:5173/
```

- 如需收窄绑定地址，可设置 `VITE_DEV_HOST`（如 `VITE_DEV_HOST=localhost`）。
- 其他机器连不上时，请检查 Windows 防火墙是否放行了 Node.js。
- Windows 下强杀顶层进程（如 pnpm/bash）时，内核不会通知子进程，vite 可能成为孤儿进程继续占用端口。已做两层缓解：
  - 各 dev 启动器收到 SIGINT/SIGTERM 时会主动 `taskkill /T` 杀掉 vite 进程树（正常 Ctrl+C 场景基本不泄漏）；
  - 仍有残留时一键清理：`pnpm dev:stop`（按端口 5173/5174/5175/8890/3100 查找并结束 node 监听进程，也可 `pnpm dev:stop 5173` 指定端口）。

## 同步本地 Locode Skills

仓库根 `skills/` 是九个 Locode Skills 的唯一内容真源。更新后先校验并预览本机同步范围：

```bash
pnpm skills:check
node scripts/sync-locode-skills.mjs --dry-run
```

确认无误后再同步：

```bash
pnpm skills:sync:locode
```

脚本默认覆盖同步到当前用户的 Agent Skill 目录：

```text
~/.agents/skills
```

本机安装目录不是提交源；所有修改都必须回到仓库 `skills/`。同步后若客户端没有自动发现更新，再重启客户端。普通使用者的安装、更新和备份策略见 `packages/locode-skills/README.md`。

Agent、Skill 与 MCP 的完整文档分层和更新流程见 `../document/shenbi/Description/agent-skill-mcp-documentation-governance.md`。

## 重启 Locode 后台与 MySQL

当 `locode-backgound-apis` 无响应时，优先检查 MySQL 连接、锁等待和后台连接池。现场反馈中数据库相关异常较常见，只重启后台可能不能恢复；确认需要联合重启或运维明确要求时，使用下面的一键流程。重启后恢复不等于已经证明 MySQL 是根因，还要排查网络、Redis、资源不足及应用异常。完整步骤、故障取证和失败恢复见 [后台与 MySQL 重启操作说明](scripts/restart-locode-platform-services.md)。

1. 后台 `platform-prev/locode-backgound-apis` 缩容到 `0`。
2. 数据库 `platform5-2/mysql8` 缩容到 `0`。
3. MySQL 扩容到 `1`，等待 Deployment Ready 并通过 MySQL 协议握手检查。
4. 后台扩容到 `1`，等待 Deployment Ready。

脚本使用 PowerShell 7（`pwsh`），会安全提示输入 KubeSphere 凭据，默认用户名为 `admin`。密码只用于建立本次 KubeSphere 会话，不会写入脚本、日志或仓库。当前集群入口使用 HTTP，仓库命令已经内置固定内网许可和“检查通过后直接执行”；凭据的网络保护强度与现有网页登录相同，因此只应在可信内网运行。

直接执行重启：

```powershell
pnpm ops:restart:locode
```

这一个命令会先完成全部无修改检查；检查失败时立即退出，检查通过后自动按依赖顺序重启，不再要求输入 `RESTART`。仍然需要按提示输入 KubeSphere `admin` 密码。

如果某次只想检查、不执行重启，可以额外使用：

```powershell
pnpm ops:restart:locode -CheckOnly
```

脚本只默认允许预设的 KubeSphere 入口和 `default` 集群，并会校验 Deployment 身份、HPA、MySQL 的 `/var/lib/mysql` 数据 PVC（必须为 `Bound`）、Service selector、NodePort 和当前副本数；MySQL 启动后还会读取 MySQL 协议握手，不需要读取或保存数据库密码。失败时会刷新登录会话并优先恢复 MySQL，只有数据库健康后才恢复后台。启动脚本前已经长期处于 `Terminating` 的历史 Pod 会告警但不会被强制删除；本次缩容产生的 Pod 必须真正退出后才会继续。

当前控制台使用单集群 API，脚本默认 `-ApiPrefix /apis`，核心资源使用 `/api/v1`。只有实际采用多集群代理的控制台才传 `-ApiPrefix /apis/clusters/default`；前缀中的集群必须与 `-Cluster` 一致。

退出码：`0` 表示检查或重启成功；`1` 表示检查/重启失败（如果已经修改过副本，则自动恢复完整）；`2` 表示自动恢复不完整，需要立即按“先 MySQL、后后台”的顺序人工检查。

## 创建新包 (Create New Package)

本项目使用 [Plop.js](https://plopjs.com/) 来标准化新包的创建流程。

### 步骤

1. **运行生成命令**：
   在项目根目录下运行以下命令：

   ```bash
   pnpm gen
   ```

2. **填写交互信息**：
   终端会提示你输入以下信息（提示为中文，保留关键术语如 package、template）：
   - **package name**：包名（不含 `@locode/` 前缀，脚本会自动添加），输入将自动清洗为 kebab-case，例如输入 `UI Kit`，最终包名为 `@locode/ui-kit`。
   - **package description**：包的简短描述。

3. **自动生成文件**：
   脚本将会在 `packages/` 目录下自动创建新包，包含以下标准结构：
   - `package.json`: 预配置好的包信息。
   - `tsconfig.json`: 继承自根目录的 TypeScript 配置。
   - `README.md`: 包含包名和描述的文档。
   - `src/index.ts`: 初始入口文件。

### 示例

假设你要创建一个名为 `utils` 的工具包：

```bash
$ pnpm gen
? 请输入包名（不含 @locode/ 前缀）： utils
? 请输入 package 描述： 常用工具函数
```

完成后，你将在 `packages/utils` 看到新生成的包。

## 代码规范与提交信息（中文）

- 提交信息默认使用简体中文，并遵循 Conventional Commits 的 `type(scope): summary` 格式。
- 规范详情见 `.trae/rules/project_rules.md`，示例：
  - `feat(example-pkg): 增加 hello 方法返回字符串而非打印`
  - `fix(plop): 修复包名清洗导致多余连字符`
  - `chore: 忽略 pnpm-lock.yaml 并移除索引`

## 开发者工具建议

- VSCode 安装并启用插件：ESLint、Prettier。
- `.editorconfig` 已提供基础编辑器统一配置。

## 本地开发登录绕过

`apps/locode-shell` 在 Vite dev 模式下支持临时绕过乐扣后台登录，便于本地开发。该开关只在 `import.meta.env.DEV` 为 `true` 时生效，生产构建不会启用。

启用方式：

```text
http://localhost:5173/admin?locodeDevAuth=1
```

也可以在浏览器控制台持久启用：

```js
localStorage.setItem('locode.devAuthBypass', '1');
```

可选参数：

```text
?locodeDevAuth=1&devUser=admin&devTopUnit=xxx
```

关闭方式：

```text
http://localhost:5173/admin?locodeDevAuth=0
```

或在浏览器控制台清理：

```js
localStorage.removeItem('locode.devAuthBypass');
```
