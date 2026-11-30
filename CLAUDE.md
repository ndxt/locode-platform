# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a low-code platform (LoCode) under development by Centit, designed for business application development. The project aims to refactor existing low-code platform architecture with modern technologies.

The project consists of:
- **Backend (Java)**: Multi-module Maven project with Spring Boot applications
- **Frontend (TypeScript)**: pnpm workspace monorepo in `locode-www/`

## Technology Stack

### Backend
- **Java 17** - Spring Boot 3.5.15 application
- **Spring Framework**: Web, JDBC, AOP, Data Redis
- **Database**: MySQL 8.0.33 with Druid connection pool
- **Session Management**: Redis-based session storage
- **Documentation**: SpringDoc OpenAPI (Swagger)
- **Payment Integration**: Alipay SDK, WeChat Pay
- **Build Tool**: Maven

### Frontend (`locode-www/`)
- pnpm 11 workspace monorepo；React 19 + TypeScript + Vite 6 + ESLint 10 + Prettier
- 测试：Vitest（各包单测）+ Playwright（`apps/preview` E2E）

## Common Development Commands

### Backend (Maven)

#### Main Application (locode-background-apis)
```bash
# Navigate to module
cd locode-background-apis

# Build the project
mvn clean compile

# Run the application
mvn spring-boot:run

# Build JAR package
mvn clean package
```

#### Timed Task Agent (locode-timed-task-agent)
```bash
cd locode-timed-task-agent
mvn clean compile
mvn spring-boot:run
```

#### Build All
```bash
# From root directory
mvn clean compile
```

### Testing
后端为 JUnit 5 + Mockito（`spring-boot-starter-test` 已配置）：`locode-platform-core` 有 230+ 测试类，
background-apis 与 timed-task-agent 各有少量测试。编译/测试一律使用标准 JDK 17。
数据中台 `Stage*` 集成测试打 `@Tag("middle-platform")` 默认排除（单类最长近 30 分钟），
改动作业编排算子后需带 `-Pmiddle-platform-tests` 执行。

```bash
# Run all tests
mvn test

# Run tests for specific module
cd locode-background-apis && mvn test

# Skip tests for build
mvn clean package -DskipTests
```

### Frontend (pnpm)

The frontend is located in `locode-www/` and uses pnpm workspaces.

```bash
cd locode-www

# Install dependencies
pnpm install

# Build all packages
pnpm -r build

# Lint code
pnpm lint

# Auto-fix linting issues
pnpm lint:fix

# Format code with Prettier
pnpm format

# Check formatting
pnpm format:check

# Type-check (includes skills/contract & plugin boundary checks)
pnpm type-check
```

### API Documentation
- Application runs on port 8080 with context path `/apis`
- Swagger UI: `http://localhost:8080/apis/swagger-ui.html`
- API docs are grouped by module (系统服务、平台与应用、基础服务、文件服务、资源与元数据、页面管理、数据处理引擎DDE、工作流引擎、项目管理、IM即时通讯)

## Project Structure

```
locode-platform/
├── locode-background-apis/     # 主Spring Boot应用 (REST API服务)
│   ├── src/main/java/net/locode/platform/
│   │   ├── application/       # 应用管理模块
│   │   ├── config/             # Spring Boot配置和主启动类
│   │   ├── dde/                # 动态数据引擎 (DDE) - 业务逻辑编排
│   │   ├── file/               # 文件管理
│   │   ├── foundation/         # 基础服务 (日志、通知、日历)
│   │   ├── framework/          # 核心框架组件
│   │   ├── page/               # 页面管理
│   │   ├── pm/                 # 项目管理
│   │   ├── resource/           # 资源管理 (元数据、字典)
│   │   ├── system/             # 系统管理 (用户、租户、组织)
│   │   └── workflow/           # 工作流引擎
│   └── src/main/resources/
│       └── application.yaml    # 主配置文件
│
├── locode-platform-core/       # 核心业务库 (被其他模块依赖)
│   ├── src/main/java/net/locode/platform/
│   │   ├── application/        # 应用相关实体和服务
│   │   ├── dde/                # DDE核心实现
│   │   ├── file/               # 文件服务核心
│   │   ├── foundation/         # 基础服务核心
│   │   ├── framework/          # 框架层核心
│   │   ├── page/               # 页面管理核心
│   │   ├── pm/                 # 项目管理核心
│   │   ├── resource/           # 资源管理核心
│   │   ├── system/             # 系统管理核心
│   │   └── workflow/           # 工作流核心
│
├── locode-platform-adaptor/    # 适配器层 (底层集成)
│   ├── src/main/java/net/locode/platform/adaptor/
│   │   ├── common/             # 通用适配器
│   │   ├── framework/          # 框架适配器
│   │   └── ...                 # 其他适配器
│
├── locode-timed-task-agent/    # 定时任务代理 (独立Spring Boot应用)
│   ├── src/main/java/net/locode/platform/timedtask/
│   └── pom.xml
│
├── locode-file-backup/         # 文件备份模块
│   └── ...
│
├── locode-www/                 # 前端 (pnpm workspace monorepo)
│   ├── apps/                   # 应用
│   │   ├── locode-shell/       # 编辑器外壳 (IDE)
│   │   ├── preview/            # 预览与集成宿主
│   │   ├── applications/       # 最终用户运行门户
│   │   ├── documents/          # 文档应用
│   │   └── mobile-agent/       # 移动端 Agent
│   ├── packages/               # 子包
│   │   ├── schema/             # PageSchema/组件契约源头
│   │   ├── engine/             # schema 渲染运行时
│   │   ├── editor-core/        # 编辑器领域逻辑
│   │   ├── editor-ui/          # 编辑器宿主外壳
│   │   ├── editor-plugins/     # 领域插件（协议在 editor-plugins/api）
│   │   ├── i18n/               # 共享语言资源
│   │   ├── im/                 # 共享聊天能力（编辑器插件与 applications 运行期 IM 共用）
│   │   └── ...                 # materials、locode-mcp 等
│   ├── package.json            # pnpm workspace配置
│   └── .husky/                 # Git hooks
│
├── document/                   # README.md 按任务导航，并列出所有能力领域
│   ├── app-development/        # 开发应用的指南，含 sop/ 计划与协作
│   ├── methods/                # 方法选择和 SDD 研究
│   ├── unimplemented.md        # 尚待开发、接入或立项的事项
│   ├── ontology/               # 已实现的可选业务建模工件
│   └── platform/               # 总体架构与跨领域合同
│
├── pom.xml                     # Maven父配置
└── readme.md                   # 项目README
```

### Module Dependency Hierarchy

```
locode-background-apis
├── locode-platform-core
│   └── locode-platform-adaptor

locode-timed-task-agent
└── locode-platform-core
    └── locode-platform-adaptor
```

## Architecture Overview

### Core Modules

1. **Framework Layer** (`net.locode.platform.framework`)
   - **Certification**: Handles user authentication and authorization
   - **Session**: Redis-based session management with user context
   - **UserUnitEngine**: Organization and user relationship management
   - **Dictionary**: System data dictionary and metadata

2. **Application Layer** (`net.locode.platform.application`)
   - Application lifecycle management
   - User application setup and configuration

3. **Resource Layer** (`net.locode.platform.resource`)
   - Resource definition and management
   - Metadata handling

4. **Runtime Layer** (DDE Engine)
   - Dynamic execution engine
   - Business logic runtime

### Business Modules

项目包含以下主要业务模块，每个模块都遵循po/dao/service/controller的分层架构：

#### 1. **System Module** (`net.locode.platform.system`)
- **用户管理**: UserInfo, UserInfoManager - 用户信息管理
- **租户管理**: TenantInfo, TenantManager - 多租户体系
- **组织管理**: UnitInfo, OrganizeManager - 组织架构管理
- **权限管理**: RoleInfo, RolePowerManager - 角色权限体系
- **工作组**: WorkGroup, WorkGroupManager - 工作组管理
- **登录验证**: LoginInfo, UserAuthManager - 用户认证

#### 2. **Application Module** (`net.locode.platform.application`)
- **应用管理**: ApplicationInfo, ApplicationManager - 低代码应用生命周期
- **版本管理**: ApplicationVersion, VersionManager - 应用版本控制
- **模块管理**: ModuleInfo, ModuleManager - 应用模块组织
- **移动应用**: MobileAppManager - 移动端应用支持

#### 3. **Resource Module** (`net.locode.platform.resource`)
- **元数据**: MetaTable/MetaColumn, MetaDataManager - 数据表结构定义
- **数据字典**: DataDictionary, DictionaryManager - 业务字典管理
- **数据校验**: DataCheckRule, DataCheckRuleManager - 数据验证规则
- **国际化**: I18nMessages - 多语言支持
- **角色公式**: RoleFormula, RoleFormulaManager - 角色计算公式

#### 4. **File Module** (`net.locode.platform.file`)
- **文件管理**: FileInfo, FileManager - 文件上传下载
- **文件库**: FileLibraryInfo - 文件分类管理
- **文件夹**: FileFolderInfo - 目录结构管理
- **文件存储**: FileStoreInfo, FileStore - 存储策略抽象
- **下载授权**: FileDownloadAuth - 文件访问权限

#### 5. **Workflow Module** (`net.locode.platform.workflow`)
- **流程定义**: FlowInfo/NodeInfo, FlowDefine - 工作流模板
- **流程实例**: FlowInstance/NodeInstance - 流程执行由约 26 个领域服务分担
  （创建/提交 FlowExecutionService、调度 FlowNodeDispatchService、查询 RuntimeQuery、
  生命周期 FlowInstanceLifecycleService、审批 FlowApproveService 等；原 FlowEngine 门面已删除）
- **任务管理**: UserTask, FlowTaskManager - 待办任务处理
- **流程变量**: FlowVariable, FlowVariableDefine - 流程数据传递
- **角色委派**: RoleRelegate - 角色代理机制
- 工作流引擎与运行合同见[工作流架构](document/workflow/Description/architecture.md)。

#### 6. **DDE Module** (`net.locode.platform.dde`)
- **API管理**: OptApiInfo, OptApiInfoManager - 动态API定义
- **业务操作**: BizOperation, BizOptFlow - 业务逻辑编排
- **数据操作**: DataOptContext - 数据处理上下文
- **权限范围**: OptDataScope, DataScopePowerManager - 数据权限控制
- **API日志**: CallApiLog, TaskLogManager - 接口调用跟踪

#### 7. **Foundation Module** (`net.locode.platform.foundation`)
- **系统日志**: OperationLog, OperationLogWriter - 操作日志记录
- **系统通知**: SystemNotify, NotificationCenter - 消息通知
- **工作日历**: WorkCalendar, WorkCalendarManager - 业务日历管理

#### 8. **Page Module** (`net.locode.platform.page`)
- **页面定义**: PageDefine - 低代码页面结构
- **页面草稿**: PageDraft - 页面设计草稿

#### 9. **PM Module** (`net.locode.platform.pm`)
- **开发任务**: DevelopTaskInfo - 项目管理功能
- **帮助文档**: HelpDoc, HelpDocManager - 文档管理

### Code Architecture Layers

项目采用标准的分层架构模式，每个业务模块都按照以下结构组织：

#### 1. **PO (Persistent Object) - 持久化对象层**
- 位置：`*/po/` 包下
- 职责：定义数据库表结构对应的实体类
- 特点：
  - 包含数据库表字段映射
  - 使用JPA注解标注表结构
  - 一般继承基础PO类获得通用字段
- 示例：`UserInfo.java`、`TenantInfo.java`

#### 2. **DAO (Data Access Object) - 数据访问层**
- 位置：`*/dao/` 包下
- 职责：定义数据库操作接口和具体实现
- 特点：
  - 与PO对象一一对应
  - 提供CRUD基础操作
  - 包含复杂查询方法
  - 继承Centit框架的BasePlatformDao
- 示例：`UserInfoDao.java`、`TenantInfoDao.java`

#### 3. **Service - 业务逻辑接口层**
- 位置：`*/service/` 包下
- 职责：定义业务逻辑操作接口
- 特点：
  - 声明业务方法接口
  - 事务边界定义
  - 与Controller接口方法对应
- 示例：`UserInfoManager.java`、`TenantManager.java`

#### 4. **Service.Impl - 业务逻辑实现层**
- 位置：`*/service/impl/` 包下
- 职责：实现具体的业务逻辑
- 特点：
  - 实现Service接口
  - 调用DAO进行数据操作
  - 处理业务规则和逻辑
  - 使用@Service注解标注
- 示例：`UserInfoManagerImpl.java`、`TenantManagerImpl.java`

#### 5. **Controller - 控制器层**
- 位置：`*/controller/` 包下
- 职责：处理HTTP请求，提供REST API
- 特点：
  - 与Service接口一一对应
  - 使用Swagger注解生成API文档
  - 继承BaseController获得通用功能
  - 使用@WrapUpResponseBody统一返回格式
- 示例：`UserController.java`、`TenantController.java`

### 分层交互原则
- **Controller → Service → DAO → PO**
- 上层只能调用下层，不可跨层调用
- 每一层都有明确的职责边界
- 通过依赖注入实现层间解耦

### Key Design Principles

- **Multi-tenant Architecture**: Support for tenant isolation
- **Session Management**: Redis-based distributed session storage
- **Modular Design**: Clear separation between framework, application, and business layers
- **Internationalization**: Built-in i18n support

## Configuration

### Database Configuration
- Uses MySQL 8.0.33 with Druid connection pool
- Connection details in `locode-background-apis/src/main/resources/application.yaml`
- Support for encrypted passwords using `aescbc:` prefix

### Redis Configuration
- Used for session storage and caching
- Configuration in `application.yaml` under `framework.cache-redis` and `framework.session-redis`

### External Service Integrations
- **Aliyun SMS**: SMS verification service
- **Aliyun Push**: Mobile push notifications
- **Aliyun MT**: Machine translation service
- **Email Service**: SMTP email sending
- **Elasticsearch**: Full-text search for system logs (version 7.17.29)
- **Python Integration**: Jython 2.7.3 for script execution
- **Git Integration**: Eclipse JGit 7.4.0 for version control operations

## Development Guidelines

### Adding New Backend Features
1. Follow the existing package structure under `net.locode.platform`
2. Use the framework layer for core functionality
3. Implement business logic in appropriate domain packages (system, resource, dde, etc.)
4. Add configuration to `application.yaml` if needed

### Adding New Frontend Features
1. The frontend uses pnpm workspaces with multiple packages
2. Each package follows the standard structure: `src/index.ts`, `package.json`, `tsconfig.json`, `README.md`
3. Pre-commit hooks automatically run ESLint and Prettier on staged files
4. Configure git hooks if needed: `git config core.hooksPath ./locode-www/.husky`
5. 领域功能以编辑器插件形式接入（协议见 `packages/editor-plugins/api`），不写入编辑器壳

### Module Dependency Notes
- When adding dependencies to `locode-platform-core`, they will be available to all dependent modules
- Shared utilities should go in `locode-platform-core`
- Framework-level integrations (like database connections, Redis) belong in `locode-platform-adaptor`

### Session Management
- Session contains user info, login info, tenant context, and application context
- Use Redis for distributed session storage (database 4 by default)
- Access session data via `SessionDataUtils` class (`framework/session/`)
- 测试环境配置、服务启停与登录核验见[环境与启停](document/operations/Description/operations.md)。

### API Development
- Follow REST conventions
- Use SpringDoc for API documentation with `@Operation`, `@Tag`, `@Parameter` annotations
- Implement proper error handling and validation
- 返回前端的提示信息一律走 i18n 资源（`I18nSupport.getMessage`，zh_CN + en 双语），不得硬编码中文串
- API documentation is grouped by module in Swagger UI

## Important Files

Start at [the documentation index](document/README.md) for the product overview, application development guides and domain contracts. Check the current implementation and verification scope before describing a feature as available. Research proposals and partial implementations are identified in [the planning index](document/unimplemented.md).

### Backend
- `locode-background-apis/src/main/java/net/locode/platform/config/IdePlatformApplication.java` - Main API application entry point
- `locode-background-apis/src/main/resources/application.yaml` - Core API configuration
- `locode-timed-task-agent/src/main/java/net/locode/platform/timedtask/` - Timed task agent application
- `locode-platform-core/` - Core business logic library
- `locode-platform-core/src/main/resources/i18n/` - 后端国际化资源（messages/dde/workflow × zh_CN/en）
- [平台架构](document/platform/README.md)、[环境与运维](document/operations/README.md)
- [工作流引擎与业务办理](document/workflow/README.md)
- [DDE 开发规范](document/dde/Description/development.md)
- `pom.xml` - Maven parent configuration with dependency versions

### Frontend
- `locode-www/package.json` - pnpm workspace configuration
- `locode-www/pnpm-workspace.yaml` - Workspace packages configuration
- `locode-www/.husky/` - Git hooks for pre-commit checks
- `locode-www/AGENTS.md` - 前端 monorepo 详细指引（改前端前先读）
- `locode-www/packages/` - Frontend packages (schema, engine, editor-core, editor-ui, editor-plugins, i18n, materials, ...)
- `locode-www/apps/` - Frontend apps (locode-shell, preview, applications, documents, mobile-agent)

## Module Startup

### locode-background-apis (Main API Server)
```bash
cd locode-background-apis
mvn spring-boot:run
# Access: http://localhost:8080/apis/swagger-ui.html
```

### locode-timed-task-agent (Scheduled Tasks)
```bash
cd locode-timed-task-agent
mvn spring-boot:run
```

### locode-www (Frontend)
```bash
cd locode-www
pnpm install
pnpm -r build
```
