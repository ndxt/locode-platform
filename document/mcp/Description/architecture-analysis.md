# Locode MCP 服务架构分析

> **历史快照（2026-06-27）· 数据已全面过期，请勿引用**：本文按 2026-06 时点代码撰写——当时 23 个工具、
> artifactService 2191 行、单一静态 token、manifest 心跳等均已被取代（现为 70 工具/7638 行/双模式认证/
> 状态 Hub 心跳，见 [01-architecture.md](./01-architecture.md)、[02-components.md](./02-components.md)）；
> 文中"提升改进建议"章节与 `../process/03-improvements.md` 重叠且更陈旧（含各条 2026-09-16 状态复核）。
> 保留仅作过程存档。

## 概述

Locode MCP (Model Context Protocol) 服务是一个连接外部 Codex 客户端与 Locode 后端的中间层，提供了实时后端上下文、工件 IO、数据库访问、菜单管理等核心功能。该服务基于 MCP 协议标准，通过 stdio 传输方式与外部 AI 代理工具进行通信。

## 代码位置

### 主要代码目录结构

```
locode-www/
├── vendor/claude-lib/packages/locode-mcp/      # MCP 核心包
│   ├── src/
│   │   ├── server.ts                           # MCP 服务器主入口
│   │   ├── artifactService.ts                  # 工件服务核心
│   │   ├── toolDefinitions.ts                  # 工具定义
│   │   ├── toolHandlers.ts                     # 工具处理器
│   │   ├── client.ts                           # 后端 API 客户端
│   │   ├── databaseService.ts                  # 数据库服务
│   │   ├── flowRuntimeService.ts               # 工作流运行时服务
│   │   ├── gatewayRuntimeService.ts           # 网关运行时服务
│   │   ├── menuService.ts                      # 菜单服务
│   │   ├── pageDraft.ts                        # 页面草稿处理
│   │   ├── flowDraft.ts                        # 工作流草稿处理
│   │   ├── gatewayDraft.ts                     # 网关草稿处理
│   │   ├── debugLog.ts                         # 调试日志
│   │   ├── types.ts                            # 类型定义
│   │   ├── utils.ts                            # 工具函数
│   │   ├── runtimeTools.ts                     # 运行时工具
│   │   └── index.ts                            # 包入口
│   ├── bin/locode-mcp-server.mjs               # 可执行入口
│   ├── package.json                            # 包配置
│   └── README.md                               # 文档
│
├── vendor/claude-lib/apps/web-api/src/
│   ├── mcpStatusHub.ts                          # MCP 状态中心
│   └── server.ts                                # Web API 服务器
│
└── apps/preview/src/locode/
    ├── codex-mcp-setup.ts                       # Codex MCP 设置工具
    └── CodexMcpSetupDialog.tsx                 # MCP 设置对话框
```

## 核心组成部分

### 1. MCP 服务器层 (`server.ts`)

**功能职责：**
- 创建和管理 MCP 服务器实例
- 实现 stdio 传输协议
- 处理工具列表请求 (`ListToolsRequestSchema`)
- 处理工具调用请求 (`CallToolRequestSchema`)
- 实现心跳机制 (30秒间隔)

**关键特性：**
```typescript
- 服务器名称: 'locode'
- 版本: '0.1.0'
- 能力: tools (工具调用)
- 心跳间隔: 30秒
- 传输方式: StdioServerTransport
```

### 2. 工件服务层 (`artifactService.ts`)

这是整个 MCP 服务的核心，包含 **2200+ 行**的业务逻辑。

**主要功能模块：**

#### 2.1 上下文管理
- `getContext()`: 获取应用上下文、模块列表、工件引用、默认模块 ID
- `getApplicationInfo()`: 获取应用基本信息
- `listModules()`: 列出所有模块
- `listArtifacts()`: 列出所有工件（页面、API、流程）

#### 2.2 文件操作
- `readFile()`: 读取页面/API/流程草稿
- `searchFiles()`: 搜索文件（支持 ID、名称、路径、路由过滤）
- `resolveArtifactRef()`: 解析工件引用

#### 2.3 工件生命周期
- `validateArtifacts()`: 验证生成的工件
- `stageArtifacts()`: 暂存工件（内存存储）
- `commitStage()`: 提交暂存的工件到后端
- `diffArtifacts()`: 比较工件差异

#### 2.4 文件树管理
- `listFileTree()`: 列出共享文件树节点
- `validateFileOperations()`: 验证文件操作（重命名、移动、复制）
- `stageFileOperations()`: 暂存文件操作
- `commitFileOperationStage()`: 提交文件操作

#### 2.5 数据库访问
- `listDatabaseResources()`: 列出数据库资源
- `readDatabaseContext()`: 读取数据库 ER 元数据
- `readDatabaseTableData()`: 读取表数据

#### 2.6 运行时服务
- `runGateway()`: 运行已发布的网关 API
- `listFlowInstances()`: 列出工作流实例
- `getFlowInstanceGraph()`: 获取工作流实例图
- `listFlowLogs()`: 列出工作流日志

#### 2.7 菜单管理
- `listMenus()`: 列出菜单树
- `validateMenuOperations()`: 验证菜单操作
- `stageMenuOperations()`: 暂存菜单操作
- `commitMenuStage()`: 提交菜单操作

#### 2.8 连接状态管理
- `recordMcpHeartbeat()`: 记录 MCP 心跳
- `writeMcpHeartbeat()`: 写入心跳到后端模块配置
- `writeMcpStatus()`: 写入状态到状态中心
- `writeMcpWorkspaceChange()`: 写入工作区变更通知

#### 2.9 共享文件树存储
- 共享文件树清单存储在内部文件模块的 `tableDesign.locodeIde.fileTree`
- 支持目录和文件节点
- 支持墓碑标记（删除追踪）
- 版本控制 (version: 1)

### 3. 工具定义层 (`toolDefinitions.ts`)

定义了 **23 个 MCP 工具**，分为以下类别：

#### 3.1 上下文工具 (1 个)
- `mcp__locode_context__get`: 获取 Locode 应用上下文

#### 3.2 数据库工具 (3 个)
- `mcp__locode_db__list_resources`: 列出数据库资源
- `mcp__locode_db__read_context`: 读取数据库上下文
- `mcp__locode_db__read_table_data`: 读取表数据

#### 3.3 文件操作工具 (2 个)
- `mcp__locode_file__read`: 读取文件
- `mcp__locode_file__search`: 搜索文件

#### 3.4 工件工具 (4 个)
- `mcp__locode_artifact__diff`: 比较工件差异
- `mcp__locode_artifact__validate`: 验证工件
- `mcp__locode_artifact__stage`: 暂存工件
- `mcp__locode_artifact__commit`: 提交工件

#### 3.5 运行时工具 (4 个)
- `mcp__locode_gateway__run`: 运行网关 API
- `mcp__locode_flow__list_instances`: 列出流程实例
- `mcp__locode_flow__get_instance_graph`: 获取流程实例图
- `mcp__locode_flow__list_logs`: 列出流程日志

#### 3.6 菜单工具 (4 个)
- `mcp__locode_menu__list`: 列出菜单
- `mcp__locode_menu__validate`: 验证菜单操作
- `mcp__locode_menu__stage`: 暂存菜单操作
- `mcp__locode_menu__commit`: 提交菜单操作

#### 3.7 文件树工具 (4 个)
- `mcp__locode_file_tree__list`: 列出文件树
- `mcp__locode_file_operation__validate`: 验证文件操作
- `mcp__locode_file_operation__stage`: 暂存文件操作
- `mcp__locode_file_operation__commit`: 提交文件操作

### 4. 后端客户端层 (`client.ts`)

**功能：**
- 封装对 Locode 后端 API 的 HTTP 调用
- 支持认证 token 管理
- 提供 request() 方法进行统一请求处理
- 支持调试日志记录

### 5. 专门服务层

#### 5.1 数据库服务 (`databaseService.ts`)
- 管理数据库资源列表
- 提供 ER 元数据读取
- 支持表数据预览

#### 5.2 工作流运行时服务 (`flowRuntimeService.ts`)
- 列出工作流实例
- 获取实例图和节点信息
- 读取工作流日志

#### 5.3 网关运行时服务 (`gatewayRuntimeService.ts`)
- 运行网关 API 进行验证
- 处理请求响应

#### 5.4 菜单服务 (`menuService.ts`)
- 菜单树读取
- 菜单操作验证
- 菜单操作暂存和提交

### 6. 草稿处理层

#### 6.1 页面草稿 (`pageDraft.ts`)
- 页面 Schema 规范化
- 页面草稿与 Schema 转换
- 分离页面定义和数据结构

#### 6.2 工作流草稿 (`flowDraft.ts`)
- 工作流文档格式转换
- 后端格式与文档格式互转
- 工作流属性提取

#### 6.3 网关草稿 (`gatewayDraft.ts`)
- 网关文档格式转换
- Schema 属性构建
- 扩展属性构建
- 路由 URL 生成

### 7. 状态管理层 (`mcpStatusHub.ts`)

**功能：**
- 维护 MCP 客户端连接状态
- 提供实时状态快照
- 支持 WebSocket 状态推送
- 管理连接 TTL (75秒) 和活动 TTL (5秒)

**状态类型：**
- `snapshot`: 完整状态快照
- `status`: 单个客户端状态更新
- `workspace-change`: 工作区变更通知

### 8. 设置和配置层 (`codex-mcp-setup.ts`)

**功能：**
- 生成 Codex MCP 配置
- 生成 Claude Code MCP 配置
- 生成 OpenCode MCP 配置
- 管理 MCP 状态范围
- Token 脱敏处理

**配置输出格式：**
- TOML (Codex)
- PowerShell 命令
- JSON (Claude Code/OpenCode)

## 环境变量配置

| 变量名 | 必需 | 说明 |
|--------|------|------|
| `LOCODE_BASE_URL` | 是 | Locode 主机地址 |
| `LOCODE_API_PREFIX` | 否 | API 前缀，默认 `/apis/locode` |
| `LOCODE_AUTH_TOKEN` | 是 | 认证 token |
| `LOCODE_APPLICATION_ID` | 是 | 当前应用 ID |
| `LOCODE_MCP_STATUS_URL` | 否 | 状态中心 URL |
| `LOCODE_MCP_STATUS_SCOPE` | 否 | 状态范围（每个用户/应用） |
| `LOCODE_MCP_CLIENT_NAME` | 否 | 客户端显示名称，默认 `Codex` |
| `LOCODE_MCP_DEBUG` | 否 | 调试模式，设为 `1` 启用 |
| `LOCODE_MCP_LOG_FILE` | 否 | 日志文件路径 |

## 数据存储模型

### 共享文件树清单结构
```typescript
interface SharedFileTreeManifest {
  version: 1;
  applicationId: string;
  updatedAt: string;
  updatedBy?: string;
  nodes: SharedFileTreeNode[];
  tombstones: SharedFileTreeTombstone[];
}
```

### 节点类型
- **目录节点**: `{ id, type: 'directory', name, parentId, sortOrder }`
- **文件节点**: `{ id, type: 'file', fileType, name, parentId, remoteId, remoteModuleId, lastUpdateTime }`
- **墓碑节点**: `{ id, remoteId?, fileType?, deletedAt, deletedBy? }`

### MCP 连接状态
```typescript
interface LocodeMcpConnectionsState {
  version: 1;
  updatedAt: string;
  clients: Record<string, LocodeMcpConnectionClient>;
}
```

## 提升改进建议

### 1. 架构层面

#### 1.1 分离关注点
**问题**: `artifactService.ts` 文件过大（2200+ 行），承担了太多职责

**建议**:
- 将文件树操作独立为 `fileTreeService.ts`
- 将工件生命周期管理独立为 `artifactLifecycleService.ts`
- 将状态管理独立为 `connectionStateService.ts`

#### 1.2 引入插件架构
**问题**: 工具定义和处理器紧密耦合

**建议**:
- 实现工具插件接口
- 支持动态工具注册
- 提供工具生命周期钩子

```typescript
interface McpToolPlugin {
  name: string;
  version: string;
  register(server: Server): void;
  onBeforeCall?(context: ToolContext): Promise<void>;
  onAfterCall?(result: ToolResult): Promise<void>;
}
```

### 2. 性能优化

#### 2.1 缓存机制
**问题**: 频繁调用后端 API 获取静态数据

**建议**:
- 实现 Redis 缓存层
- 缓存应用信息、模块列表、文件树清单
- 设置合理的过期时间

```typescript
class CachedLocodeClient {
  private cache = new Map<string, { value: unknown; expiresAt: number }>();
  
  async request<T>(key: string, fn: () => Promise<T>, ttl = 60000): Promise<T> {
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T;
    }
    const value = await fn();
    this.cache.set(key, { value, expiresAt: Date.now() + ttl });
    return value;
  }
}
```

#### 2.2 批量操作优化
**问题**: 多个工件提交时逐个处理，效率低

**建议**:
- 实现批量 API 端点
- 使用 Promise.all 并行处理
- 添加进度报告

#### 2.3 分页优化
**问题**: `fetchAllRows` 使用固定循环次数

**建议**:
- 实现真正的流式分页
- 支持游标分页
- 添加取消机制

### 3. 错误处理和恢复

#### 3.1 统一错误处理
**问题**: 错误处理分散，缺乏统一的错误类型

**建议**:
```typescript
class LocodeMcpError extends Error {
  constructor(
    public code: string,
    public retryable: boolean,
    message: string,
    public cause?: Error
  ) {
    super(message);
  }
}

// 错误码定义
enum ErrorCodes {
  NETWORK_ERROR = 'NETWORK_ERROR',
  AUTH_ERROR = 'AUTH_ERROR',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  CONFLICT_ERROR = 'CONFLICT_ERROR',
}
```

#### 3.2 重试机制
**建议**:
- 实现指数退避重试
- 支持幂等操作自动重试
- 记录重试历史

#### 3.3 事务回滚
**问题**: 批量操作失败时无法回滚

**建议**:
- 实现两阶段提交
- 提供回滚接口
- 记录操作日志

### 4. 安全性增强

#### 4.1 Token 管理
**问题**: Token 存储在环境变量中，容易泄露

**建议**:
- 支持动态 Token 刷新
- 实现加密存储
- 添加 Token 过期检测

#### 4.2 权限验证
**问题**: 缺乏细粒度权限控制

**建议**:
- 实现操作级权限检查
- 添加资源访问审计
- 支持权限范围限制

#### 4.3 输入验证
**问题**: 部分输入验证不够严格

**建议**:
- 使用 Schema 验证库 (如 Zod)
- 限制输入大小
- 过滤危险字符

### 5. 可观测性

#### 5.1 结构化日志
**问题**: 日志格式不统一

**建议**:
```typescript
interface StructuredLog {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  component: string;
  operation: string;
  correlationId: string;
  data: Record<string, unknown>;
  error?: Error;
}
```

#### 5.2 指标收集
**建议**:
- 工具调用次数和延迟
- 错误率统计
- 资源使用监控

#### 5.3 分布式追踪
**建议**:
- 实现请求追踪 ID
- 记录完整的调用链
- 支持跨服务追踪

### 6. 用户体验

#### 6.1 进度反馈
**问题**: 长时间操作无进度提示

**建议**:
- 实现进度回调机制
- 支持进度百分比显示
- 提供取消操作

#### 6.2 错误信息优化
**问题**: 错误消息不够友好

**建议**:
- 提供中文错误消息
- 添加错误解决建议
- 包含相关文档链接

#### 6.3 配置验证
**问题**: 配置错误时启动失败不明确

**建议**:
- 实现配置验证器
- 提供配置修复建议
- 添加配置测试工具

### 7. 测试覆盖

#### 7.1 单元测试
**建议**:
- 提高测试覆盖率（目标 > 80%）
- 添加边界条件测试
- 模拟外部依赖

#### 7.2 集成测试
**建议**:
- 使用测试后端环境
- 测试端到端流程
- 验证错误场景

#### 7.3 性能测试
**建议**:
- 基准测试
- 压力测试
- 内存泄漏检测

### 8. 文档改进

#### 8.1 API 文档
**建议**:
- 为每个工具提供详细文档
- 添加使用示例
- 说明参数和返回值

#### 8.2 架构文档
**建议**:
- 绘制架构图
- 说明数据流向
- 记录设计决策

#### 8.3 迁移指南
**建议**:
- 提供版本升级指南
- 记录破坏性变更
- 提供迁移工具

### 9. 扩展性设计

#### 9.1 工具扩展
**建议**:
```typescript
interface ToolRegistry {
  register(tool: McpToolDefinition): void;
  unregister(name: string): void;
  get(name: string): McpToolDefinition | undefined;
  list(): McpToolDefinition[];
}
```

#### 9.2 后端适配器
**建议**:
- 定义后端接口规范
- 支持多后端实现
- 提供适配器模板

#### 9.3 事件系统
**建议**:
```typescript
interface EventBus {
  on(event: string, handler: Function): void;
  off(event: string, handler: Function): void;
  emit(event: string, data: unknown): void;
}

// 事件类型
const EVENTS = {
  ARTIFACT_COMMITTED: 'artifact:committed',
  FILE_TREE_CHANGED: 'filetree:changed',
  CONNECTION_ESTABLISHED: 'connection:established',
};
```

### 10. 兼容性改进

#### 10.1 MCP 协议版本
**建议**:
- 支持多个 MCP 版本
- 实现版本协商
- 处理版本差异

#### 10.2 平台兼容性
**建议**:
- 测试多平台支持 (Windows/Linux/macOS)
- 处理路径差异
- 适配终端特性

## 优先级建议

### 高优先级
1. **分离 artifactService.ts** - 提高代码可维护性
2. **添加统一错误处理** - 提高系统稳定性
3. **实现缓存机制** - 显著提升性能
4. **优化批量操作** - 提高用户体验
5. **增强安全性** - Token 管理和权限验证

### 中优先级
6. **结构化日志和指标** - 提高可观测性
7. **完善测试覆盖** - 保证代码质量
8. **改进错误消息** - 提升用户体验
9. **实现重试机制** - 提高可靠性
10. **扩展文档** - 降低使用门槛

### 低优先级
11. **插件架构** - 支持未来扩展
12. **事件系统** - 解耦组件
13. **进度反馈** - 改善长操作体验
14. **性能测试** - 建立性能基线

## 总结

Locode MCP 服务是一个功能完整、设计合理的中间层系统，成功实现了外部 AI 工具与 Locode 后端的连接。主要优势包括：

1. **完整的工具覆盖** - 23 个工具覆盖了所有核心场景
2. **清晰的分层设计** - 服务器、服务、工具、客户端各司其职
3. **良好的暂存机制** - 支持预验证和确认后提交
4. **实时状态同步** - WebSocket 状态推送
5. **灵活的配置** - 支持多种 AI 工具客户端

主要改进方向：
1. **代码组织** - 降低单文件复杂度
2. **性能优化** - 添加缓存和批量处理
3. **错误处理** - 统一错误类型和重试机制
4. **安全性** - 增强权限和 Token 管理
5. **可观测性** - 结构化日志和指标收集
6. **扩展性** - 插件架构和事件系统

建议按优先级逐步实施改进，确保每个改进都有明确的测试验证和文档更新。
