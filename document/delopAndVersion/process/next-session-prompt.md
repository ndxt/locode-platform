# 必要时新会话首条提示词

用户最新要求持续在当前会话执行，不按小切片交接停止；仅频繁上下文压缩导致效率低时使用本提示词。

~~~text
继续 D:\projects\centit\locode-platform 的“项目版本与发布”实施。先读取根 AGENTS.md、document/delopAndVersion/process/session-handoff-20261002.md 和 project-version-and-release-progress.md；修改现代前端前读 locode-www/AGENTS.md。按已确认计划接续，不重新做全仓审计或方案设计。

当前 master，最近本地提交 b7ac9f7ca。之后大量未提交修改及未跟踪文件都是本任务成果，保留接续。不要改动无关 document/metadata/process/task-histories.md；用户已授权提交并推送本任务代码。另一份版本 task-histories 原为 GBK/GB18030，也不为格式清理整文件转码。

上一切片 S08/S11 当前源码收尾已完成：Java编译、Apply8/ConfigurationDAO2、实际Role/ontology/shared table-meta门禁、MCP627中626通过/1既有跳过、前端真实clean replacement和相关typecheck/定向测试通过。各轮重叠，不代表全仓通过。不要重新做这些已完成接线或用发送时GET新generation绕过保护。

本会话优先推进 Restore 持久编排：内部原键Apply与安全删除/回滚，以及captureInVersionTransaction真实loader同TX准确采集，13项H2已通过。新内部采集仅允许平台TX+VERSION scope，能读自己未提交正文与预计revision，尚未接Apply/外部编排。固定历史SHA、源/保护两个FULL DRAFT原生包和配置/HEAD，先持久双包再实际TX；同TX冻结确切恢复结果与DB_APPLIED，随后向前Git。准确结果持久关联原操作尚待落实，不能用REQUIRES_NEW capture或apply后另事务回采当前内容。Git失败显示DB_APPLIED_GIT_PENDING，原操作重试仅补原产物/Git阶段，绝不重恢复或采后来编辑。先完成真实事务/产物/故障测试和缓存失效，再同步合同/Controller/工作台Restore/diff；没有公开恢复路由，不加成功stub、worker或自动恢复。

保持原生JSON和统一PrettyFormat，Git全量/原主键，交换支持部分追加，同包导入B/C主键独立。现有Git/发布/交换/导入实现复用，不重写；无SSH、无历史兼容，避免二期框架。实际B/C目前只有模块/目录H2独立分配/落库证据，不是完整MySQL/UI验收。

8080此前S02旧包，新接口仍未部署。operation/import_mapping/release新DDL未应用；TestDB/OA来源与实际验收边界见交接。秘密从私有目录安全读取，不输出/提交，不重复索要Token。配置probe/H2不能替代TestDB OA。只有实际Git访问必要才检查VPN；重建遵守AGENTS双阶段构建和相关依赖安装。浏览器先前协议策略拒绝不可绕过。

完成Restore当前切片后按S12～S15推进UI资源绑定/旧在线GitLab同步清理，再受控迁移部署和实际验收。持续完成已授权工作，约60秒给简短进展，可独立代理并行，Maven统一执行。只在必须由我决策时提问；区分源码实现、测试通过、实际部署与验收，完成切片后更新进度和下一起点。
~~~
