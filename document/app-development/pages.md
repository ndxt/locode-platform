# 开发查询、表单和移动页面

所属指南：应用研发。状态：当前指南。更新日期与代码核验：2026-10-14。
规范：[page](../page/README.md)。代码真源：[PageSchema](../../locode-www/packages/schema/types/page.ts)、[组件合同](../../locode-www/packages/schema/contracts)。

## 从任务到页面

1. 明确页面入口、moduleId、参数/默认值、主体权限、要调用的正式业务接口以及读写范围。
2. 选择page/mobile surface，使用实际已注册的组件、事件和slots。查询区用Container.variant=query复用统一布局；不要逐页复制公共默认样式。
3. 设置state/params与ContextValueSchema，再定义methods和ActionChain。paramsSchema是参数名到类型映射，required为boolean；动态数据和表达式必须指向真实上下文。
4. 查询链准备过滤/分页参数→调用Gateway→保存返回值/分页→呈现加载、错误、空状态。保存/审批链先validate，必要时confirm，再调用有权业务接口并处理真实回执。
5. 弹层以dialogs与modal/drawer动作关联，Form.Item必填/rules和权限受控附件按当前合同配置。Model引用子页应防循环，子方法用callModuleMethod。
6. 在设计态检查布局，在运行态检查生命周期、数据源、事件和导航；独立回读草稿，授权发布后再验证正式入口。

MethodBindInput快速选择页面方法，复杂事件可继续编辑完整动作链。页面ActionChain不是独立工作流定义；业务流程启动/提交需使用current workflow集成合同。

移动页使用mobile契约与真实antd-mobile resolver，检查小屏、返回时缓存/刷新和navigate.result。React/TSX页使用react-page插件的模块编译与宿主能力，不能将React源代码放PageSchema.body。

移动表单需要上传文件时，可从录入组件中选择 FileUpload，核对上传返回的文件 ID 是否回填到表单值。上传、下载与文件路径各有合同。[移动 FileUpload 指南](../../locode-www/skills/locode-mobile/references/components/data-entry/file-upload.md) · [文件合同](../file/Description/contracts.md)

业务验收至少包含：正确主体与无权反例、真实接口数据、过滤/分页、校验失败、服务失败、空结果、重复提交控制、导航/弹层退出和保存回读。结构/sandbox通过但接口仍返回demo数据时，记录真实数据源待接入；不要把 [审批样例](../page/examples/approval-sample.md)的旧结构通过数当作业务完成。
