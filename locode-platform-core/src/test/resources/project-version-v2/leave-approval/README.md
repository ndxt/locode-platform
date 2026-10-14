# T01 请假审批样例的离线准备

本目录是可执行的准备检查和只读盘点入口。`fixture-plan.json` 是待生成的业务意图清单，**不是已保存、已发布或可运行的 OA 工件**。其中没有可直接导入的页面、Gateway 或工作流正文。当前未创建 TestDB 内容，未写数据库，未执行发布或业务请求。

```powershell
node locode-platform-core/src/test/resources/project-version-v2/leave-approval/prepare.mjs
node --test locode-platform-core/src/test/resources/project-version-v2/leave-approval/prepare.test.mjs
```

这两个命令不访问网络。清单固定三个页面、六组接口、两张表和一个人工审批节点；测试检查类别目录的向前依赖闭包、目录外公共类别查询、B0 正式发布与 D1 草稿差异、运行数据排除、同包分别导入 B/C 的约束，以及盘点请求禁止写入。离线检查通过只证明准备约束自洽。

## 运行前置条件

1. 用户确认现有 TestDB 的来源、真实 applicationId 和 topUnit。不得将另一个现有项目改名为 TestDB，也不创建同名项目。
2. 该项目已绑定可用业务数据库资源，两个测试表名没有未经确认的碰撞；准备两个不同的现有测试账号，并确认设计、发布、角色维护和正常业务操作权限。
3. 在 `locode-www` 根目录执行 `pnpm install --frozen-lockfile`，恢复根 workspace 依赖。不要在 vendor 子 workspace 安装或执行 pnpm。
4. 将 `environment.example.json` 复制到本地非秘密配置，填入已确认的原生 ID，并设 `sourceConfirmed=true`。配置禁止含 Token、密码或会话值。会话或 Bearer 凭据只通过 SecureString 提示输入后经 stdin 传给子进程；不从受阻浏览器 URL 提取会话。

```powershell
pwsh -File locode-platform-core/src/test/resources/project-version-v2/leave-approval/inspect-live.ps1 -EnvironmentFile <本地非秘密配置文件>
```

此入口调用根安装的 tsx，通过现有 LocodeBackendClient 和 LocodeArtifactService 完成项目、带 revision 的完整 workspace 分页、绑定资源、设计表与物理表目录、角色和 scope 的只读盘点。请求仅允许同源 GET，禁止 body 和重定向。盘点输出经过字段裁剪；不读取业务行、文件正文或实例数据。它不创建模块、表、角色或工件，也不据此声明两个账号或业务结果已经验证。

`prepare.mjs --environment <文件>` 可生成模块/表等现有领域入口的 payload 预览；`--out <新文件>` 只写尚不存在的文件。预览仍为 `confirmWrite=false`，角色/权限关联等待真实生成的 ID，不生成假的可运行工件。

## 最小真实创建路径与仍需核验的合同

| 内容                        | 已核对的正常入口                                                                                          | 创建前的约束                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 模块                        | MCP `createBusinessModule` → `POST /app/module`                                                           | 普通模块 O；公共模块 C 绑定现有原生 ID；稳定 UUID22；先预览，再确认写入                          |
| 两张设计表                  | MCP `createDatabaseDraftTable` → `POST /res/table`                                                        | 原生列类型、属性名、主键生成方式和实际资源能力待盘点确认；不把草稿表 ID 用作运行表 ID            |
| 表的正常发布                | MCP `publishDatabaseTable` → `/res/table/publish/sql/{id}` 和 `/res/table/publish/{id}`                   | 先 SQL/fingerprint 预览，再明确正常发布并独立读取 metadata；只在 B0 建样例执行，导入不能执行 DDL |
| 页面、API、流程、目录、文档 | MCP `validateArtifacts` / `stageArtifacts` / `commitStage` → `POST /app/workspace/{applicationId}/commit` | 必须先生成并审阅真实正文、原生引用和模块上下文；采用现有正常 workspace/领域事务                  |
| 角色定义                    | `POST /sys/power/role`                                                                                    | 真实项目/租户；生成原生 roleCode；用户角色配置是运行数据，不进入版本包                           |
| 数据 scope                  | `POST /dde/optScope`                                                                                      | filterCondition 使用已核对的表字段与 `{currentUser.userCode}` DSL；禁止用 Gateway 会话表达式替代 |
| A/M 授权                    | `/sys/power/rolePower` 和现有应用范围权限事务入口                                                         | A 使用真实 API ID，M 使用真实 moduleId；M 不带数据 scope；保留未管理权限                         |
| 工件正常发布                | MCP `publishArtifact` → `/page/info/publish/{id}`、`/dde/info/publish/{id}`、`/flow/define/publish/{id}`  | 读取已保存草稿 digest、确认正常发布并独立读 publication-status；结构校验不证明运行成功           |

真实生成前还须核验页面表单与列表绑定、Gateway 请求/响应字段、metadata 表 ID、CreateFlow/TaskList/SubmitFlow 与业务行的原生关联，以及同一申请重复审批必须拒绝的事务约束。现有 ontology 审批生成器的重复完成恢复行为不能盲目套入本样例。流程使用正常执行服务，起止节点之外仅一个人工审批步骤；通过/驳回均到结束。

B0 完成所有正常发布后，需分别实际执行通过、驳回和保留待审批三例，独立读取业务行和流程状态作为运行证据。D1 仅修改四处草稿，不再次发布或执行 DDL。随后用完整版本包分别追加到已有 B/C，校验新键独立、既有页面及配置哨兵保留；类别目录部分交换必须带目录外公共查询和必需模块/配置，不能反向包含申请、审批与另一张表。此处的执行要求尚未完成。

## 本轮验证状态

- `prepare.test.mjs`：8 项离线测试通过。
- `prepare.mjs`：离线预览可执行，`executed=false`。
- 真实盘点、TestDB 创建、B0/D1 发布与业务验收：未执行，来源仍待确认。
- 根依赖已由主会话正规 installer 恢复；根安装 tsx 的 `inspect-live.ts --help` 启动通过。`--help` 不加载 MCP 客户端，不替代真实盘点和业务验收。

合同证据来自现有 `locode-mcp/src/artifactService.ts`、`databaseService.ts`、`moduleService.ts`、`artifactPublication.ts`，以及 PageController、OptApiInfoController、FlowDefineController、WorkspaceSyncController、ModuleController、RolePowerController、ScopeController 和 Gateway 工作流操作实现。辅助脚本只复用这些入口，不另造前端 OA 产品或导入中心。
