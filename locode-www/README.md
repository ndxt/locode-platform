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
