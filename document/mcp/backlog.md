# MCP 唯一遗留工作

更新/代码核验：2026-10-14，基线 `b9177d40d`。旧建议逐项对照当前实现，Ajv输入强校验、持久stage、全分页超限拒绝、菜单/权限原生CAS与逐工具许可已经实现，不重新列待办。

## M01 新修复的npm分发

已完成（2026-11-17）：用户授权 MCP / Skills 6.0.0 配套公开发布及本机升级。两包官方 tarball 与冻结成品完全一致，官方空缓存安装、stdio/PDF 与技能摘要复验通过；latest / next 均为 6.0.0，release.json 为 published。本机 Codex、Claude Code 配置及 Skills 已升级，认证环境保留，新进程只读查询通过。此前仅本地分发的决定已由本次授权替代。[完整验收记录](../../locode-www/packages/locode-mcp/VALIDATION-6.0.0.md)。

## M02 服务拆分和错误边界复核

类型/状态：候选重构/待定向审计。artifactService仍承担多种职责；旧`.catch(()=>[])`风险清单不是已证当前故障，不能以旧行号直接修复。原高风险目录/角色级联等描述已被后续原生合同取代。重开：具体维护瓶颈或残缺上下文复现；先以现有回归定义error/empty/404/403/unknown与无额外IO，再按owning service拆职责。验收原工具Schema、stage/receipt、CAS、权限、源完整性和请求数量保持，不为重构建立新兼容路径。源：原03-improvements#3/#4/#6，代码shared artifact/database/flow services。

## M03 状态Hub协议与生命周期

类型/状态：待完善/候选替换。web-api/mcpStatusHub仍手写WebSocket frame/handshake，已有入站帧、close与限流，不再称完全无入站解析。server startStdioServer的heartbeat/stage-cleanup两个unref interval尚未绑定close清理，也没有明确connected:false终态上报。

下一步：按当前窄用途定义断连、TTL、清理和帧大小/背压要求，先做隔离close/frame/重复启动回归，再评估成熟WS库或补最小防御。验收server关闭后无残留任务、状态明确终止/TTL合理、活动不影响提交receipt，协议反例有界。无当前故障证据不强行升级为当期blocker。源：原03-improvements#8/#9；源码shared server.ts和web-api/src/mcpStatusHub.ts。

## M04 泛化维护与分发治理

类型/状态：暂缓研究。旧统一schema→handler注册、全量监控/分布追踪、一次性token分发等只是候选，需当前真实问题/成本和领域授权合同支撑；不复制旧架构优化10大类形成强制计划。旧“所有MCP工具同一tool权限”的诊断已过时，permissions.ts现为tool:<toolName>，具体写gate保持。源码/领域Reader/Metadata/validator已存在，不按旧generation-proposal声称全未实现。重开后先核现有实现再指定单一目标与反例，验收遵守真源更新和预发布简化规则。
