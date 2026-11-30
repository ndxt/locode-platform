# 制定研发计划与委托 ShenBi（SOP）

在 Locode AI 版开发应用时，可以用一份普通 Markdown 计划写下目标、分工和完成条件，约定何时审核、测试和更新进度。SOP 根据开发意向、规模、行业、熟悉度、风险和需求确定程度给出建议，开发者决定采用哪些步骤。[计划裁剪实践](Description/practices.md)

## 使用计划

1. **制定计划。** 在应用文件树创建或编辑研发计划（`docType=plan`）。同一应用可以有多份计划，正文可互相引用。计划结构按工作需要调整。[计划指导](../../../locode-www/skills/locode/references/sop-plan-guidance.md) · [模板](../../../locode-www/skills/locode/assets/plan-template.md)
2. **安排实施。** 开发者可以自行执行计划，也可以明确委托 ShenBi 开始实施。委托时说清目标、范围和需要人工确认的成果。ShenBi 在 IDE 打开期间沿原会话研发、审核和测试，按约定节点更新计划。各领域的写入、DDL 和发布仍按实际授权执行。[委托与权限合同](Description/contracts.md#指导与委托) · [资源、ER、接口、页面与工作流操作指南](../README.md)
3. **续接工作。** 刷新或中断后，由用户在原会话明确继续。ShenBi 沿用原身份、应用与会话历史，从下一项已委托工作接续。已发出但结果未知的操作须核查原回执。[连续执行和恢复](Description/contracts.md#连续执行和恢复)

## 平台维护与验证

维护计划与会话能力时，先读 [SOP 架构](Description/architecture.md)、[现行合同](Description/contracts.md) 和 [代码入口](Description/development.md)。文件身份与保存由 [应用工作区](../../application/README.md) 定义，会话与执行由 [ShenBi 开发助手](../../shenbi/README.md) 维护。

实施记录见 [第一期实施计划](process/01-sop-phase-one-plan.md)，回归与现场验证范围见 [验证记录](Description/testing.md)。[SOP 工作清单](backlog.md) 是该领域唯一的工作状态入口。TestOnt02 试点已结束，原始需求与已验证、未覆盖的业务场景分别见 [试点需求](process/pilot-project.md) 和 [试点记录](process/testont02-review-202610.md#testont02-试点问题与改进清单)。
