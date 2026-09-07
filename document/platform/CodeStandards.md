# 项目记忆 - 乐扣(LoCode)低代码平台

## 项目概要

**项目名称**: 乐扣(LoCode)智能研发平台
**开发公司**: 南大先腾 (Centit)
**项目定位**: 企业级全流程可视化低代码平台，用 AI 重构业务研发流程
**项目目标**: 简化现有设计，深入整合 AI 能力，所有操作接口化并作为 Agent 工具提供

## 技术栈

### 后端
- Java 17 + Spring Boot 3.5.9
- MySQL 8.0.33 + Druid 连接池
- Redis (Session 存储和缓存)
- Maven 多模块项目
- Fastjson2 (非 Jackson)
- SpringDoc OpenAPI (Swagger)
- Centit 自研框架 (BaseDaoImpl, ObjectException, @WrapUpResponseBody)

### 前端
- pnpm 10 workspace monorepo
- React + TypeScript (主要)
- Vite 7 构建
- ESLint 8 + Prettier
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
│   ├── apps/                   # admin, preview, locode-shell, ai-api, im, documents
│   └── packages/               # editor-core, editor-ui, editor-plugins, schema, ai-agents, locode-mcp 等
└── document/                   # 平台/系统/DDE 文档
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

- **分层架构**: PO → DAO → Service(Manager) → Controller
- **命名**: PO=`UserInfo`, DAO=`UserInfoDao`, Service=`UserInfoManager`/`UserInfoManagerImpl`, Controller=`UserManagerController`
- **CRUD 方法**: `create{Entity}`, `update{Entity}`, `delete{Entity}`, `get{Entity}ById`, `list{Entities}ByProperties`
- **Controller**: 用 `@Controller` + `@WrapUpResponseBody` (非 `@RestController`)
- **注入**: `@Autowired` 字段注入
- **事务**: `@Transactional` 在 Service 实现类级别
- **异常**: `ObjectException(ObjectException.DATA_VALIDATE_ERROR, "中文错误消息")`，无自定义异常类
- **日志**: SLF4J 参数化 `{}` 占位符，消息中英文混合
- **ID 生成**: `@ValueGenerator(strategy = GeneratorType.UUID22)`
- **Lombok**: `@Data` 用于 PO/DTO，`@Slf4j` 不使用
- **日期**: `java.util.Date` + `DatetimeOpt` (非 `java.time`)
- **JSON**: Fastjson2 (非 Jackson)
- **序列化**: 所有 PO/DTO 实现 `Serializable`，`serialVersionUID = 1L`

## 前端代码规范

- **目录**: `snake_case` (`logic_flow/`, `send_verify/`)
- **React 组件**: `snake_case` 目录 + `index.jsx` 入口
- **包名**: `@locode/<name>` scope
- **格式化**: Prettier - 分号、单引号、尾逗号、100 字符宽、2 空格缩进
- **路径别名**: `@` → `src/`
- **Pre-commit**: Husky + lint-staged (`eslint --fix` + `prettier --write`)
- **注意**: `packages/base/` 和 `packages/base_vue/` 是遗留代码，非必要不改动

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
- API 分组: 系统服务、平台与应用、基础服务、文件服务、资源与元数据、页面管理、数据处理引擎DDE、工作流引擎、项目管理
- 响应格式: `@WrapUpResponseBody` 自动包装为 `{code, message, data}`

## AI 能力架构

项目有两套 MCP 子系统:
1. **独立 MCP Server (locode-mcp)**: 外部 CLI (Codex/Claude Code) 通过 stdio 连接，23 个工具
2. **应用内 Agent Runtime (locode-bridge + core)**: 浏览器内 LLM，本地 RuntimeTool

## 关键文档位置

- `document/乐扣平台介绍.md` - 平台总体介绍
- `document/ai-prompt/` - AI 提示词和规范 (dde, workflow, pm, prompt 等)
- `document/mcp/` - MCP 架构文档
- `document/sql/` - 数据库迁移脚本
- `document/dde/` - DDE 组件开发规范
- `AGENTS.md` - AI 编码代理指南
- `CLAUDE.md` - Claude Code 指南
- `todoList.MD` - CRUD 页面构建体验优化方案

## 当前开发重点

- 前端编辑器体验优化 (State/方法/属性绑定等)
- AI 能力深度整合 (AI 驱动的方法生成、CRUD 脚手架向导)
- DDE 组件规范完善
- 工作流引擎重构 (phase3-4-5 引擎重构)

## 注意事项

- **无测试框架**: 后端无 JUnit/Mockito，`mvn test` 实际是空操作。`src/test/` 下是 ad-hoc `main()` 工具
- **无 Bean Validation**: 校验用手动 `if` 检查，非注解
- **不用 Optional**: 手动 null 检查
- **遗留前端**: `packages/base/` 和 `packages/base_vue/` 除非用户明确要求，不改动
