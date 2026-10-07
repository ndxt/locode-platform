# P24 公司后台重启与当前未完成报告

本报告是 2026-10-07T00:32:39.298Z 暂停时的历史快照，以下“当前/尚未启动/8080无监听”均限该时点。用户随后已恢复任务；ROOT新观察到 PID43960，但实际加载源码、数据库与身份尚未核，不属于本P24完成证据。P24 target/installed JAR 路径可变，所列摘要为当时构建观察，冻结 buildCompletion 才是其证据，不能当现在文件 pins。

公司后台尚未重启完成。已正确停止 PID14168，三步构建安装成功；当前 8080 无监听，等待新的公司 MySQL 启动核验。原 PID10416 是历史记录，本轮未针对它停止服务。

构建源码为 `352456164253e8cc181c535cf232406131cf545b`，JAR `f46751a5cfbf3b14e779c75ab2ac5eeebfe677855ff4f82ecda3429c29a52c5a`，target/installed/嵌入 core 同为 `bf806d87b72d6b0424efdb40a7e51d97e1bc290842b5f18a8d21dd78879f11bd`，七个受影响 class 一致。`core force install`、`backend force package`、`pnpm install --frozen-lockfile --offline` 均退出0。没有重复测试或生产前端构建，skipTests 不计测试。初次配置子进程断管和漏字段的无效中间回执保留；正斜杠参数补齐源/包配置语义校验，再独审完成，额外构建命令0。

公司 JDBC 共6次连接尝试：首次只读3SELECT成功，TestOnt01/Toftxj8v/project1DBvOfOKQgy8pnMmUL93cg、revision3/generation1 和全库RUNNING0只属于该时点；后5次均在固定SQL前失败，包括人确认恢复后的核验。最后异常链为 CommunicationsException → CJCommunicationsException → EOFException，阶段connect-handshake，SQLState08S01。另一次不带凭据的观察TCP可连，但10秒收到0字节，无MySQL初始握手。两次缓存凭据Centit重拨都成功执行，未恢复JDBC。本次网络诊断604891ms，未超过20分钟；物理根因unknown，不能证明仅VPN、凭据或连接池问题。需公司侧确认同一入口真正可查询后再启动。

源配置中的公司开发库和当前profile已核；profile现有JDBC会覆盖主配置，待启动方案将URL/username/password只在三个child ENV中传入，URL仅附10秒connect/60秒socket超时。H2 session、Redis session/cache关闭、MCP独立关闭策略、原home/managed key内存复用保留；没有改默认数据库或app home文件，没有启动5180。此处是已核启动方案，不冒充已运行配置。

原ShenBi session_807780bc-3751-4960-8a42-c8124ebbd9c6继续复用。用户本轮确认AI闲置和glm-5.3；公开模型能力GET确认zhipu/glm-5.3/anthropic可用。Max、medium、原生thinking开、子代理关保持原合同。318消息/18账本是历史持久快照，本轮工具不可读取原内嵌页面IndexedDB，不称fresh逐值保持。缺inspect/checkpoint超限、账本漂移、历史unknown和未保存内容保全未证继续保留。没有新作者派发、Trace或成本增量，不重封旧57–64成本，不估usage/节省；干预总数P23/P24待核，不从I154推算。

P23最新发布状态继续保留：FORM正式发布及门户已观察；DETAIL单次发布超时后正式entry code0/摘要匹配，门户与业务权限仍待验；LIST旧POST code500、随后entry code404，原发布unknown不证明回滚，本轮没有重放。REVIEW、权威映射、terminal-update仍未闭合；原两条agree/reject终态不决定、不重提、不增加第三实例。UserD历史MCP403仅负向权限证据，开发文档可读不能代替业务权限。

原15目标/12要求/41子项/20原生例/7API/4页面/11字段/预期2实例分母保持。切公司前8/41、legal-draft1/20与11字段存储维度保留历史范围，全部父项仍未通过；公司19/20历史样本不晋级本地或公司当前整体。原计划未完成。

恢复后先新鲜JDBC启动核验并释放真实Go，启动已构建JAR后验证正常UserD身份、IDE/门户代理与受影响模块。登录页先刷新原标签以免登，失败才请求验证码。LIST只读协调，DETAIL按 [正式带id入口](http://localhost:8890/#/app/TestOnt01/page/89cf8e132eedeacdc8d7c5c6f178d33d?id=b8428e854d174094b16757de3d0f2029) 检查；依赖失败生成无相关改善不重派。完整path/hash与失败原件见[机器报告](p24-company-restart-current-unfinished-report.json)。

2026-10-07 用户确认公司客户端也无法连接，要求等回公司后再继续，任务已明确暂停。暂停后仅保存本交接，未再执行网络/JDBC/HTTP/模型/服务或Git动作。本段文件尚未提交推送；恢复时先核已构建JAR与源码状态及新鲜公司连接，不能把历史RUNNING0当新鲜启动证明。
