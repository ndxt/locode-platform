# 开发工件的生成与修改链路

所属领域：shenbi。状态：当前编排规则。更新日期/代码核验：2026-10-25 工作区；历史基线 `b9177d40d`。真源：[Locode Skills](../../../locode-www/skills/AGENTS.md)、[共用工件服务](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts)。工具合同在[MCP](../../mcp/Description/contracts.md)。

## 当前流程

1. 读取真实需求、应用、模块和选定目标；必要时创建模块并独立回读，不把文件夹当模块或权限。
2. 新建分配稳定 ID 并验证明确缺席；修改完整读取原图/正文、身份、版本和现有人工内容。
3. 按领域 Skills 生成候选，使用当前 Schema、节点 contract 与绑定资源。
4. 按任务需要使用 validate/diff 或原生问题报告核对实际缺陷；不要求固定工具序列，未验部分如实报告。
5. 按环境保存：普通 Browser Write/Edit 走现有 VFS 自动同步，依据对应版本的实际持久化状态及必要原生读回确认结果，不重复 stage/commit；外部 MCP 或真正未保存的 proposal 使用实际原生 stage/commit 通道，unknown 只恢复原操作。validate/diff 的调用记录不是保存证明或许可。
6. 发布是独立受权操作，按实际领域摘要/版本/CAS 执行，回读正式内容。
7. 列举并验证保存测试/当前行为；静态、发布、运行与业务 acceptance 各记自己的范围。

需求→本体→工件是可选路径；无本体仍须支持基本生成。本体 inferred/计划 ID/source 字段不等于有权批准或下游已采用，要求真实绑定和来源版本。

浏览器 Write/Edit 写入工作副本后由现有 VFS 自动同步；工具成功不等于原生保存成功。Write/Edit/Read 的 persistence 快照只投影宿主的同步状态、远端版本与当前文件操作；证据缺失、待处理或失败保持未确认。遇到未知结果只查原 operation，不另建 stage/commit 重放。正式独立读回与业务运行仍分别核验。

## 普通计划指导与连续工件开发

Browser 通过 `mcp__locode_plan_host__create_plan(path,source,expectedAbsent:true)` 建立指定类型的计划，保存后按实际 ID 和原生内容回读。已有计划使用普通 Read/Edit/VFS，外部客户端使用 Markdown 工件提交渠道。回执未确认时查原操作。有关委托条件、计划内容、进度更新和恢复，见 [SOP 合同](../../app-development/sop/Description/contracts.md)及 [IDE 开发会话的保存与恢复](contracts.md#ide-开发会话的保存与恢复)。

## API create/edit 的写前合同

typed API writer 工单固定 create/edit、目标 ID/名称/module、HTTP method/route、完整请求响应描述。工单 `contract.parameters` 必须映射原生 `extProps.params`，不能写成不存在的 `extProps.parameters`；Swagger 文档与正式 MCP 入出参合同分别维护。

API、普通文档和模块等原生32字符列的身份先去首尾空白，再检查最长32字符；不要求UUID32、十六进制、恰好22位或其他固定格式。查重、scope定位、保存与读回使用同一规范化值。缺失身份沿创建路径分配，常规生成使用既有短ID策略；生成长度与接收上限分开。新副本同步其API根ID或流程根ID/flowCode，原备份与既有身份保留，不截短旧ID。操作/事务身份独立；较长业务代码、图节点和业务JSON字段按各自合同处理。

专用 writer 保留真实目标身份、工单输入输出、原生依赖基线和原子 CAS，提交结果附共享 validator 的 diagnostics，按需修复。诊断继续 advisory，不以固定 validate/diff 成功戳或三次提交额度控制交付；有 accepted 提交且实际文件仍是该版只证明局部交付，实际运行及业务结果另验。

I06 纯 builder 只为已审 create 工单生成 authoring-only 身份/请求响应骨架，固定对象请求根；未确认根标记 requestBodyRoot 待确认。start/end 不预连通，end 不伪造输出；模型补业务图与显式结果选择。edit 保留原完整图，不注入 create 骨架。骨架成功不证明 API 语义、保存或发布。

真实新建缺席仅认 draft GET 的明确404（包括 HTTP200/业务404）；401/403/500不能当对象缺席或空 base，edit 缺席拒绝。I06 控制器修复采用原 i18n/响应合同，不放宽已有/回收草稿授权。

## 其它工件与输入合同

生成和修改页面时，根据真实控件及绑定接口声明可供调用方传入的筛选项、主键或预填字段。页面作者负责初始化、回显与首次只读查询。字段形状、静态选项引用和用例见[页面入参合同](../../page/Description/contracts.md#可带参打开的页面)，生成器的紧凑输入见[页面 Skill](../../../locode-www/skills/locode-page/references/page-patterns.md)。

API 局改保留原有 extProps、正式描述、事务及异常处理配置。页面修改同样需保留未涉及的入参元数据，包括 React 页的独立元数据。跨工件的草稿、发布和恢复规则由[工件生命周期](../../platform/Description/artifact-lifecycle.md)维护。

菜单、角色菜单/API/data-scope 是不同交付物。应用内用户的业务403不能按空页或 HTTP200误记成功；开发 PAT 与浏览器 LoginInfo 不可互相伪造。物理 DDL/DML、全局 sync、发布和业务流转不由“保存文档”授权自动推导。

## 诊断和扩展

I03 统一基础诊断给稳定错误码/字段路径，总数与截断状态明确，沿用脱敏与专用规则。I05 moduleId 精确筛选与 query/docType 作交集、分页计数正确；搜索不是写授权。领域合同真源分别归 resource/dde/page/workflow，不再从 document/shenbi/templates 打包或加载。

API 专用 profile 仍显式 pilot；默认3并发/一层嵌套，不把child完成、父代理“保存成功”或结构成功升级为全部目标交付。[评测](evaluation.md)保留失败分母和同质量收益限制。
