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

研发框架/方案/计划请求先使用 locode 与可裁剪 SOP 指导，专业内容按需使用领域 Skill；仅规划不自动实施或发布。普通 plan 可有多份、正文可选关联。Browser 新建保留 `mcp__locode_plan_host__create_plan(path,source,expectedAbsent:true)` 与实际 ID/type/原生保存读回；已创建但保存待确认时查同一原操作，不重复创建或改型。

已有计划用普通 Read/Edit/VFS 保存和原生 file_read 读回，外部客户端走当前 Markdown 工件通道。章节、任务/核对编号均不是执行格式，不把计划解析为强制验收源，不绑定会话、不自动写机器进度区。

开发者可自己执行，也可明确委托 ShenBi 开发、审核、测试并维护进度。委托后沿原 session 连续处理依赖就绪工作，专业工件仍按上节原生保存/读回及实际校验；普通进度与技术持久化不停止运行，不按小批数或诊断次数停轮。进度只在约定节点作为普通文档任务更新，不要求工件成功后自动二次保存计划；计划写失败不重做已保存成果。

会话、内部 BatchProgress、实际验收、权限与 CAS 保留。人工变更按当前指令和受影响工作重读核对，不以任务摘要变化阻断会话。刷新/中断后由用户继续原身份/引擎/session，只核下一任务与未知原回执；无全量继续前扫描、清账本或未知重放。关闭页面后台续跑不在需求中。完整当前边界见 [SOP 合同](../../sop/Description/contracts.md)，历史业务/恢复覆盖见 [backlog](../backlog.md)。

## API create/edit 的写前合同

typed API writer 工单固定 create/edit、目标 ID/名称/module、HTTP method/route、完整请求响应描述。工单 `contract.parameters` 必须映射原生 `extProps.params`，不能写成不存在的 `extProps.parameters`；Swagger 文档与正式 MCP 入出参合同分别维护。

API、普通文档和模块等原生32字符列的身份先去首尾空白，再检查最长32字符；不要求UUID32、十六进制、恰好22位或其他固定格式。查重、scope定位、保存与读回使用同一规范化值。缺失身份沿创建路径分配，常规生成使用既有短ID策略；生成长度与接收上限分开。新副本同步其API根ID或流程根ID/flowCode，原备份与既有身份保留，不截短旧ID。操作/事务身份独立；较长业务代码、图节点和业务JSON字段按各自合同处理。

专用 writer 保留真实目标身份、工单输入输出、原生依赖基线和原子 CAS，提交结果附共享 validator 的 diagnostics，按需修复。诊断继续 advisory，不以固定 validate/diff 成功戳或三次提交额度控制交付；有 accepted 提交且实际文件仍是该版只证明局部交付，实际运行及业务结果另验。

I06 纯 builder 只为已审 create 工单生成 authoring-only 身份/请求响应骨架，固定对象请求根；未确认根标记 requestBodyRoot 待确认。start/end 不预连通，end 不伪造输出；模型补业务图与显式结果选择。edit 保留原完整图，不注入 create 骨架。骨架成功不证明 API 语义、保存或发布。

真实新建缺席仅认 draft GET 的明确404（包括 HTTP200/业务404）；401/403/500不能当对象缺席或空 base，edit 缺席拒绝。I06 控制器修复采用原 i18n/响应合同，不放宽已有/回收草稿授权。

## 其它工件与输入合同

页面字段/组件/NamePath、ActionChain/参数初始化查[页面](../../page/README.md)。I01 无搜索字段模板不引用不存在 Form，有搜索字段时重置/查询/分页保持。表、API、Flow、菜单标识接受当前实际语法，不靠12位/8位版本兼容分支；文档身份与图节点不同。

API 局改保留完整 extProps，包括正式 params/requestBody/responses/effect、自定义字段、异常/日志设置与事务策略；顶层默认/调试参数不覆盖描述数组。页面 params 与 paramsSchema 分别随结构/定义保存，发布/归档/运行合并；React source 改写也必须保留参数元数据。

菜单、角色菜单/API/data-scope 是不同交付物。应用内用户的业务403不能按空页或 HTTP200误记成功；开发 PAT 与浏览器 LoginInfo 不可互相伪造。物理 DDL/DML、全局 sync、发布和业务流转不由“保存文档”授权自动推导。

## 诊断和扩展

I03 统一基础诊断给稳定错误码/字段路径，总数与截断状态明确，沿用脱敏与专用规则。I05 moduleId 精确筛选与 query/fileType 作交集、分页计数正确；搜索不是写授权。领域合同真源分别归 resource/dde/page/workflow，不再从 document/shenbi/templates 打包或加载。

API 专用 profile 仍显式 pilot；默认3并发/一层嵌套，不把child完成、父代理“保存成功”或结构成功升级为全部目标交付。[评测](evaluation.md)保留失败分母和同质量收益限制。
