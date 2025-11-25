# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a low-code platform (LoCode) under development by Centit, designed to provide AI-integrated capabilities for business application development. The project aims to refactor existing low-code platform architecture with modern technologies and AI integration.

## Technology Stack

- **Java 17** - Spring Boot 3.4.9 application
- **Spring Framework**: Web, JDBC, AOP, Data Redis
- **Database**: MySQL 8.0.33 with Druid connection pool
- **Session Management**: Redis-based session storage
- **Documentation**: SpringDoc OpenAPI (Swagger)
- **Payment Integration**: Alipay SDK, WeChat Pay
- **Build Tool**: Maven

## Common Development Commands

### Build and Run
```bash
# Build the project
mvn clean compile

# Run the application
mvn spring-boot:run

# Build JAR package
mvn clean package

# Run specific module
cd locode-background-apis && mvn spring-boot:run
```

### Testing
```bash
# Run all tests
mvn test

# Run tests for specific module
cd locode-background-apis && mvn test
```

## Project Structure

```
locode-platform/
├── locode-background-apis/     # 主Spring Boot应用
│   ├── src/main/java/net/locode/platform/
│   │   ├── application/        # 应用管理模块
│   │   │   ├── controller/     # ApplicationController, VersionController等
│   │   │   ├── dao/           # ApplicationInfoDao, ApplicationVersionDao等
│   │   │   ├── po/            # ApplicationInfo, ApplicationVersion等
│   │   │   └── service/       # ApplicationManager, VersionManager等
│   │   │       └── impl/      # 具体实现类
│   │   ├── config/            # Spring Boot配置
│   │   │   ├── IdePlatformApplication.java # 主启动类
│   │   │   ├── ApplicationProperties.java  # 配置属性
│   │   │   └── SpringMvcApplicationConfig.java # MVC配置
│   │   ├── dde/               # 动态数据引擎模块
│   │   │   ├── controller/    # API路由控制器
│   │   │   ├── dao/           # API信息、日志DAO
│   │   │   ├── engine/        # 业务操作引擎
│   │   │   ├── po/            # OptApiInfo, CallApiLog等
│   │   │   └── service/       # API管理服务
│   │   ├── file/              # 文件管理模块
│   │   │   ├── controller/    # 文件上传下载控制器
│   │   │   ├── dao/           # 文件信息DAO
│   │   │   ├── po/            # FileInfo, FileLibraryInfo等
│   │   │   └── service/       # 文件管理服务
│   │   ├── foundation/        # 基础服务模块
│   │   │   ├── controller/    # 系统日志、通知控制器
│   │   │   ├── dao/           # 工作日历DAO
│   │   │   ├── po/            # 系统通知、工作日历等
│   │   │   └── service/       # 基础服务
│   │   ├── framework/         # 核心框架组件
│   │   │   ├── certification/ # 认证授权
│   │   │   ├── common/        # 通用工具类
│   │   │   ├── controller/    # 基础控制器
│   │   │   ├── dictionary/    # 数据字典
│   │   │   ├── logbook/       # 日志记录
│   │   │   ├── notification/  # 消息通知
│   │   │   ├── session/       # 会话管理
│   │   │   └── userunitengine/ # 用户组织引擎
│   │   ├── page/              # 页面管理模块
│   │   │   ├── controller/    # 页面控制器
│   │   │   ├── po/            # PageDefine, PageDraft等
│   │   │   └── service/       # 页面管理服务
│   │   ├── pm/                # 项目管理模块
│   │   │   ├── controller/    # 开发任务、帮助文档控制器
│   │   │   ├── po/            # DevelopTaskInfo, HelpDoc等
│   │   │   └── service/       # 项目管理服务
│   │   ├── resource/          # 资源管理模块
│   │   │   ├── controller/    # 元数据、字典控制器
│   │   │   ├── dao/           # 元数据、字典DAO
│   │   │   ├── po/            # MetaTable, DataDictionary等
│   │   │   ├── service/       # 资源管理服务
│   │   │   └── transaction/   # 事务抽象层
│   │   ├── system/            # 系统管理模块
│   │   │   ├── controller/    # 用户、租户、组织控制器
│   │   │   ├── dao/           # 用户、租户、组织DAO
│   │   │   ├── dto/           # 数据传输对象
│   │   │   ├── po/            # UserInfo, TenantInfo, UnitInfo等
│   │   │   └── service/       # 系统管理服务
│   │   └── workflow/          # 工作流模块
│   │       ├── controller/    # 流程定义、任务控制器
│   │       ├── dao/           # 流程、节点DAO
│   │       ├── dto/           # 流程传输对象
│   │       ├── po/            # FlowInfo, NodeInfo, FlowInstance等
│   │       └── service/       # 工作流服务
│   └── src/main/resources/
│       ├── application.yaml   # 主配置文件
│       ├── i18n/             # 国际化资源
│       └── log4j2.xml        # 日志配置
├── document/                  # 文档目录
│   ├── platform/             # 平台API文档
│   ├── system/               # 系统文档
│   └── dde/                  # DDE组件规范
└── pom.xml                   # Maven父配置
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

4. **Runtime Layer** (`net.locode.platform.runtime`)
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
- **问题跟踪**: CompileProblems, ProblemManager - 编译问题管理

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
- **流程实例**: FlowInstance/NodeInstance, FlowEngine - 流程执行引擎
- **任务管理**: UserTask, FlowTaskManager - 待办任务处理
- **流程变量**: FlowVariable, FlowVariableDefine - 流程数据传递
- **角色委派**: RoleRelegate - 角色代理机制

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
- **AI Integration**: Built-in AI service integration for automated operations
- **Modular Design**: Clear separation between framework, application, and business layers
- **Internationalization**: Built-in i18n support

## Configuration

### Database Configuration
- Uses MySQL with Druid connection pool
- Connection details in `application.yaml`
- Support for encrypted passwords using `cipher:` prefix

### Redis Configuration
- Used for session storage and caching
- Configuration in `application.yaml` under `framework.redis`

### AI Service Integration
- AI service endpoint configured in `application.yaml`
- Used for automated business operations and agent capabilities

## Development Guidelines

### Adding New Features
1. Follow the existing package structure under `net.locode.platform`
2. Use the framework layer for core functionality
3. Implement business logic in appropriate domain packages
4. Add configuration to `application.yaml` if needed

### Session Management
- Session data structure is documented in `document/platform/sessionData.md`
- Contains user info, login info, tenant context, and application context
- Use Redis for distributed session storage

### API Development
- Follow REST conventions
- Use SpringDoc for API documentation
- Implement proper error handling and validation
- Refer to `document/platform/PlatformApis.md` for API structure

## Important Files

- `locode-background-apis/src/main/java/net/locode/platform/config/IdePlatformApplication.java` - Main application entry point
- `locode-background-apis/src/main/resources/application.yaml` - Core configuration
- `document/platform/` - Platform API and session documentation
- `pom.xml` - Maven parent configuration with dependency versions