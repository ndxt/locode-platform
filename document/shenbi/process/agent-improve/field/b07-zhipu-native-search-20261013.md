# B07 智谱原生联网搜索现场与代码验收

日期：2026-10-13。目标是确认 `locode-requirements` 的搜索路由、识别模型服务能力边界，并修复当前配置下可确定的接线缺口。现场没有保存或改写任何需求文档。

## 当前接续状态

用户随后指定新的凭据及`https://open.bigmodel.cn/api/anthropic`，已写入本机ignored配置并启动3100/PID31256，普通模型两次真实续轮成功，见[当前部署](agent-web-api-user-anthropic-config-20261013.json)和[材料v3结果](f02-user-anthropic-model-v3-result-20261013.json)。下方OpenAI格式地址、未重启与等待轮换是之前的历史状态，不再作为当前阻塞。当前Anthropic适配器不能凭chat_zhipu_web_search选项产生原生搜索；普通模型成功不证明研究成功。官方Search MCP与Anthropic server-tool是不同协议，实际检索来源、相关性、usage及Browser/stdio配对仍待验，B07/B15不记完成。

以下保留首次现场与原代码检查记录。

## 现场证据

- UserD / `TestOnt01` 中明确要求检索 GB 15603-2022 的试跑正确激活 `locode-requirements`，并读取 `references/source-evidence.md`。Trace `trace_55c60e97-1e81-4daa-ac31-ff58eca928b4` 显示 search 工具返回 `status=unsupported`，原因是已配置的模型服务没有为该请求执行原生联网搜索；随后 source read 无搜索结果可读。Agent 如实报告不可用，未伪造来源或写入需求文件。
- 更早一次宽泛搜索返回了不相关页面并伴有网络错误，已使用停止控件中止。Trace `trace_9e7b9d65-c178-4e8b-8acf-58f7c624b2e9`。该页面不作为标准依据。
- 独立 Codex 联网核对智谱官方文档：Chat Completions 请求可使用 `tools:[{type:"web_search",web_search:{search_query:"...",search_result:true}}]`；返回搜索来源的文档路径为 `choices[].message.tool_calls[].search_result`。官方代码示例使用 GLM-4，不能据此宣称 GLM-5.3 已通过同样的现场实测。[官方 SDK 示例](https://github.com/MetaGLM/zhipuai-sdk-python-v4/blob/main/README_CN.md)；[官方联网搜索用例](https://docs.bigmodel.cn/cn/best-practice/case/ai-search-engine)。

## 本地修复与检查

- 新增 Zhipu provider profile 与 `chat_zhipu_web_search` 配置模式；仅在 Zhipu profile 下添加原生 `web_search` tool，向 provider 传递研究 query，并解析 `tool_calls[].search_result` 的 title/link/content。其他 provider 不会误带此工具。
- 研究搜索的 query 现在通过请求 metadata 送达模型适配器；当来源响应自身含 query 时也能解析，缺省则保留实际研究问题供搜索事件关联。
- 更新 Web API/cwd 环境变量模式解析、README 和 `.env.example`。本机 `.env.local` 的非密钥配置改为官方 `/api/paas/v4` 地址、OpenAI 格式及 `chat_zhipu_web_search`。该 ignored 文件未提交。
- `model.test.ts` 与 `locode-research-model-search.test.ts`：66/66 通过，其中结构按官方文档的 `choices[].message.tool_calls[].search_result` 形状构造。
- Web API 与 cwd package checks 通过；`check:browser`、`test:exports` 通过。Skills package `type-check` 与 `test` 通过，79/79，bundle 校验 11 个注册 Skill。
- vendor 全量 suite：1,319/1,320 通过。唯一失败为 `locode-host-capability-parity.test.ts` 中既有 `mcp__locode_db__preview_publish_table_sql` schema description 不一致；本次改动未触及该工具或测试，单独保留，不修改期望值。

## 真实验收状态与后续

- 未用本机 GLM-5.3 发起联网请求；3100 服务未重启，因此现场仍是修复前的进程配置。真实检索结果、来源事件、usage/trace 尚未验收。需用户先在本机轮换意外出现在工具输出中的 provider key，再更新本机环境并重启 3100；不在聊天或代码中传递新 key。
- 重启后按根 `AGENTS.md` 的本地调试要求刷新 5173 页面，再检查登录态和相关请求。使用窄查询验证官方标准页面的标题、发布机构、版本/日期和正文；不相关页面必须拒绝为证据。再核对 search trace、来源事件、usage 与需求正文保持未写入。
- B07 仅代码层完成；真实搜索与来源相关性验收未通过前不标本批最终完成，B15 总体验收也保持进行中。
