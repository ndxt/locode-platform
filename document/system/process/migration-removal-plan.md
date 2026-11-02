# Migration 模块删除方案

日期：2026-11-02。状态：用户已确认，仓库删除及制品检查完成；扩大验证结果见末节。源码基线：`8537426d71673853c01d5b249d70998ca96563cc`。

删除范围是平台内置的租户基础数据迁移模块及其 DDE 组件，包括专用后端、前端契约、工作台源码、测试资产和说明文档。删除与 [System 组件增强与补充方案](system-component-enhancement-plan.md) 独立，增强功能不作为本次删除的前置条件。

用户已明确接受：已有应用接口继续引用该组件时，由 DDE 正常报“组件找不到”。本方案不提供兼容实现、空操作器、类型别名、接口改写或自动替换。

## 删除边界

本次已确认的实施范围是仓库代码和文档，不包含改写数据库中已保存的应用接口、页面、菜单、权限及工作区，也不清理已迁入的基础数据、旧来源库、任务历史或私有文件。现有接口的编辑、导出等操作也可能因未知组件或失效资源引用而失败，不为这些接口保留专门豁免。

需要覆盖的标识如下，不能只搜索 Java 包名：

| 标识 | 当前用途 |
| --- | --- |
| `net.locode.platform.migration` | Java 模块包 |
| `BasicDataMigrationOperation`、`basicDataMigrationOperation` | 实现类与 Spring Bean |
| `basicDataMigration` | 后端 DDE 注册类型及调用夹具名 |
| `basic-data-migration`、`Gateway.BasicDataMigration` | Gateway kind 与组件类型 |
| `/basic-data-migration/` | 专用工件中的接口路径 |
| `tenant-migration` | 专用任务执行器标记 |
| `locode.migration.archive-v1` | 旧版迁移状态归档开关 |
| `error.migration.*` | 本模块错误文案 |

`migration` 这个通用词不能作为批量删除条件。应用版本、项目配置交换、数据库结构升级、流程版本迁移和本体工作区调整等功能继续保留。

## 后端删除清单

以下路径均相对仓库根目录。文件数量只描述上述基线；实施前重新核对工作区和新增引用。

### 整体删除

| 路径 | 范围 |
| --- | --- |
| `locode-platform-core/src/main/java/net/locode/platform/migration/` | 24 个 Java 文件，包含读取、投影、匹配、比对、规则、执行、持久化、控制和旧状态归档；不另行搬走工具类继续保留 |
| `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/BasicDataMigrationOperation.java` | 完整删除组件实现 |
| `locode-platform-core/src/test/java/net/locode/platform/migration/` | 14 个测试类和 1 个测试存储辅助类 |
| `locode-platform-core/src/test/resources/migration/` | 53 个专用文件，包含 Gateway、Page、React 工作台和 Node 检查脚本 |
| `locode-platform-core/src/test/java/net/locode/platform/application/service/impl/MigrationResourceWriteGateH2Test.java` | 专测迁移适配器接入资源门禁 |
| `locode-timed-task-agent/src/test/java/net/locode/platform/agent/service/MigrationJobIsolationTest.java` | 专测普通代理排除迁移任务 |

这不是 Maven 子模块删除。当前没有基础数据迁移专用的 POM module、依赖项或 YAML 配置，不调整通用 Spring 包扫描。

### 局部清理

| 文件 | 删除内容及保留边界 |
| --- | --- |
| `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/ASystemOperationRegister.java` | 删除专用注入字段和 `basicDataMigration` 注册；保留其他 system 组件 |
| `locode-platform-core/src/main/java/net/locode/platform/system/service/impl/UserAuthManagerImpl.java` | 删除固定迁移应用、租户和菜单的过滤及管理员入口注入；保留正常角色授权、匿名权限和 `completeModuleTree` |
| `locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ProjectSnapshotReferences.java` | 删除对 `MigrationSqlRegistry` 的依赖和 `PLATFORM_TRANSACTION` 专用引用豁免，恢复 SQL 节点的普通服务引用提取 |
| `locode-platform-core/src/test/java/net/locode/platform/application/service/impl/ProjectSnapshotDynamicReferencesTest.java` | 仅删除迁移 import 和前两个迁移专测；保留后面的通用引用回归 |
| `locode-timed-task-agent/src/main/java/net/locode/platform/agent/service/JobRunPoller.java` | 删除 `tenant-migration` 专用跳过分支；保留普通 JobRun 轮询和抢占 |
| `locode-timed-task-agent/src/main/java/net/locode/platform/agent/service/JobExecutor.java` | 删除 stale 任务扫描中的同类跳过分支；保留普通回收和重试机制 |
| `locode-platform-core/src/main/resources/i18n/messages.properties` 及 `messages_en.properties` | 删除 Basic data migration 专用分组的 25 个错误键及分组注释 |
| `locode-platform-core/src/main/resources/i18n/migration_messages.properties` 及 `migration_messages_en.properties` | **仅删除** `error.migration.project_generation_required`，其余内容保留 |

`migration_messages` 两个资源文件主要承载应用配置、项目快照、导入恢复和 Git 同步文案，不能整文件删除。后台和定时代理的 `SystemBeanConfig` 消息源注册也保留。

通用 `ProjectWriteGateManager`、项目角色与资源配置门禁、`ApplicationResourcesManager`、FileStore、JobRun 服务及对应通用回归全部保留。

## 前端契约和生成资源清单

迁移工作台不是一个独立的 pnpm 应用。其 React 页面源码主要保存在专用测试资产和历史文档中，随对应目录删除，不删除 applications、preview 或编辑器宿主。

### 删除专用文件

| 路径 | 处理 |
| --- | --- |
| `locode-www/packages/schema/contracts/gateway/nodes/basic-data-migration.ts` | 删除契约和 focused props 定义 |
| `locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams/basicDataMigration.json` | 删除调用夹具 |
| `locode-www/skills/locode-api/references/nodes/gateway-system/basic-data-migration.md` | 从合同生成链移除，不维护手写替代说明 |

### 编辑共享文件和重建派生物

| 路径 | 处理 |
| --- | --- |
| `locode-www/packages/schema/contracts/gateway/shared.ts` | 移除 `Gateway.BasicDataMigration` 类型成员 |
| `locode-www/packages/schema/contracts/gateway/nodes/index.ts` | 移除 import、契约数组成员、focused props 映射及 export |
| `locode-www/packages/schema/contracts/gateway/operator-manifest.json` | 按实际后端注册和合同重生成，移除该条目 |
| `locode-www/packages/schema/contracts/gateway/manifest-alignment.test.ts` | 更新迁移相关注释和固定计数断言，以实际生成清单为准 |
| `locode-www/packages/schema/contracts/display/locales/zh-CN/gateway.json`、`en-US/gateway.json` | 移除该组件展示文案对象 |
| `locode-www/packages/schema/contracts/display/inventory-gateway.json`、`inventory-gateway-names.json` | 精确移除该组件名称和字段引用；共享条目保留其他组件的引用 |
| `locode-www/skills/locode-api/references/nodes/index.md` | 通过生成链更新节点索引和计数 |
| `locode-www/skills/locode/scripts/document-validation.mjs` | 根据合同重建压缩校验器，不直接编辑压缩文本 |
| `locode-platform-core/src/main/resources/workspace/gateway-codec-contracts.json` | 通过现有生成器移除 kind 到 backendType 的映射 |
| `locode-www/vendor/claude-lib/apps/web-api/test/web-skill-registry.test.ts` | 移除已删除节点参考文件的样例列表项；保留通用测试 |
| `locode-www/apps/applications/src/App.test.tsx` | 把通用权限回归中的页面样例名改为中性名称；保留回归场景 |

当前 `gateway-palette-assets.ts` 没有该节点的手工条目，无需为此修改。检查合同驱动的面板、快速插入和节点配置入口均不再暴露该组件即可。

生成资源必须遵循后端注册、Gateway 合同、执行夹具三源对齐，AI 参考从合同生成。`document/dde/Description/development.md` 中关于旧 `optNodeList.json`、`document/help-doc/`、手写 AI 节点库存及引用生成器先删整目录的过期说明，同批修正为当前生成链。

## 文档删除和引用清理

整体删除 `document/system/process/migration/` 的 56 个历史文件，以及 `document/system/Description/basic-data-migration.md`。旧 `document/migration/` 当前已经不存在，不重新创建归档副本。与代码中的 53 个专用测试资产合计，本次涉及 109 个历史或测试工件。

以下共享文档只移除本模块的内容，保留其他领域说明：

| 路径 | 内容 |
| --- | --- |
| `document/README.md` | system 范围中的基础数据迁移 |
| `document/system/README.md` | 范围说明和迁移说明导航 |
| `document/system/Description/architecture.md` | 基础数据迁移小节 |
| `document/system/Description/development.md`、`testing.md` | 迁移资产归属、专用测试和工作台检查段落 |
| `document/system/backlog.md` | SYS-06、专用来源和恢复迁移工作的说明 |
| `document/platform/Description/architecture.md` | 迁移具有独立任务控制的说明；保留普通 JobRun 能力说明 |
| `document/platform/Description/documentation-structure.md` | system 范围和旧迁移目录的专用处置说明 |
| `document/platform/Description/testing.md` | 迁移工作台专属验收描述，混合条目中的其他验证证据保留 |
| `document/application/Description/archive-format.md`、`testing.md` | 移除平台事务标记的受限迁移引用豁免及专测说明，保留普通资源引用校验 |
| `document/application/process/import-reference-resolution-2026-10-30.md` | 仅清理同一迁移豁免的混合历史说明，保留角色和字典等其他引用证据 |
| `locode-www/CHANGELOG.md` | 本模块专属历史条目；保留无关的配置、工作区等迁移记录 |

这两份待确认方案保留在 `document/system/process/`，作为本次删除决策与后续增强的依据。其余旧迁移材料由 Git 历史追溯，不为历史兼容继续保留运行说明或机器资产。

## 不删除的同名功能

按职责核对，以下内容不属于本次模块：

- `FlowVersionMigrationService` 及实现在办流程版本迁移。
- `ApplicationConfigurationMigration`、项目身份、应用版本、配置导入导出、快照、恢复与 Git 同步。
- `Stage1JobRunMigrationIntegrationTest` 验证的普通 JobRun 表结构升级。
- `locode-background-apis/scripts/db/` 中通用模块、菜单权限、本体工作区、工作区文档类型等结构调整脚本。
- `locode-background-apis/deploy/sql/` 中其他功能的数据库结构脚本。
- 因复用应用、租户、资源 ID 而命中的本体等领域测试；相同 ID 不能单独证明归属。

不删除 `F_DATA_CATALOG`、`F_DATA_DICTIONARY`、`F_UNIT_INFO`、`F_USER_INFO`、`F_ROLE_INFO`、`F_USER_UNIT`、`F_USER_ROLE` 等平台基础表，也不删除共享任务表、文件表及应用资源表。

## 实施顺序

1. 用户确认本方案后，重新检查工作区，记录本次实际文件清单；保留用户和其他任务的无关修改。
2. 同批移除后端包、组件注册和专用测试，再清理菜单特例、项目快照豁免、代理跳过分支及专用文案。
3. 移除前端合同、夹具、展示资源和历史工作台资产；重建清单、codec、AI 参考和校验器。
4. 清理旧文档及反向链接。新增组件方案保持候选状态，本轮不顺带实施。
5. 执行下述验证；修复悬空 import、类型成员、生成清单、测试断言和文档链接。
6. 如需部署，再执行服务切换检查；代码删除不自动授权部署或历史数据清理。

### 服务切换检查

切换前确认没有仍活动的专用迁移任务，包括待执行、运行、暂停及控制记录。若存在，通过现有正常停止流程结束并确认终态后再切换，不以暂停代替结束。

这是因为移除代理排除分支后，遗留待执行任务可能被普通代理领取，遗留运行记录可能被 stale 回收并重试。若历史状态无法通过现有流程正常结束，单独报告具体记录和处置需求，不在删除提交中添加清库脚本或新的兼容分支。

删除菜单特例后，已保存迁移菜单回到普通授权逻辑，可能仍显示并调用失效接口；按用户明确边界，本轮不操作这些应用数据。

如果服务重启涉及拉取、同步或切换代码，按根 AGENTS 执行停止后台、core install、后台 package、前端 `pnpm install --frozen-lockfile` 和接口验收。前端落到登录页时先刷新以恢复保存的 token，再检查登录态和应用请求。

## 验证和验收

以下为已确认的实施与验收要求，实际执行结果见末节。

### 生成与前端验证

在 `locode-www/` 执行：

```powershell
pnpm dde:operators:manifest
node skills/locode-api/scripts/generate-api-node-refs.mjs
pnpm --filter @locode2/skills validation:generate
pnpm --dir packages/locode-mcp exec node --import tsx ../../scripts/generate-workspace-gateway-contracts.ts
pnpm dde:operators:check
pnpm skills:check-contracts
pnpm skills:check
pnpm --filter @shenbi/schema type-check
pnpm --filter @shenbi/schema test
pnpm --filter @shenbi/editor-plugin-gateway type-check
pnpm --filter @shenbi/editor-plugin-gateway test
pnpm --dir vendor/claude-lib/apps/web-api exec node --import tsx --test test/web-skill-registry.test.ts
```

检查生成 diff，只纳入本组件删除及必要的生成链一致性变化。applications 的通用权限回归也应按该包现有测试入口验证；被删除的迁移专测不计入通过数。

### 后端验证

从干净编译产物开始验证。根 reactor 只包含 adaptor 和 core，API 与 agent 使用独立 POM，不能用根工程的 `-pl` 一次选中这两个应用。先安装本次 core，再分别验证：

```powershell
mvn -pl locode-platform-core -am clean install '-DskipTests' '-Dmaven.jar.forceCreation=true' -B
mvn -pl locode-platform-core -am test '-DskipTests=false' '-Dtest=OperationRegistrationTest,ProjectSnapshotDynamicReferencesTest,ApplicationResourcesWriteGateH2Test,DictionaryControllerTest,JobRun*OperationContractTest' '-Dsurefire.failIfNoSpecifiedTests=false' -B
mvn -f locode-background-apis/pom.xml clean test '-DskipTests=false' -B
mvn -f locode-timed-task-agent/pom.xml clean test '-DskipTests=false' -B
```

测试必须显式设置 `-DskipTests=false`，因为根 POM 默认跳过执行。上述 core 定向命令是起点，至少还须覆盖保留的菜单授权、普通 JobRun 依赖及代理回收重试。使用实施时仍存在的实际测试类，记录执行、失败和跳过数量；首条跳过测试的 install 不属于测试通过证据。

删除 Java 源文件后，单纯增量 compile 或强制重打 JAR 不能证明旧 `.class` 已消失。core、API 和 agent 均须 clean 后构建；对最终 JAR 检查没有迁移包或 `BasicDataMigrationOperation`，core 的 `target/test-classes` 也不应残留被删除测试。部署打包按根 AGENTS 在成功测试后执行。

增加或调整一个聚焦回归，证明 `basicDataMigration` 未注册，执行到该类型时沿用 `BizOptFlowImpl` 的 `dde.613.component_not_found` 分支。不要建立真实应用接口或用新的占位组件做兼容。

### 完成条件

- 生产包中没有迁移模块、专用 Bean 或注册类型；其他 system 节点正常注册。
- 编辑器、codec、AI 参考和生成校验器均不再把该节点声明为可用组件。
- 两套专用工作台资产、专用测试、旧说明及反向引用已清理，共享功能未被误删。
- 定向搜索上述标识无活动实现残留；仅本次决策文档等明确说明性命中可以保留。无关的 migration 同名功能按职责列明。
- 通用菜单树、应用配置交换、项目快照、资源门禁和普通 JobRun 回归通过。
- `git diff --check` 通过；没有数据库、已存应用工件或历史私有文件的删除操作。

本次确认仅授权上述删除范围。System 新增或增强组件需要另行确认其范围和合同。

## 实施结果

2026-11-02 已删除 155 个专用文件，清理 37 个共享文件中的专用注册、契约、展示、豁免、文案和说明，新增 `SystemOperationRegistrationTest` 两项回归。未改写已保存应用接口、页面、菜单和权限，未操作来源库、平台业务数据或私有迁移记录，也未部署或重启服务。

`system-component-enhancement-plan.md` 原样保留，SHA256 为 `5572a96f0fa50f9dd27b3c34321a19c63ed1b107c13ed0a03fb360ce74d91d71`。增强功能没有实施。

### 通过的检查

| 范围 | 实际结果 |
| --- | --- |
| 删除与残留 | 专用代码、两套资产、旧说明和空目录均已清理；生产源码、契约及生成物无专用标识残留，仅决策文档和负向回归保留必要引用 |
| 组件执行 | 新增回归 2 项通过：保留 15 个 system 节点，未注册迁移节点；真实引擎对旧节点返回中英文“组件找不到”错误。这 2 项已包含在下述 core 的 100 项中 |
| 干净构建 | core 与 reactor 依赖 clean install 成功；API、agent 均从 clean 后的输出完成打包。core install 和 API 最终打包跳过测试，单独列为构建证据 |
| JAR 与 class | core JAR 无迁移实现；API、agent 内嵌 core 的哈希与本次构建一致；主类和测试输出无已删除迁移类残留 |
| 前端类型 | schema 与 Gateway typecheck 通过 |
| 前端定向测试 | schema 61 项、applications App 76 项、Web Skill registry 10 项全部通过 |
| 合同与生成 | operators check、skills check-contracts、API references 和 portable validation 独立检查通过；codec 的语义变化仅为移除该组件 |
| 文档与格式 | 15 份修改或新增文档中的 97 个本地链接有效；JSON 解析、未跟踪新文件的空白检查和 `git diff --check` 通过 |
| 普通 agent | 排除需要专用 MySQL 的跨进程测试后，5 个普通测试类共 8 项通过，打包成功 |

### 扩大验证中的既有失败与环境限制

| 检查 | 当前结果与基线核验 |
| --- | --- |
| core 定向回归 | 共 100 项，98 通过、1 失败、1 错误。两项问题均在未修改的 `ApplicationResourcesWriteGateH2Test`：测试夹具 `DOC_CONTENT varchar(2000)` 无法保存 2002 字符的工作区。隔离导出原 HEAD 后，同一测试 3 项中复现同样的 1 失败、1 错误 |
| API 全套 | 共 95 项，67 通过、28 错误，涉及工作流阶段夹具和用户机构缓存准备。隔离导出原 HEAD 的 API 源码并使用原 HEAD core 类运行，全套同为 95 项、28 错误；部分缓存问题仅在整套顺序下出现 |
| Gateway 全套 | 233 通过、4 失败。原 HEAD 合同、类型、校验和 codec 输入在相同依赖下复现同样 4 项：两处 Windows URL 问题、既有端口漂移和 SQL 描述旧断言。未修改无关节点端口或断言以掩盖失败 |
| Skills 总检查 | `skills:check` 遇到既有 ontology runtime drift。原 HEAD 的 helper、输入与生成物独立复现，HEAD 和当前编译输出相同；未重生成无关 ontology 资产 |
| agent MySQL 跨进程 | 初次全套 14 项中 8 通过、6 错误，6 项均因缺少专用 `DDE_TEST_MYSQL_URL` 等配置而不能初始化；后续仅运行上述 8 项普通测试，不将其视为真实 MySQL 验收 |

删除前 HEAD 对照在临时隔离目录运行，没有切换主工作区、覆盖本地已安装 core 或改动无关测试。保留的失败和环境限制不代表全量检查通过；本次不顺带修复这些问题，也不以跳过测试的打包替代测试结果。
