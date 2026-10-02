# 新会话首条提示词

用户因频繁上下文压缩明确要求暂停，并保存代码/文档后由新会话继续。复制下面全文即可；本次未自动创建新会话。

~~~text
继续 D:\projects\centit\locode-platform 的“项目版本与发布”实施，恢复上次明确暂停的研发。

先读根 AGENTS.md、document/delopAndVersion/process/session-handoff-20261002.md、project-version-and-release-progress.md；修改前端前读 locode-www/AGENTS.md。按交接接续，不重新审计或设计。master最新提交及推送状态以git log/status为准（此前12746d1af、6c36664e4、76fdd8cba均已推送，之后还有暂停检查点）。保留未提交/未跟踪文件，两份document/metadata/process/task-histories.md与document/delopAndVersion/process/task-histories.md均保持原样、排除本任务提交。已授权提交并推送相关代码/文档，持续完成；不按小段另起会话。

S08/S11源码与Restore持久事务/前向编排/原产物重试、MCP剩余失败、真实clean replacement、冷Git、导入UI和严格no-op已接并测试；不要重做。最新XSS结构化header修复Java20/20、page/mobile/React模块原owner修复MCP定向80/80+type-check通过，最新core/API已双阶段构建部署。各轮重叠；不是全仓或完整验收。

平台/开发库是192.168.134.250:30308/locodetest；版本三DDL已实际迁移。用户批准当前平台创建TestDB/B/C，已创建（租户Toftxj8v、PM UserD），不再询问测试位置。可复用document/model-design/process/test-ontplogy-case.md账号，既有TestOnt01/02未覆盖。专用OA业务库192.168.137.63:30308/test可创建/删除测试表；两库实际连接通过但曾瞬断。用户已授权H2 session配置：当前local-mysql领域仍MySQL、session已有H2、本地Redis限流关闭；7账号登录通过。当前后端PID25944、http://127.0.0.1:8080/apis，5173代理/apis/locode；启动/停止先重新核实真实进程，不把旧PID1192当端口。

TestDB模块、角色/UserRole、流程dvOaApprover/leaveReview、专用服务GMNv2cAOQp2jqIdX6zEuKA和Git配置已实际建立，仅TestDB W绑定，B/C未绑定。TestDB Git configRevision1，隔离开发dv-version-t01-20261002、发布dv-release-t01-20261002、tag前缀dv-t01-；HTTP读取VERIFIED，产品写NOT_VERIFIED，无产品远端commit/tag。

最小起点是T01：先安全读取C:/Users/codef/.locode/version-work/2026-10-02/t01-table-live.json。类别已完成：草稿L024uyIoRLKwsJi0YQ8BRw，正式twJq9Y_AeqDc9ClRdTiISQ，物理dv_oa_leave_category，3列及verification通过，原test六表三视图最终不变。publish超时但后端成功，已只读核实，绝不重放或重建。申请表create从未发送，草稿/正式/物理均无，下一步只创建/预览/原fingerprint发布申请表并核实；用t01-table-payloads/request.post.draft.json真实14列，generation仍原CONTENT基线0，服务写map原来仅TestDB:'0'，若事实漂移必须按原保护拒绝/建立明确新工作，不能重标旧任务。

随后核真实OptDataScope列容量/A-M权限、补文档、正式table IDs与原workspace baseRevision。t01-artifact-bindings.json已分配十工件ID，不重新分配；三页六API一步flow原生草案位于私有t01-artifacts，离线validation通过、真实stage/commit/发布/运行未执行。私有stage-t01-artifacts.mjs硬编码误用了127.0.0.1:1192及/locode2/api；先修为实际8080及/apis并同步私有usage/guard，再核完整bindings/baseRevision/confirmation、只读preview，审核冻结原请求后原stage commit/原receipt核实。私有mock31/31及native preview1/1只是模拟证据，不是线上验收。

建立真实OA/B0-D1及第5/6类运行完整基线；先在TestDB独占该业务服务时完成源正向Restore，再准备B/C共享REUSE绑定、同包整体/部分追加、独立键和未选sentinel。之后按交接推进真实MySQL竞态/故障原阶段重试、HTTP Token远端commit/tag/下载及浏览器验收。当前S15未完成；不要用配置probe/H2/离线/DOM/登录代理代替实际验收。

坚持原生JSON/统一PrettyFormat，Git全量原键、交换部分追加、B/C独立；产品无SSH/历史兼容/worker自动恢复，不通过发送时获取新generation绕过保护。未知写只查询原operation/receipt，保留原请求，不盲目重放。秘密只从ACL私有目录读取，不输出、不提交，不重复索要。浏览器协议安全策略拒绝不可绕过。Maven由根代理统一用Java17且实际测试显式-DskipTests=false，skipTests打包不算测试；重启遵守AGENTS双阶段/依赖安装规则。不启动5180旧IM/定时agent。

只在必须由我决策时提问，约60秒给简短进展；区分源码实现、测试通过、实际部署和验收。按本提示词恢复持续研发，完成具体工作后更新进度；只有频繁压缩使效率明显下降时再提出新会话。
~~~
