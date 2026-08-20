# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

这是乐扣（LoCode）低代码平台的后端 API 模块，基于 Spring Boot 3.x 构建的企业级低代码平台后端服务，支持多租户、AI 集成和完整的业务开发框架。

## Common Development Commands

### Build and Run
```bash
# 构建项目
mvn clean compile

# 启动应用
mvn spring-boot:run

# 构建 JAR 包
mvn clean package

# 指定配置文件启动
mvn spring-boot:run -Dspring-boot.run.profiles=dev
```

### Testing
```bash
# 运行所有测试
mvn test

# 运行指定测试类
mvn test -Dtest=ClassName

# 跳过测试构建
mvn clean package -DskipTests
```

### API Documentation
- 应用启动后访问 Swagger UI: `http://localhost:8080/apis/swagger-ui.html`
- API 文档按模块分组，包括系统服务、平台应用、文件服务等 9 个主要分组

## Architecture Overview

### Core Framework (`net.locode.platform.framework`)

**Session Management (`session/`)**
- `SessionDataUtils.java` - 会话数据工具类，提供用户信息、登录信息的存取
- 基于 Redis 的分布式会话存储
- 支持 Token 和 Cookie 两种认证方式

**Certification (`certification/`)**
- `CertificateFilter.java` - 权限过滤器
- `UserPowerInfo.java` - 用户权限信息模型
- 基于注解的权限控制

**Common Response (`common/`)**
- `ResponseData.java` - 统一响应数据结构
- `JsonResultUtils.java` - JSON 响应工具类
- 标准化的 API 响应格式

### Business Modules

**DDE Engine (`dde/`)**
- **核心接口**: `BizOperation.java` - 业务操作函数式接口
- **执行引擎**: `BizOptFlow.java`, `RunOptApi.java`, `OptNode.java` - 业务流程执行
- **操作组件**: `engine/bizopt/` 下的各种数据处理操作
  - `data/` - 数据操作（查询、更新、权限过滤）
  - `logic/` - 逻辑操作（计算、转换、验证）
  - `file/` - 文件相关的操作组件
  - `workflow/` - 工作流操作
- **模型**: `DataOptContext.java` - 数据操作上下文

**System Management (`system/`)**
- **用户管理**: `UserInfo.java`, `UserInfoManager.java`
- **组织管理**: `UnitInfo.java`, `WorkGroup.java`
- **租户管理**: `TenantInfo.java`, `TenantManager.java`
- **权限管理**: `RoleInfo.java`, `UserRole.java`

**Resource Management (`resource/`)**
- **元数据**: `MetaTable.java`, `MetaColumn.java` - 数据表和字段元数据
- **数据字典**: `DataDictionary.java`, `DictionaryManager.java`
- **数据库表结构设计操作**: `TableStructManager.java`, `TableStructManagerImpl.java`
- **连接池**: `transaction/` 下的数据库、ES、Redis 连接池抽象类
- **根据元数据对数据库进行增删改查操作**: `MetaObjectService.java`, `MetaObjectServiceImpl.java`

**Workflow Engine (`workflow/`)**
- **流程定义**: `FlowInfo.java`, `NodeInfo.java`
- **流程执行**: `FlowExecutionService.java`（创建/提交入口）、`FlowNodeDispatchService.java`（回退/回收/重置等调度）
- **流程实例生命周期**: `FlowInstanceLifecycleService.java`（状态流转 + 删除级联 + 实例维护）
- **任务管理**: `FlowTaskQueryService.java`, `FlowTaskTransferService.java`, `RoleRelegateService.java`, `UserTask.java`

### Configuration

**Main Application**: `config/IdePlatformApplication.java`
**Core Config**: `src/main/resources/application.yaml`
- 数据库连接 (MySQL + Druid)
- Redis 配置 (会话和缓存)
- AI 服务集成
- Swagger 文档分组配置

## Development Guidelines

### Adding New Business Operations (DDE)
1. 在 `dde/engine/bizopt/` 对应分类下创建操作类
2. 实现 `BizOperation` 接口的 `runOpt` 方法
3. 在对应的 `AOperationRegister` 中注册操作
4. 参考现有操作如 `MetadataQueryOperation` 的实现模式

### Session and Authentication
- 使用 `SessionDataUtils` 获取当前用户信息
- 使用 `@CertificateFilter` 注解进行权限控制
- 会话数据包含：用户信息、登录信息、租户上下文

### Database Operations
- 使用 Centit 框架的 DAO 模式
- 连接池通过 `SourceConnectThreadLocal` 管理
- 支持多数据源和事务管理
- 通过po中的类中的@Table注解和@Column注解可以获取表和字段信息

### API Development
- 继承 `BaseController` 获得统一的响应处理
- 使用 `@WrapUpResponseBody` 注解返回结果，它会自动将返回结果包装为 `ResponseData`
- 遵循 REST 约定，参考现有 Controller 实现
- 每个 Controller 中的restful接口都需要添加 `@CertificateFilter` 注解用于控制权限
- 在Manager接口中定义业务操作接口
- 在ManagerImpl类中实现对应的Manager接口业务操作
- 在ManagerImpl类中应用相关的dao来对数据库进行操作
- 一般的Manager和Controller是一对一的关系，Manager和Dao通常是一对多的关系
- Dao和Po是一对一的关系

### Error Handling
- 使用 `ObjectException` 抛出业务异常
- 在 `ResponseData` 中包含错误码和消息
- 支持国际化错误消息

## Key Dependencies

- **Spring Boot 3.x**: 主框架
- **Centit Framework**: 企业级基础框架 (JDK17-SNAPSHOT)
- **Elasticsearch 7.17.27**: 系统日志存储
- **FastJSON2**: JSON 处理
- **Druid**: 数据库连接池
- **SpringDoc**: API 文档生成
- **Lombok**: 代码简化

## Important Files

- `config/IdePlatformApplication.java` - 应用启动类
- `framework/session/SessionDataUtils.java` - 会话管理核心工具
- `dde/engine/BizOperation.java` - DDE 业务操作接口
- `framework/common/ResponseData.java` - API 响应标准格式
- `application.yaml` - 核心配置文件



