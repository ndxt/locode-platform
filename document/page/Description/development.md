# 页面开发步骤

所属领域：page。状态：当前开发规则。更新日期与代码核验：2026-10-21。
代码真源：[schema](../../../locode-www/packages/schema/README.md)、[engine](../../../locode-www/packages/engine/README.md)、[logic-flow](../../../locode-www/packages/editor-plugins/logic-flow/src)、[react-page](../../../locode-www/packages/editor-plugins/react-page/src)。

## 新增或调整组件

先确定page/mobile surface，在对应分域添加单组件契约并注册；检查属性类型/默认/事件/slots/children、条件与reset。给实际runtime resolver注册组件适配与特殊props转换，验证设计态和运行态，再补Setter/诊断与contract测试。契约字段全集留代码，文档仅解释独立业务语义。

移动物料原官网清单已被当前契约与display inventory取代。公开组件、内部loading/scroll-mask等辅助能力不能仅因源码目录存在就成为独立物料；若有新使用任务，按实际导出和runtime适配核定。

## 新增动作

同步修改schema/types/action.ts、contracts/action-contracts.ts与engine/runtime/action-executor.ts，并检查逻辑流结构化表单、subChains和AI摘要。默认模板必须与必填参数一致；同步异常、异步失败/取消、嵌套链和调试代次分别验证，不用仅镜像实现的断言替代行为。

事件快速绑定生成callMethod动作；复杂事件仍保留完整链。State/Method/params编辑同步结构化schema，引用补全和类型解析走共享registry/resolver，不能在Setter或Gateway复制一套类型语言。

## 页面交付

1. 明确身份、moduleId、参数/默认值、数据源和授权业务入口。
2. 使用合适surface与实际合同构建查询、列表、表单/弹窗和状态反馈；共享布局不要逐页复制。
3. 验证设计态无业务副作用，运行态事件、加载/错误/空状态、Model引用和导航符合业务。
4. 保存后独立回读原生草稿身份/正文；按授权发布后再读正式定义与入口，保存回执不能替代发布验收。
5. 真实表/字段未接入的示例接口单独标注；结构或sandbox测试不得冒充业务数据验证。

React页修改走react-page compiler/runtime/host modules和shell/locode/react-page-draft，不把TSX转为虚构PageSchema。发布、回收、恢复和workspace版本入口见 [application](../../application/README.md)。

业务 Modal/Drawer 默认通过取消、关闭按钮或右上角 X 关闭，避免误点遮罩或按 Esc 丢失表单输入；使用组件现有属性，不改变运行时默认值。生成规则及例外约定见 [页面 Skill](../../../locode-www/skills/locode-page/SKILL.md)，提交成功后的既有关闭动作保留。
