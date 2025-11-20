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

## 创建新包 (Create New Package)

本项目使用 [Plop.js](https://plopjs.com/) 来标准化新包的创建流程。

### 步骤

1. **运行生成命令**：
   在项目根目录下运行以下命令：
   ```bash
   pnpm gen
   ```

2. **填写交互信息**：
   终端会提示你输入以下信息：
   - **package name**: 包名（**注意**：不需要输入 `@locode/` 前缀，脚本会自动添加）。例如输入 `ui-kit`，最终包名将是 `@locode/ui-kit`。
   - **package description**: 包的简短描述。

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
? package name (without @locode/ prefix): utils
? package description: Common utility functions
```

完成后，你将在 `packages/utils` 看到新生成的包。
