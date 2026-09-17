# 交互界面（frontpage）文档

`locode-www` 前端monorepo 的跨包文档集中在这里。

## 阅读入口

1. 日常开发先看 `locode-www/packages/*/README.md`（包级接口、契约、扩展规则）。
2. 跨包设计背景、冻结结论、路线图再看本目录。
3. 注意：`Description/architecture-overview.md` 为**历史设计文档**（2026-02-20，并行执行计划已完成，
   文首附 2026-09-16 过期事实清单）；当前权威入口为 `locode-www/README.md` 与
   `packages/editor-plugins/api/README.md`。

## 目录约定

- `Description/`：仍有效的跨包设计、契约冻结与规范文档
  - `process-designer/`：流程设计器相关规范
  - `mobile/`：移动端组件目录与远程对话架构
- `process/`：开发过程文档（路线图、各特性实施过程）
  - `archive/`：已归档的历史阶段文档（编辑器插件化等）

## 维护规则

1. 包级接口说明优先写到对应 `packages/*/README.md`。
2. 本目录只保留跨包背景、路线图、冻结结论和历史追溯。
3. 新增文档不要和包 README 重复描述同一份接口。
4. 已完成且不再作为当前入口的阶段性文档，可逐步移动到 `process/archive`。
