# Locode AI 版平台介绍

所属领域：product。状态：当前介绍；客户故事和展示数字需单独核验。更新日期与代码核验：2026-10-14。
实现入口：[总体架构](../platform/Description/architecture.md)、[ShenBi](../shenbi/README.md)、[业务助手](../business-assistant/README.md)。

Locode AI 版（乐扣，内部代号 ShenBi）将低代码设计器、AI 辅助研发和应用运行底座组合在同一平台。页面、Gateway API、数据库设计和工作流都有结构化描述。开发助手可以按各领域契约生成或修改草稿，开发者在对应设计器中编辑、校验和发布。页面也支持 React 代码模式。

平台的底层能力包括租户/用户/机构/角色、资源与元数据、页面运行、接口编排、工作流、共享会话与文件等。资源绑定、应用角色、数据范围和具体业务权限分层维护。业务系统共享平台不等于自动拥有跨应用数据权。

编辑器中的 ShenBi 开发助手结合应用上下文、Skills 和工具处理研发任务，例如修改接口后回读草稿并校验。应用内的业务助手面向业务用户，例如查找已发布的页面、查询数据或补齐参数办理待办。具体操作受用户在应用中的权限约束。

## 研发路径

开发者从需求和已有材料出发，核对可用的数据与服务，再按需设计表、接口、页面和流程。工件经各自的检查，结合适用的沙箱和实际业务验收，按领域规则发布。具体操作见[使用与研发任务指南](../app-development/README.md)。

需要梳理业务对象和动作时，可用本体模型向开发助手补充结构化需求。需要安排多人或多步研发时，可参考 SOP 编写普通 Markdown 计划，由开发者自行执行或明确委托开发助手继续。两种做法均可按项目需要选用。[业务本体](../ontology/README.md) · [研发计划与 SOP](../app-development/sop/README.md)

平台公司与研发历史材料描述长期政企信息化、通用框架和低代码积累，属于产品背景。客户案例、数据库/操作系统兼容性、效率、人力及合规结论应注明实际版本、环境、范围和证据；本轮仓库核验不验证外部客户运营成果。

## 当前能力的检索

| 内容 | 权威说明 |
| --- | --- |
| 认证和资源授权 | [system](../system/README.md)、[resource](../resource/README.md) |
| 页面/接口/流程/ER | [页面](../page/README.md)、[接口编排](../dde/README.md)、[工作流](../workflow/README.md)、[数据资源](../resource/README.md) |
| 应用、workspace与版本 | [application](../application/README.md) |
| 开发Agent与外部MCP | [shenbi](../shenbi/README.md)、[mcp](../mcp/README.md) |
| 业务问答/补参/办理与会话 | [business-assistant](../business-assistant/README.md)、[im](../im/README.md) |

算子数字以 [manifest](../../locode-www/packages/schema/contracts/gateway/operator-manifest.json)生成结果为准，组件与工具按当前代码分母核定，不从旧PPT复制。审批示例的页面生成和真实数据源接入状态见 [page样例](../page/examples/approval-sample.md)。

规格驱动开发（SDD）在平台内仍处于研究阶段。方法与实施设想见[研发方法](../methods/README.md)，其他尚未实现的功能见[未实现能力索引](../unimplemented.md)。
