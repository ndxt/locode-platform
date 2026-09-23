# 项目记忆 - 乐扣(LoCode)低代码平台

## 项目概要

**项目名称**: 乐扣(LoCode)智能研发平台
**开发公司**: 南大先腾 (Centit)
**项目定位**: 企业级全流程可视化低代码平台，用 AI 重构业务研发流程
**项目目标**: 简化现有设计，深入整合 AI 能力，所有操作接口化并作为 Agent 工具提供

## 技术栈

### 后端
- Java 17 + Spring Boot 3.5.15
- MySQL 8.0.33 + Druid 连接池
- Redis (Session 存储和缓存)
- Maven 多模块项目
- Fastjson2 (非 Jackson)
- SpringDoc OpenAPI (Swagger)
- Centit 自研框架 (BaseDaoImpl, ObjectException, @WrapUpResponseBody)

### 前端
- pnpm 11 workspace monorepo
- React 19 + TypeScript (主要)
- Vite 6 构建
- ESLint 10 + Prettier
- Monaco Editor (代码编辑器)
- Vitest + Playwright (测试)

## 项目结构

```
locode-platform/
├── locode-background-apis/     # 主 Spring Boot REST API 服务 (端口 8080, context /apis)
├── locode-platform-core/       # 核心业务逻辑库
├── locode-platform-adaptor/    # 底层适配器 (DB, Redis 等)
├── locode-timed-task-agent/    # 定时任务独立 Spring Boot 应用
├── locode-file-backup/         # 文件备份模块
├── locode-www/                 # 前端 pnpm monorepo
│   ├── apps/                   # applications, documents, im, locode-shell, mobile-agent, preview
│   └── packages/               # schema, engine, editor-core, editor-ui, editor-plugins, i18n, locode-mcp 等
└── document/                   # 文档（按领域分目录，每目录 Description/ + process/）
```

## 模块依赖关系

```
locode-background-apis → locode-platform-core → locode-platform-adaptor
locode-timed-task-agent → locode-platform-core → locode-platform-adaptor
```

## 后端业务模块

| 模块 | 包路径 | 职责 |
|------|--------|------|
| 系统管理 | net.locode.platform.system | 用户、租户、组织、角色、权限、工作组 |
| 应用管理 | net.locode.platform.application | 应用生命周期、版本管理、模块管理 |
| 资源管理 | net.locode.platform.resource | 元数据、数据字典、数据校验、国际化、角色公式 |
| 文件服务 | net.locode.platform.file | 文件上传下载、文件库、存储策略 |
| 工作流 | net.locode.platform.workflow | 流程定义、流程实例、任务管理、流程变量 |
| DDE 引擎 | net.locode.platform.dde | 动态 API、业务逻辑编排、数据操作、权限范围 |
| 基础服务 | net.locode.platform.foundation | 操作日志、系统通知、工作日历 |
| 页面管理 | net.locode.platform.page | 页面定义、页面草稿 |
| 项目管理 | net.locode.platform.pm | 开发任务、帮助文档 |

## 后端代码规范

### 分层架构

调用链单向：**Controller → Manager(接口) → ManagerImpl → DAO → PO/数据库**。
Controller 不允许直接调用 DAO；跨模块调用走对方的 Manager 接口，不依赖其 Impl。

每个业务模块（根包 `net.locode.platform.{module}`）按职责分包：

```
net.locode.platform.{module}/
├── po/            # JPA 实体（Persistent Object）
├── dao/           # 数据访问对象，继承 Centit BaseDaoImpl
├── service/       # 服务接口，命名 *Manager（不是 *Service）
├── service/impl/  # 服务实现，命名 *ManagerImpl
├── controller/    # REST 控制器
├── dto/           # 传输对象（按需）
└── utils/         # 模块内工具类（按需）
```

横切能力放在 `net.locode.platform.framework.*`（BaseController、认证、I18nSupport、
PageQueryResult、操作日志等）和 `net.locode.platform.config.*`（Spring 配置）。

### 各层职责与规范

- **PO**: `@Data` + `implements Serializable`（`serialVersionUID = 1L`）+ JPA 注解；
  主键用 `@ValueGenerator(strategy = GeneratorType.UUID22)`。
- **DAO**: `class UserInfoDao extends BaseDaoImpl<UserInfo, String>`，注解
  `@Repository("userInfoDao")` 显式指定 bean 名；自定义过滤条件通过重写 `getFilterField()`
  返回 SQL 片段；写操作方法上加 `@Transactional`。
- **Manager 接口**: 只定义方法签名，不加 Spring 注解。
- **ManagerImpl**: `@Service` + 类级 `@Transactional`；业务校验用手动 `if` 检查，
  失败抛 `ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.xxx.yyy"))`
  （见下文国际化规范，不再硬编码中文消息）。
- **Controller**: `extends BaseController`，类上用 `@Controller` + `@RequestMapping("/模块/资源")`
  （不是 `@RestController`），方法上加 `@WrapUpResponseBody` 自动包装为 `{code, message, data}`；
  权限用 `@CertificateFilter(topUnit=..., groupRole=...)`；写操作配 `@RecordOperationLog`；
  分页返回 `PageQueryResult` + `PageDesc`；OpenAPI 注解 `@Tag`/`@Operation`/`@Parameter`/`@Schema`
  的 description 用中文。
- **DTO**: `@Data`；继承基类时加 `@EqualsAndHashCode(callSuper = true)`。

### 通用约定

- **命名**: PO=`UserInfo`, DAO=`UserInfoDao`, Service=`UserInfoManager`/`UserInfoManagerImpl`,
  Controller=`UserManagerController`, DTO=`LoginDto`
- **CRUD 方法**: `create{Entity}`, `update{Entity}`, `delete{Entity}`, `get{Entity}ById`,
  `list{Entities}ByProperties`；布尔判断 `isExists{Field}`
- **注入**: `@Autowired` 字段注入（继承的用 `protected`，本类私有依赖用 `private`）
- **异常**: 统一 `ObjectException`，错误码用 `ObjectException.DATA_VALIDATE_ERROR` 或
  `ResponseData.ERROR_*`（700 系列）；不新建自定义业务异常类（DDE/Workflow 两个引擎内部除外）；
  集中处理在 `BaseController.exceptionHandler()`
- **日志**: `private static final Logger logger = LoggerFactory.getLogger(X.class)`，
  参数化 `{}` 占位符；不使用 `@Slf4j`
- **日期**: `java.util.Date` + `DatetimeOpt`（不用 `java.time`）
- **JSON**: Fastjson2（不用 Jackson）；**字符串**: `org.apache.commons.lang3.StringUtils`；
  不用 `Optional`，手动 null 检查
- **测试**: JUnit 5 + Mockito（`spring-boot-starter-test` 已配置）。当前 core 有 230+ 测试类、
  background-apis 与 timed-task-agent 各有少量测试。编译/测试一律用标准 JDK17。
  数据中台 `Stage*` 集成测试打 `@Tag("middle-platform")` 默认排除（单类最长近 30 分钟），
  日常回归不跑；改动作业编排相关算子后需带 `-Pmiddle-platform-tests` 执行。

## 前端代码规范

### 工作区结构

- pnpm 11 workspace monorepo，活跃代码在 `apps/*`、`packages/*`、`packages/editor-plugins/*`
- 核心包职责：`packages/schema`（PageSchema/组件契约源头）、`packages/engine`（schema 渲染运行时）、
  `packages/editor-core`（编辑器领域逻辑/历史/命令总线）、`packages/editor-ui`（编辑器宿主外壳）、
  `packages/editor-plugins/api`（插件协议唯一来源）、`packages/i18n`（共享语言资源）
- 技术栈：Vite 6 + React 19 + TypeScript（strict, isolatedModules, moduleResolution: Bundler）

### 命名与格式

- **目录**: `snake_case`（`logic_flow/`, `send_verify/`）
- **React 组件**: `snake_case` 目录 + `index.jsx`/`index.tsx` 入口
- **包名**: `@locode/<name>` 或 `@shenbi/<name>` scope，小写
- **导入顺序**: 外部库 → `@/` 别名 → 相对路径；命名导入优先
- **路径别名**: `@` → `src/`
- **格式化**: Prettier（分号、单引号、尾逗号、100 字符宽、2 空格缩进）+ ESLint 10
- **Pre-commit**: Husky + lint-staged（`eslint --fix` + `prettier --write`）
- **测试**: Vitest（各包单测）+ Playwright（`apps/preview` E2E）；改架构敏感代码前先读对应包的 README

## 国际化（i18n）规范

后端消息国际化的全量改造已于 2026-09-04 完成（260 处 / 205 key，zh_CN 与 en 齐备）；
历史任务记录见 `document/platform/process/i18n/i18nTask.md`，现行规范以本节为准。

### 后端国际化

- **机制**: Spring `MessageSource`（`ReloadableResourceBundleMessageSource`），
  basenames 为 `classpath:i18n/messages`，编码 UTF-8，`useCodeAsDefaultMessage=true`
- **资源文件**: 放在 `locode-platform-core/src/main/resources/i18n/`，默认语言 zh_CN，
  目前支持 zh_CN 和 en；按模块分文件：
  `messages.properties`（其他所有模块）/ `dde.properties` / `workflow.properties`，
  英文对应 `*_en.properties`
- **消息码命名**: `{模块前缀}.{错误码}.{snake_case 名称}`，例如
  `error.611.loginname_already_exists`、`dde.604.api_not_found`、`workflow.650.node_user_not_found`；
  提示类用 `info.200.xxx`；错误码沿用 Centit 700 系列及 `ObjectException`/`ResponseData` 常量
- **配套错误码定义位置**:
  - DDE: `locode-platform-core/.../dde/utils/DdeRuntimeException.java`
  - Workflow: `locode-platform-core/.../workflow/commons/WorkflowException.java`
  - 其他: `locode-platform-adaptor/.../framework/common/ResponseData.java`
- **代码中使用**:
  - Controller（继承 `BaseController`）: `getI18nMessage(code, request, args...)`
  - Service/其他类: 静态方法 `I18nSupport.getMessage(code, args...)`
    （`net.locode.platform.framework.common.I18nSupport`），或注入 `MessageSource`
  - 抛出异常: `throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.xxx.yyy", arg))`
- **强制要求**: 所有返回前端的提示信息一律走国际化资源，不得硬编码中文串；
  新增消息码必须同时补 zh_CN（默认）和 en 两个语言的文本

### 前端国际化

- **机制**: 共享包 `packages/i18n`（`@shenbi/i18n`），基于 i18next + react-i18next；
  支持语言 `zh-CN`（默认且为 fallback）和 `en-US`
- **核心资源**: `packages/i18n/locales/{zh-CN,en-US}/*.json`，按命名空间分文件
  （`common`、`agentChat`、`editorUi`、`preview`），在 `src/instance.ts` 中统一注册
- **插件包自带资源**: 每个插件包在 `src/i18n.ts` 中准备 `locales/zh-CN.json` +
  `locales/en-US.json`，调用 `registerTranslationNamespace('pluginXxx', resources)` 注册
  独立命名空间（参考 `packages/editor-plugins/setter`、`files`）
- **使用方式**:
  - 组件内: `useTranslation()` 的 `t('pluginSetter:errors.mustBeArrayJson')`，
    带命名空间前缀；key 用 camelCase 层级（如 `errors.mustBeArrayJson`）
  - 复杂文本用 `Trans` 组件；二者均从 `@shenbi/i18n` re-export
  - 当前语言: `useCurrentLocale()`；Antd 组件库语言包用 `useAntdLocale()` 异步加载
  - 切换语言: `changeLanguage(locale)`；启动时由 workspace 偏好恢复
    （参考 `apps/preview/src/bootstrap-locale.ts`），无法确定时用 `detectBrowserLocale()`
- **强制要求**: 新增界面文案必须进对应命名空间的 zh-CN / en-US 两个语言文件，
  不得硬编码中文文案；新增命名空间要同时维护 `packages/i18n/src/instance.ts` 的
  `resources` 映射（插件命名空间除外，由插件自注册）

## 构建命令

### 后端
```bash
# 全量构建
mvn clean compile
# 单模块构建
mvn clean compile -pl locode-background-apis -am
# 打包 (跳过测试)
mvn clean package -DskipTests
# 运行主 API 服务
cd locode-background-apis && mvn spring-boot:run
# 运行定时任务
cd locode-timed-task-agent && mvn spring-boot:run
```

### 前端
```bash
cd locode-www
pnpm install          # 安装依赖
pnpm build            # 构建所有包
pnpm lint             # eslint
pnpm lint:fix         # eslint --fix
pnpm format           # prettier --write
pnpm type-check       # 类型检查
pnpm test             # 运行测试
```

## API 文档

- Swagger UI: `http://localhost:8080/apis/swagger-ui.html`
- API 分组: 系统服务、平台与应用、基础服务、文件服务、资源与元数据、页面管理、数据处理引擎DDE、工作流引擎、项目管理、IM即时通讯
- 响应格式: `@WrapUpResponseBody` 自动包装为 `{code, message, data}`

## AI 能力架构

AI 能力分三条线（详见 [architecture.md](./architecture.md) §7 与 [05-Agent工具治理统一方案](./05-Agent工具治理统一方案.md)）:
1. **独立 MCP Server (locode-mcp)**: 外部 CLI (Codex/Claude Code/OpenCode) 通过 stdio 连接，
   61 个平台工具（2026-09-22 清点，含工件暂存提交、库表、本体、测试、字典等；原 application-map 9 工具已随功能移除，清单见 [02-components.md](../../mcp/Description/02-components.md)）
2. **应用内 Agent Runtime (locode-bridge + core)**: 浏览器内 LLM，本地 RuntimeTool
3. **DDE 工具描述** (`/dde/meta/mcp-tools`): 把已发布 DDE API 动态生成为业务工具描述

## 关键文档位置

- `document/propaganda/乐扣平台介绍.md` - 平台总体介绍
- `document/platform/Description/architecture.md` - 平台总体架构（权威基线）
- `document/shenbi/Description/` - AI 提示词、模板与工件样例（templates/、prompt/）
- `document/mcp/Description/` - MCP/Agent 子系统专题分析
- `document/platform/sql/` - 平台数据库结构变更记录
- `document/dde/Description/组件开发规范.md` - DDE 组件开发规范
- `AGENTS.md` - AI 编码代理指南
- `CLAUDE.md` - Claude Code 指南

> 文档目录组织约定：每个领域目录（platform、dde、workflow、system、frontpage、shenbi、
> model-design、sop、mcp、im、metadata、propaganda、help-doc 等）分为 `Description/`
> （描述性文档）与 `process/`（开发过程记录）；platform 另有 `sql/`。新文档按此归类。

## 注意事项

- **无 Bean Validation**: 校验用手动 `if` 检查，非注解
- **不用 Optional**: 手动 null 检查
- **测试环境**: 通用测试环境（登录账号、开发库、服务启停）见
  [测试环境信息.md](./测试环境信息.md)；连库集成测试的数据库前置条件以对应专项文档为准
