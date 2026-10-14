# 开发工具、提交与认证合同

所属领域：mcp。状态：当前合同。更新/代码核验：2026-10-14，基线 `b9177d40d`。唯一Schema：[toolDefinitions](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts)及[包README](../../../locode-www/vendor/claude-lib/packages/locode-mcp/README.md)。

## 请求与结果

工具名、必填字段、最大值、effects和应用无关范围均取当前注册表，不从旧文档简称拼调用。CallTool按声明Schema校验后才进入handler；诊断给稳定错误码/字段路径、问题总数、截断标识与输入指纹，实际值沿用脱敏规则。

工具返回协议content/structuredContent及isError，内部HTTP还须核原生业务code；HTTP200可能是403/404/500业务错误。读失败/无权/未知与真实空结果分开；新建draft仅明确404认缺席，500/nullpointer不转成空base。读取完整内容、摘要、分页和LF/原字节hash分别声明。

file_search的moduleId精确筛选与query/fileType求交集，实际分页计数一致；搜索成功不授予写权限。DB resource/schema/table/design/metadata身份不能互换，Long使用精确表示，不用JavaScript数值舍入后的ID执行。

## 生命周期

validate/diff用于正式候选及已选当前基线；stage只暂存审核范围，commit采用原生workspace/generation/CAS/稳定ID，返回实际状态、revision/identity和published事实。保存不自动发布，局部编辑保持无关内容与完整extProps/paramsSchema。

未知写入：首次POST前保存workspaceCommitPending。重建/再次调用仅GET原operation，核applicationId/operationId/transactionId；matched committed才收束，缺席/错配/403/暂时失败保持unknown且不POST。完成stage重放原回执；不能新stage/新ID/重跑业务补证。具体编排见[ShenBi契约](../../shenbi/Description/contracts.md)。

菜单与角色权限分开：menu_commit不证明角色/API/data scope授权；原生权限快照、fingerprint、generation、CAS与未知回执恢复共同验证。不沿用早期深度级联非事务风险作为当前事实，现实现已替换。发布精确绑定当前合同/摘要，草稿/正式/物理执行状态分别表达。

工具只读或写性质由合同决定，不以GET、名字或模型自报猜测。物理发布、元数据同步、数据写入、业务运行有各自明确授权/confirmWrite/Skill准入；同步元数据不是只读检查。

## Skills与API骨架

当前会话先读取需要的Locode/领域Skills，具体工具准入由共享service落实；schema/resources不是授权。浏览器`skill://`、stdio`locode://skills/`和skill_read消费同一bundle，省略reference分类导致404时按当前准确URI重新读，不恢复旧路径。

api skeleton接受已审create work_order，独立核应用/模块/workspace generation、目标缺席和依赖身份版本；Browser/stdio共用builder。输出nativeContextHash/workOrderHash/skeletonDigest和observed scope，authoringOnly=true/nativeSaved=false/businessLogic=pending。edit拒绝；骨架不读本地工作稿、不保存/stage/发布/执行业务，后续补图再validate/diff/stage。

progress review选择1–3目标及完整已登记requirement/dependency/reference闭包（至多100，超限拒绝不截断），给原生身份/版本/完整内容摘要和checks；不是再次返回全部正文。没有真实acceptancePlan不能把verification结果升格计划acceptance。

## 认证和配置

公开包doctor/serve是安装与诊断真源。LOCODE_AUTH_MODE为显式session或bearer；session使用x-auth-token，bearer使用Authorization，不能失败后静默降级。LOCODE_BASE_URL、LOCODE_API_PREFIX、LOCODE_AUTH_TOKEN及application/租户上下文按当前工厂与doctor校验。权限最终来自Java认证主体和应用/资源检查，不由客户端填写用户名/role或ToolSearch授予。

状态上报可配置LOCODE_MCP_STATUS_URL/TOKEN/SCOPE与CLIENT_NAME；它不改变工具认证。localFiles大文件模式使用显式LOCODE_MCP_LOCAL_ARTIFACT_ROOT，防路径逃逸/符号链接/大小越界，与artifacts的选择按tool Schema；状态scope、auth token和本地根不写文档实际值。

原P1后端metadata/结构校验提案已经进入DDE/Flow/资源合同和工具，不再把全部旧未实施列表当新待办；剩余候选以[backlog](../backlog.md)核定。
