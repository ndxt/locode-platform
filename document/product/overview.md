# 乐扣平台介绍

所属领域：product。状态：当前介绍；客户故事和展示数字需单独核验。更新日期与代码核验：2026-10-14。
实现入口：[总体架构](../platform/Description/architecture.md)、[ShenBi](../shenbi/README.md)、[业务助手](../business-assistant/README.md)。

乐扣将低代码设计器、AI辅助研发和应用运行底座组合在同一平台。页面、Gateway API、数据库设计和工作流用结构化工件描述，AI按合同生成，人可以继续在对应设计器中编辑、校验和发布；特定页面同时支持React代码模式。

平台的底层能力包括租户/用户/机构/角色、资源与元数据、页面运行、接口编排、工作流、共享会话与文件等。资源绑定、应用角色、数据范围和具体业务权限分层维护。业务系统共享平台不等于自动拥有跨应用数据权。

ShenBi面向开发任务，结合上下文、Skills与工具生成工件并处理回读/验证；应用内业务助手面向已授权业务能力、导航、查询、补参和办理。两类助手的执行主体、数据权限与验收范围不同，不能因一类通过就宣称另一类全场景可用。

## 研发路径

需求与现有材料→领域模型/资源核定→数据库、接口、页面和流程工件→静态校验与适用沙箱→人工及真实业务验收→原生版本/发布。平台管理工件与版本，具体自动部署环境、完整数据中台产品、SOP过程执行、全部行业交付仍要按各领域现状核定，不能由演示大纲推定已完成。

平台公司与研发历史材料描述长期政企信息化、通用框架和低代码积累，属于产品背景。客户案例、数据库/操作系统兼容性、效率、人力及合规结论应注明实际版本、环境、范围和证据；本轮仓库核验不验证外部客户运营成果。

## 当前能力的检索

| 内容 | 权威说明 |
| --- | --- |
| 认证和资源授权 | [system](../system/README.md)、[resource](../resource/README.md) |
| 页面/接口/流程/ER | [page](../page/README.md)、[dde](../dde/README.md)、[workflow](../workflow/README.md)、resource |
| 应用、workspace与版本 | [application](../application/README.md) |
| 开发Agent与外部MCP | [shenbi](../shenbi/README.md)、[mcp](../mcp/README.md) |
| 业务问答/补参/办理与会话 | [business-assistant](../business-assistant/README.md)、[im](../im/README.md) |
| 本体与研发过程候选 | [ontology](../ontology/README.md)、[sop](../sop/README.md) |

算子数字以 [manifest](../../locode-www/packages/schema/contracts/gateway/operator-manifest.json)生成结果为准，组件与工具按当前代码分母核定，不从旧PPT复制。审批示例的页面生成和真实数据源接入状态见 [page样例](../page/examples/approval-sample.md)。
