# Spring AI Alibaba Agent Framework 使用指南

本文档整理了 Spring AI Alibaba Agent Framework 的核心概念和使用方法,用于指导 locode-ai-support 模块构建低代码平台的业务逻辑编排 Agent。

## 项目概述

Spring AI Alibaba Agent Framework 是阿里云推出的企业级智能助手框架,专为 Java 开发者设计,用于构建单智能体、多智能体以及复杂的工作流编排应用。

### 核心特性

1. **Code-as-Action 范式**
   - Agent 通过生成和执行代码来完成任务,而不仅仅依赖预定义的工具
   - 基于 GraalVM 多语言沙箱的安全代码执行环境
   - 支持资源隔离,确保 AI 生成代码的安全运行

2. **ReAct (Reasoning + Acting) 模式**
   - 结合推理与行动的智能体开发模式
   - Agent 进行任务推理、工具使用决策和工具调用
   - 迭代执行推理和工具调用,直至问题解决

3. **工具调用能力**
   - 支持 MCP (Multi-Component Pipeline) 协议
   - 支持 HTTP API (OpenAPI) 等多种协议
   - 可灵活组合多个工具构建复杂业务工作流

4. **智能问答**
   - 支持多数据源统一检索架构
   - 提供准确、可追溯的答案

5. **主动服务**
   - 支持定时任务
   - 延迟执行
   - 事件回调

6. **动态 Prompt 构建器**
   - 根据场景和评估结果动态注入上下文
   - 自动积累成功经验
   - 持续改进性能

7. **多渠道交付**
   - 内置 IDE 回复
   - 可扩展到钉钉、飞书、企业微信、Webhook 等平台

## 框架生态

Spring AI Alibaba 生态系统包含以下核心组件:

### 1. Spring AI Alibaba Agent Framework
- 多智能体框架的核心
- 整合上下文工程和人机交互最佳实践
- 使用 Spring AI 集成大语言模型
- 使用 Graph 作为运行时

### 2. Spring AI Alibaba Graph
- Agent Framework 的底层运行时
- 提供持久化、工作流编排、流式处理能力
- 支持长时间运行、有状态的 Agent
- 允许更灵活的多智能体工作流

### 3. Spring AI Alibaba Admin
- 一站式平台
- 支持可视化 Agent 开发
- 提供可观测性、评估和 MCP 管理
- 集成 Dify 等低代码平台,支持 DSL 迁移

### 4. Spring AI Alibaba Studio
- 嵌入式 UI
- 用于可视化和调试 Agent

## 内置工作流模式

框架提供了多种预构建的工作流模式,支持复杂的流程控制:

### 1. SequentialAgent (顺序智能体)
- 按顺序执行多个 Agent
- 适用于有明确先后顺序的任务链

### 2. ParallelAgent (并行智能体)
- 并行执行多个 Agent
- 适用于可以同时进行的独立任务

### 3. RoutingAgent (路由智能体)
- 根据条件选择执行路径
- 适用于需要决策分支的场景

### 4. LoopAgent (循环智能体)
- 重复执行特定 Agent 直到满足条件
- 适用于迭代优化场景

### 5. SupervisorAgent (监督智能体)
- 协调和监督其他 Agent 的执行
- 适用于复杂的多智能体协作场景

## 核心概念

### Agent 定义
Agent 是将大语言模型与工具相结合的自动化系统,能够:
- 进行任务推理
- 决策工具使用
- 调用工具执行
- 迭代处理直至解决问题

### 上下文工程
- 自动化的上下文管理
- 动态注入相关经验和知识
- 根据场景优化 Prompt

### 人机协作
- 支持人工介入和审批
- 提供人机交互接口
- 确保关键决策的可控性

## 快速开始

### Maven 依赖配置

```xml
<dependency>
    <groupId>com.alibaba.cloud.ai</groupId>
    <artifactId>spring-ai-alibaba-agent-framework</artifactId>
    <version>${spring-ai-alibaba-agent.version}</version>
</dependency>

<dependency>
    <groupId>com.alibaba.cloud.ai</groupId>
    <artifactId>spring-ai-alibaba-starter-dashscope</artifactId>
    <version>${spring-ai-alibaba.version}</version>
</dependency>
```

### 配置 DashScope API Key

在 `application.yml` 中配置:

```yaml
spring:
  ai:
    dashscope:
      api-key: ${AI_DASHSCOPE_API_KEY}
```

或通过环境变量设置:
```bash
export AI_DASHSCOPE_API_KEY=your_api_key_here
```

### 基本用法示例

```java
// 创建一个简单的 Agent (通常少于 10 行代码)
@Component
public class SimpleAgent {

    @Autowired
    private ChatClient chatClient;

    public String process(String userInput) {
        return chatClient.prompt()
            .user(userInput)
            .call()
            .content();
    }
}
```

### 使用工具的 Agent

```java
@Component
public class ToolEnabledAgent {

    @Autowired
    private ChatClient chatClient;

    public String processWithTools(String userInput) {
        return chatClient.prompt()
            .user(userInput)
            .functions("weatherTool", "searchTool") // 注册工具
            .call()
            .content();
    }

    // 定义工具函数
    @Bean
    public Function<WeatherRequest, WeatherResponse> weatherTool() {
        return request -> {
            // 实现天气查询逻辑
            return new WeatherResponse();
        };
    }
}
```

## 在 LoCode 平台中的应用场景

### 1. 业务逻辑编排 Agent
使用 Agent Framework 构建动态业务流程编排能力:
- 根据业务需求自动生成执行代码
- 调用 DDE (动态数据引擎) 的 API
- 编排多个业务操作步骤

### 2. 低代码辅助开发 Agent
利用 Agent 帮助用户进行低代码开发:
- 理解用户的业务需求描述
- 自动生成页面配置
- 生成数据模型和业务规则

### 3. 智能运维 Agent
构建平台运维支持能力:
- 监控应用运行状态
- 自动诊断和修复问题
- 提供运维建议

### 4. 多智能体协作
使用工作流模式编排复杂任务:
- 需求分析 Agent → 设计 Agent → 代码生成 Agent → 测试 Agent
- 使用 SequentialAgent 串联整个开发流程
- 使用 SupervisorAgent 协调各个环节

## 安全和沙箱机制

### GraalVM 沙箱
- AI 生成的代码在隔离环境中运行
- 资源访问受限
- 防止恶意代码执行

### 最佳实践
1. 对敏感操作进行人工审批
2. 限制 Agent 的权限范围
3. 记录和审计所有 Agent 操作
4. 定期评估 Agent 性能和安全性

## 评估和优化

### 多维度评估
- 任务完成度
- 响应准确性
- 执行效率
- 用户满意度

### 经验学习机制
- 自动记录成功案例
- 提取成功模式
- 应用到后续任务
- 持续提升性能

## 参考资源

### 官方文档
- 官方网站: https://java2ai.com/
- GitHub 仓库: https://github.com/alibaba/spring-ai-alibaba
- Agent Framework: https://github.com/spring-ai-alibaba/AssistantAgent

### 社区资源
- Spring AI Alibaba 文档中心
- Agent Framework 教程
- 快速入门指南
- Graph API 深度指南

## 开发建议

### 对于 LoCode 平台集成

1. **模块化设计**
   - 将不同类型的 Agent 分别实现
   - 使用接口定义统一的 Agent 交互协议
   - 支持 Agent 的热插拔

2. **与现有架构集成**
   - Agent 可以调用现有的 Service 层接口
   - 通过 DDE 引擎执行数据操作
   - 利用 Workflow 引擎进行流程控制

3. **用户体验优化**
   - 提供可视化的 Agent 配置界面
   - 实时展示 Agent 的推理和执行过程
   - 支持用户干预和调整

4. **性能和成本考虑**
   - 合理使用缓存减少 LLM 调用
   - 优化 Prompt 以提高响应质量
   - 监控 Agent 的资源消耗

## 版本信息

当前使用版本:
- spring-ai-alibaba-agent-framework: ${spring-ai-alibaba-agent.version}
- spring-ai-alibaba-starter-dashscope: ${spring-ai-alibaba.version}

## 更新日志

- 2026-01-20: 初始文档创建,整理 Agent Framework 核心概念和使用方法
