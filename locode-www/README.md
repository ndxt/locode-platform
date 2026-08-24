# Locode Platform - WWW

这是 Locode2 项目的 monorepo，使用 pnpm workspaces 进行管理。

## 目录结构

- `packages/*`: 包含项目中的各个独立包。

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

Agent、Skill 与 MCP 的完整文档分层和更新流程见 `docs/active/agent-skill-mcp-documentation-governance.md`。

## 重启 Locode 后台与 MySQL

当 `locode-backgound-apis` 无响应时，可以用仓库内的 PowerShell 脚本按依赖顺序重启后台和 MySQL：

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
http://localhost:5173/?locodeDevAuth=1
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
http://localhost:5173/?locodeDevAuth=0
```

或在浏览器控制台清理：

```js
localStorage.removeItem('locode.devAuthBypass');
```
