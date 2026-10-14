# 开发工件的生成与修改链路

所属领域：shenbi。状态：当前编排规则。更新日期/代码核验：2026-10-14；基线 `b9177d40d`。真源：[Locode Skills](../../../locode-www/skills/AGENTS.md)、[共用工件服务](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts)。工具合同在[MCP](../../mcp/Description/contracts.md)。

## 当前流程

1. 读取真实需求、应用、模块和选定目标；必要时创建模块并独立回读，不把文件夹当模块或权限。
2. 新建分配稳定 ID 并验证明确缺席；修改完整读取原图/正文、身份、版本和现有人工内容。
3. 按领域 Skills 生成候选，使用当前 Schema、节点 contract 与绑定资源。
4. 正式 validate/diff、核对完整输入输出及无关范围；未解决候选不得写成已交付。
5. 使用原生 stage/commit，保存后独立读取真实正文、版本与回执；unknown 走原操作只读恢复。
6. 发布是独立受权操作，按实际领域摘要/版本/CAS 执行，回读正式内容。
7. 列举并验证保存测试/当前行为；静态、发布、运行与业务 acceptance 各记自己的范围。

需求→本体→工件是可选路径；无本体仍须支持基本生成。本体 inferred/计划 ID/source 字段不等于有权批准或下游已采用，要求真实绑定和来源版本。

## API create/edit 的写前合同

typed API writer 工单固定 create/edit、目标 ID/名称/module、HTTP method/route、完整请求响应描述。工单 `contract.parameters` 必须映射原生 `extProps.params`，不能写成不存在的 `extProps.parameters`；Swagger 文档与正式 MCP 入出参合同分别维护。

I02 复用正式静态 validator，在工单身份/合同核对之后、原子候选写入之前检查。非法候选零写入；旧稿、旧回执和原红测保持，新的未解决候选阻止交付。最终正式 validate/diff 仍必需。

I06 纯 builder 只为已审 create 工单生成 authoring-only 身份/请求响应骨架，固定对象请求根；未确认根标记 requestBodyRoot 待确认。start/end 不预连通，end 不伪造输出；模型补业务图与显式结果选择。edit 保留原完整图，不注入 create 骨架。骨架成功不证明 API 语义、保存或发布。

真实新建缺席仅认 draft GET 的明确404（包括 HTTP200/业务404）；401/403/500不能当对象缺席或空 base，edit 缺席拒绝。I06 控制器修复采用原 i18n/响应合同，不放宽已有/回收草稿授权。

## 其它工件与输入合同

页面字段/组件/NamePath、ActionChain/参数初始化查[页面](../../page/README.md)。I01 无搜索字段模板不引用不存在 Form，有搜索字段时重置/查询/分页保持。表、API、Flow、菜单标识接受当前实际语法，不靠12位/8位版本兼容分支；文档身份与图节点不同。

API 局改保留完整 extProps，包括正式 params/requestBody/responses/effect、自定义字段、异常/日志设置与事务策略；顶层默认/调试参数不覆盖描述数组。页面 params 与 paramsSchema 分别随结构/定义保存，发布/归档/运行合并；React source 改写也必须保留参数元数据。

菜单、角色菜单/API/data-scope 是不同交付物。应用内用户的业务403不能按空页或 HTTP200误记成功；开发 PAT 与浏览器 LoginInfo 不可互相伪造。物理 DDL/DML、全局 sync、发布和业务流转不由“保存文档”授权自动推导。

## 诊断和扩展

I03 统一基础诊断给稳定错误码/字段路径，总数与截断状态明确，沿用脱敏与专用规则。I05 moduleId 精确筛选与 query/fileType 作交集、分页计数正确；搜索不是写授权。领域合同真源分别归 resource/dde/page/workflow，不再从 document/shenbi/templates 打包或加载。

API 专用 profile 仍显式 pilot；默认3并发/一层嵌套，不把child完成、父代理“保存成功”或结构成功升级为全部目标交付。[评测](evaluation.md)保留失败分母和同质量收益限制。
