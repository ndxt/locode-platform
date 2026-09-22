# 应用地图（applicationMap）功能清除方案

> 状态：已执行（2026-09-22，三个变更集一次性落地；决策点处置：①AI 工作流按 modules/pages 上下文直接生成；②issues-sidebar-e2e 改用 files fixture 作宿主保留；③两发行包升 2.0.0；④清理 SQL 见 `document/platform/sql/p12_remove_application_map_documents.sql`，由部署时执行；⑤历史过程文档全部保留未动。执行中发现并同步清理了方案未列的 4 处：`ModuleControllerApplicationMapTest`、`WorkspaceFilePaths` 保留名、`ApplicationVersionManagerImpl` 导入导出两处、发行验证脚本 `test-locode-release-candidate.mjs`）
> 日期：2026-09-21
> 基线：master `c6d7920dc`（行号以该版本为准，后续代码漂移需重新核对）
> 背景：应用地图设计文档已从项目中删除，本方案盘点全仓剩余相关代码（后端 / 前端 / AI Agent）并制定分批清除计划。

---

## 一、残留代码全景盘点

### A. 后端 Java（locode-platform-core，application 模块）

| 位置 | 内容 |
|---|---|
| `application/controller/ModuleController.java:13,47,145-178` | 3 个 REST 端点：`GET/PUT /module/applicationMap/{applicationId}`、`POST .../baseline`；私有方法 `checkApplicationReadPower`（183 行）**仅**被地图端点使用，需一并删除 |
| `application/service/ApplicationMapManager.java` | 接口（25 行） |
| `application/service/impl/ApplicationMapManagerImpl.java` | 实现（575 行：schema v2 校验、revision 乐观锁、基线确认，存储于 `F_APPLICATION_DOCUMENT`） |
| `src/test/.../ApplicationMapManagerImplTest.java` | 测试（243 行） |
| `application/po/ApplicationDocument.java:37,57,108,113` | `DOC_TYPE_APPLICATION_MAP` 常量、`isSingletonDocType` 分支、@Schema 描述（**PO/DAO/表本身保留**，其他 docType 仍在用） |
| `application/service/ApplicationDocumentManager.java:32` | javadoc 提及 |
| i18n `messages.properties` + `messages_en.properties` | 各 **24 个** `error.611.application_map_*` / `error.702.application_map_revision_conflict` 键 |
| 存量数据 | `F_APPLICATION_DOCUMENT` 表中 `DOC_TYPE='applicationMap'` 行（需迁移 SQL 清理） |

### B. 前端包（locode-www/packages）

- **`packages/application-map/`** — 整包 `@shenbi/application-map`（schema/normalize/diff/merge/fingerprint/plan/validation，11 源文件）
- **`packages/editor-plugins/application-map/`** — 整包 `@shenbi/editor-plugin-application-map`（66 文件：Workspace/Canvas/Node/Edge、2 个布局/_diff worker、空间索引、scanner、store、runtime、plugin）
- `packages/editor-plugins/files/src/file-references.ts:76` — 仅注释提及 scanner（改注释即可）
- `packages/locode-skills/src/manifest.mjs:15,29` — `SKILL_NAMES` 含 `locode-application-map`、`SKILL_ROUTING.applicationMap`；版本号需升级（`prepare-package.mjs` 有技能数量校验，需联动）
- `packages/locode-mcp/`（独立发行包）— `test/bundle-health.test.ts:13,44`、`test/package.test.ts:21` 技能清单断言；`VALIDATION.md`、`RELEASE_NOTES.md` 文档
- `packages/locode-skills/README.md:16` — 现状描述

### C. 前端应用（locode-www/apps）

**apps/locode-shell**：

- `package.json:20` — 依赖 `@shenbi/editor-plugin-application-map`（src 中无任何 import，纯残留依赖）
- `src/locode/external-workspace-change.ts:16-17` — `'application-map-updated'` reason 类型 + `applicationMapRevision` 字段
- `src/locode/useLocodePreviewHost.tsx:245-272` — 该 reason 的转发分支
- `src/locode/synced-vfs.ts:803` — docType 单例列表中的 `'applicationMap'`
- 测试：`mcp-browser-context.test.js:25`、`useLocodePreviewHost.test.tsx`

**apps/preview**：

- `src/preview-plugin-registry.tsx:47,689-697` — 插件注册 `shenbi.plugin.application-map`
- `src/App.tsx:1444-1452` — externalWorkspaceChange → `application-map-updated` CustomEvent 转发
- `src/hooks/usePreviewPersistence.ts:50` — tab 恢复过滤 `application-map.workspace`
- `application-map-e2e.html` + `src/application-map-e2e.tsx` — 独立 e2e 宿主页（整个删除）
- `e2e/application-map.spec.ts`、`e2e/application-map.performance.spec.ts`、`scripts/run-application-map-performance.cjs`
- `playwright.config.ts:6,20` — `APPLICATION_MAP_PERF` 开关
- `package.json:15-16,32` — 2 个 e2e 脚本 + 依赖
- `src/issues-sidebar-e2e.tsx:11,31,138` — **借地图插件当测试基座**（issues 侧栏 e2e 宿主，需改造保留）
- 测试：`usePreviewPersistence.test.tsx`、`preview-plugin-registry.test.tsx`

### D. AI Agent 侧（locode-www/vendor/claude-lib，同仓代码、非子模块）

**packages/locode-mcp（MCP 服务器）**：

- `src/toolDefinitions.ts:13-25,89+` — **9 个工具**：`mcp__locode_application_map__get/validate/stage/commit` + `plan_begin/plan_get/plan_apply_patch/plan_control/plan_stage`，及全套 JSON schema 常量
- `src/toolHandlers.ts:408-551` — 对应 handler；`968-979` 4 处工具的技能前置检查；`1066-1070,1249-1253` artifact/operation 上 `applicationMapNodeId/ResourceId/MenuItemId` 字段透传
- `src/artifactService.ts`（7683 行）— 核心集成点：applicationMap 摘要（`context_get` 返回 `applicationMap` 字段）、plan 会话生命周期、stage 管理
- `src/types.ts` — `LocodeApplicationMap*` 全套类型
- `src/stageRepository.ts:7-8` — stage kind `'application-map' | 'application-map-plan'`
- `src/server.ts:67` — 服务器指令中的地图工作流描述
- `src/index.ts` — 导出
- `package.json:41` — `"@shenbi/application-map": "workspace:*"`（**与 packages/application-map 锁死**）
- 测试 5 个：`applicationMap.test.ts`、`artifactService.test.ts`、`server.test.ts`、`runtimeTools.test.ts`、`multiApplicationRuntime.test.ts`

**packages/locode-bridge（编辑器↔agent 桥）**：

- `src/applicationMapPlanBridge.ts` — 整文件（plan 会话控制/中断恢复/提交）
- `src/composeBridge.ts:4,7` — taskKind `'application-map-plan' | 'application-map-realize'` + `applicationMapRevision`
- `src/plugin.tsx:11-14,97-109,156-185` — 3 个命令（applicationMapPlan.control/prepareCommit/commit）
- `src/LocodeAgentPanel.tsx:149-154,256-261,533-559` — "网站地图规划任务/节点实现任务" UI、`preloadSkills: ['locode-application-map']`、applicationMapTools 提示
- `src/locodePageWriterAgent.ts:30` — 子代理提示词要求加载地图技能
- 测试 3 个：`applicationMapPlanBridge.test.ts`、`composeBridge.test.ts`、`plugin.test.ts`

**apps/web-api**：

- `src/mcpStatusHub.ts:102,149-156,568-584` — `McpApplicationMapWorkspaceChangeUpdate` 状态推送协议
- `test/mcp-status-hub.test.ts` — 对应测试

### E. AI 技能（locode-www/skills/）

- `skills/locode-application-map/` — 整目录（SKILL.md + agents/openai.yaml + references/progressive-node-planning.md）
- `skills/locode/SKILL.md:40-41,83-84,180` — 主技能中 `application_map_get` 工作流、`applicationMapNodeId` 传参指引

### F. 文档（document/ 与各 README）

- **需更新（描述现状）**：`document/mcp/Description/02-components.md`
- **历史记录（保留，不改写）**：`locode-www/CHANGELOG.md`、`packages/locode-skills/RELEASE_NOTES.md`（后续追加新条目）、`document/platform/process/workspace-organization/` 两份、`document/platform/process/reconstitution/application-document-refactor-plan.md`、`document/sop/README.md`、`document/sop/Description/04-AI智能体整合方案.md`、`document/sop/process/05-实施计划与工作量评估.md`
- `document/platform/sql/p9_create_f_application_document.sql` — 建表脚本，表仍被其他 docType 使用，保留

---

## 二、清除方案（3 个可独立编译的变更集）

> 关键约束：`packages/application-map` 被 vendor locode-mcp 以 `workspace:*` 依赖，**删包必须与 vendor 侧摘除同步**，否则 pnpm install 直接断裂。因此按"先摘 vendor 引用 → 再删前端包 → 后端独立"的顺序执行。

### 变更集 1：AI Agent 链路摘除（vendor + skills + 发行包）

1. `skills/locode-application-map/` 整目录删除；改写 `skills/locode/SKILL.md` 三处（生成工作流改为直接依据 modules/pages 上下文）
2. vendor locode-mcp：
   - 删 9 个工具定义/handler/schema 常量
   - artifactService 摘除 applicationMap 摘要与 plan 会话（`context_get` 返回结构变化——**对外契约破坏**，发行说明需记录）
   - 删 artifact/operation 的 `applicationMapNodeId/applicationMapResourceId/applicationMapMenuItemId` 字段（现实现为条件透传，存量数据删除后自然丢弃，安全）
   - stageRepository 两个 stage kind；server.ts 指令改写；types/index 同步
   - 5 个测试文件更新
3. vendor locode-bridge：删 `applicationMapPlanBridge.ts`；composeBridge/plugin/LocodeAgentPanel/locodePageWriterAgent 摘除对应分支与提示词（"地图规划→节点实现"整条 agent 工作流移除）；3 个测试更新
4. vendor web-api：mcpStatusHub 删 `McpApplicationMapWorkspaceChangeUpdate` 类型与校验分支 + 测试
5. `packages/locode-skills`：manifest 删技能与 routing、版本号升级、README 更新、RELEASE_NOTES 追加条目
6. `packages/locode-mcp` 发行包：更新 bundle-health/package 测试清单、VALIDATION.md

验证：vendor 各包 vitest + locode-www 根 `pnpm type-check`（此时 `@shenbi/application-map` 包仍存在但无引用，可编译）

### 变更集 2：前端 UI 整体移除（两个包 + 两个应用）

1. 删 `packages/application-map/` + `packages/editor-plugins/application-map/` 两目录
2. apps/preview：
   - 删 e2e 双 spec、`scripts/run-application-map-performance.cjs`、`application-map-e2e.html` + `src/application-map-e2e.tsx`
   - preview-plugin-registry 去掉注册与 import
   - App.tsx 删 `application-map-updated` 转发分支
   - usePreviewPersistence 删 tab 过滤
   - package.json 删依赖与 2 个 e2e 脚本；playwright.config.ts 删 `APPLICATION_MAP_PERF` 开关
   - **改造 `issues-sidebar-e2e.tsx`**（换用其他插件或最小 stub 作宿主基座；Issues 侧栏功能本身保留）
   - 更新 usePreviewPersistence / preview-plugin-registry 测试
3. apps/locode-shell：
   - package.json 删依赖
   - external-workspace-change.ts 删 reason 分支与字段；useLocodePreviewHost.tsx 删转发
   - synced-vfs.ts:803 单例列表去掉 `'applicationMap'`（配合变更集 3 的数据清理后无存量节点风险）
   - 更新 mcp-browser-context / useLocodePreviewHost 测试
4. `packages/editor-plugins/files/src/file-references.ts:76` 注释改为独立说明（不再引用已删除的 scanner）
5. `pnpm install` 更新 lockfile

验证：`pnpm install && pnpm -r build && pnpm type-check && pnpm lint` + apps/preview vitest + 非地图 e2e 冒烟

### 变更集 3：后端移除 + 数据清理

1. ModuleController 删 3 个端点 + `applicationMapManager` 字段/import + `checkApplicationReadPower`（已确认无其他调用方）
2. 删 `ApplicationMapManager.java` / `ApplicationMapManagerImpl.java` / `ApplicationMapManagerImplTest.java`
3. `ApplicationDocument.java`：删 `DOC_TYPE_APPLICATION_MAP` 常量、`isSingletonDocType` 分支（108-113 行），@Schema 描述改为 `plan/requirement/tableDesign/workspace/testStats/ontology`；`ApplicationDocumentManager` javadoc 同步
4. i18n `messages.properties` / `messages_en.properties` 各删 24 个 application_map 键
5. 新增迁移 SQL（命名参考 `document/platform/sql/` 现有惯例，如 `2026xxxx_remove_application_map_documents.sql`）：

   ```sql
   DELETE FROM F_APPLICATION_DOCUMENT WHERE DOC_TYPE = 'applicationMap';
   ```

验证：JDK17 下 `cd locode-platform-core && mvn test`（230+ 测试类回归）

---

## 三、执行顺序与整体验证

```
变更集 1（vendor/skills/发行包） → 变更集 2（前端包+应用） → 变更集 3（后端+SQL）
```

- 每个变更集独立可编译、独立验证、独立提交（项目未上线，直接提交 master）
- 全部完成后：全仓 `grep -ri "application-map\|applicationMap\|ApplicationMap"` 复查，预期仅剩 CHANGELOG / RELEASE_NOTES / 历史过程文档中的历史记录
- 提交前同步检查 `pnpm-lock.yaml` 已更新、Swagger 分组无残留描述

## 四、待确认决策点

1. **agent "地图规划→节点实现"工作流**：删除后 AI 生成页面/API 失去地图基线依据，`skills/locode` 工作流改写为"直接按 modules/需求上下文生成"——是否为预期方向？
2. **`issues-sidebar-e2e.tsx`**：确认改造保留（它测的是 Issues 侧栏，只是恰好借地图插件当宿主）？
3. **`@locode2/skills` 版本**：技能 11→10 是独立发行包的破坏性变化，升 `1.4.0` 还是 `2.0.0`？
4. **数据清理 SQL**：开发/生产库是否存在 `applicationMap` 文档存量？SQL 生成后由谁执行、是否需在测试库（192.168.137.63:30308）先行验证？
5. **过程文档**：workspace-organization / reconstitution / sop 等 6 个历史文档确认保留不动？
