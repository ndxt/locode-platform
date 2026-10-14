# Agent工具治理与能力边界

| 能力线 | 传输/执行 | 文档真源 |
| --- | --- | --- |
| 外部开发locode-mcp | 独立Node stdio，HTTP调用Java | [mcp](../../mcp/README.md) |
| 浏览器开发Runtime | 编辑器host/RuntimeTool，复用工件协议 | [shenbi](../../shenbi/README.md) |
| DDE工具发现 | /dde/meta/mcp-tools HTTP动态元数据，基于已发布API与用户范围 | [dde](../../dde/README.md) |
| 应用业务助手 | AgentBubble/Node编排，Java授权与业务执行 | [business-assistant](../../business-assistant/README.md) |

工具名、请求/返回Schema、能力可用性、只读/暂存/提交/发布语义以当前代码metadata和合同为准，文档不维护过时硬编码数量或application-map工具全集。DDE算子四源清单位于schema/contracts/gateway代码目录，与工具注册数量是不同分母。

开发工具只覆盖开发助手；业务API可发现不等于外部MCP暴露业务助手产品。业务工具目录由当前用户/应用动态重建，浏览器缓存不成为服务端授权或独立项目文件目录。现有Skill真源在locode-www/skills，打包/安装通过正规分发流程，不复制另一份文档运行资源。

跨入口合同包括身份/作用域、来源/版本、读写分类、显式目标、差异/确认、回执恢复、可审计错误及能力发现。平台只汇总共同要求，各协议与实现策略由所属领域维护。

未来工具授权登记、统一审计/证据归集与可演进治理属于条件建设，不把旧方案中T阶段任务当作当前平台缺陷或无条件自动续开发。B01–B15必要范围与strict历史全场景、本机/公司样例、npm分发和部署均分开记录。
