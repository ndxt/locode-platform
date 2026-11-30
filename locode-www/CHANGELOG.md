# CHANGELOG

## cloud-v0.1.75 - 2026-11-25

- Version: 0.1.75
- Previous tag: cloud-v0.1.74
- Source commit: 28a32ce14a1660071cad64a6e67cd9998cffd639

### Notes

- 模板中心使用独立入口，减少研发工作台加载开销。

### Changes

- 28a32ce14 perf(template): 独立启动模板中心
- 13ebf172b docs(specialty): 收录行政审批领域知识的来源与条款索引
- a2f31b0ed feat(specialty): 整合知识检索，支持维护记录筛选分页和回执恢复
- a5ee145bb feat(portal): 统一公共中心页眉页脚并精简首页和工作台标题
- 2864dfef8 feat(specialty): 按知识来源地区检索和批量维护，支持展开业务标签
- 92c141096 归整领域知识功能文档与过程资料
- ca9e77c9e 记录 NJBTDH 全目录领域知识复整与发行验收
- 44495e57a Merge remote-tracking branch 'origin/master'
- 8322596d7 feat(portal): 统一公共门户页头与主题切换
- 33bc0564f Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 399d57d97 规范领域知识成条、覆盖核验与 Skill 整理流程
- 43d90fe55 Merge remote-tracking branch 'origin/master'
- aa77f8679 feat(specialty): 优化标签检索并支持详情页分类编辑
- aaf72c6a4 Merge remote-tracking branch 'origin/master'
- 4db802129 docs(mobile-shell): 添加 M3 移动端壳预览


## cloud-v0.1.74 - 2026-11-24

- Version: 0.1.74
- Previous tag: cloud-v0.1.73
- Source commit: 9a0c8d46cab5ce3b04c4ca4c451d80a7633c1a09

### Notes

- 应用全局模型从 Java 部署配置读取。乐扣平台租户 system 与其他租户使用同一套模型设置。

### Changes

- 9a0c8d46c fix(llm): 全局模型改由 Java 部署配置管理
- 98734107d feat(specialty): 增加客户类型筛选与水务项目入库记录
- 69983bd41 feat(specialty): 接入 Locode MCP 配置向导
- 38e0280a1 feat(specialty): 统一维护权限并简化草稿发行
- 32d7e0e69 feat(specialty): 接入全局领域知识中心、Git 发行与 MCP 维护
- 6f84c77fa merge: 同步远端 master 并整合助手栏宽偏好与本机会话记录
- d1c3e61c5 fix(applications): 修复整页业务助手的外层滚动
- 55ae2282a feat(agent): 支持助手分栏拖动和逐条确认删除会话
- 23059d54f refactor(editor-ui): 提供独立的分栏组件和样式入口
- 60b5e2e16 docs: 明确领域知识维护 MCP 与正式知识仓库
- 4d9d80431 feat(agent): 完善业务助手选路、会话续办和原页报表查询


## cloud-v0.1.73 - 2026-11-23

- Version: 0.1.73
- Previous tag: cloud-v0.1.72
- Source commit: db5fafdb730b498f206eac34d371176006224fca

### Notes

- 支持个人、租户与应用全局模型配置及 IDE 会话选择，支持业务助手栏宽记忆。

### Changes

- db5fafdb7 feat(applications): 支持调整并记住业务助手框架栏宽
- 9ba1952d0 merge(llm): 合并租户与个人模型配置到 GitLab 主线
- 2498bc783 feat(llm): 支持免口令个人模型配置与会话调用
- 6a3fb2b66 Merge origin/master after publishing assistant workspace queries
- e2165f45c feat(agent): 支持业务助手在工作区查询报表并回传结果
- 3a74d34fb feat(llm): 支持应用全局配置与模型来源分组
- fa550c493 docs: 评估全局领域知识库投入价值并对照同类产品
- 83fa3d378 docs(agent): 记录业务助手页面交互分阶段估算与实施范围
- 1085b51e6 docs: 重设计全局领域知识库并明确数据结构与存储方案
- cedc59163 feat(llm): 完善租户模型配置与 Agent 会话路由
- f33ff0dd6 docs(agent): 整理智能助手文档并完善业务助手能力与页面交互方案
- 830b8d5dd docs(agent): 记录业务助手操作右侧当前页面的方案
- 807234e5f feat(agent): 支持按页面入参契约打开业务页面
- c2de22240 chore(skills): 同步打包校验依赖的文件保存节点契约
- ca522020b fix(page): 在业务页签显示已发布页面名称
- 5b681e41e chore: 删除已废弃的 .sdd 目录并整目录忽略
- 341e432f1 fix(agent): 修复点击模型名称无法展开下拉列表
- 6a791ea08 refactor(application): 将内置助手框架重命名为 framework-assistant
- 7af13926b feat(agent): 支持业务助手在当前会话切换模型并记住个人选择
- 3d2fcddb5 test(preview): 修正模板中心审核按钮查询的类型错误
- 463dd3e44 docs: 明确 TestOnt01 领域知识库试点范围与实施前决策
- b687f2250 docs: 细化领域知识库建设方案并补充详细设计
- 61d6ccf52 test(applications): 按原始字节校验附件下载内容
- 9a0752c71 feat(applications): 新增 optAgent 业务助手内置框架
- 00e4ba86b docs: 添加 Locode 领域知识库建设方案
- c8f9bd9a9 fix(admin): use the same tenant ordering for every account
- 9a6440034 fix(admin): remember only manually selected tenants
- db7487dc7 fix(admin): show all member tenants and open applications on the configured port
- 19499b495 fix(auth): preserve captcha sessions over HTTP LAN access
- 4c83c373e feat(template): 完善浏览详情与账号显示
- 34bf2f347 fix(template): 显示维护入口并明确说明分支错误
- 16977d1d3 fix(im): 从组织树打开私聊时保留消息列表
- 594c1e84f feat(im): 重构共享消息与机构群聊交互
- d14e92479 fix(files): 保留文件树手动折叠状态
- 714d95ba6 fix(im): 统一即时通讯窗口并修复项目群发送
- 6b1ee2378 fix(template): 简化来源应用关联并支持按账号打开私聊
- d91539e48 fix(template): 对齐文档中心样式并统一文件更新字段
- 3fc9164f7 feat(template): 实现应用模板中心、审核试导与项目导入
- 553bb7128 添加 应用模版 基础类
- c03c8b168 fix(file): 修正 DDE 文件保存目录和静态引用说明
- e09e6c16d feat(application): 在项目版本与内容交换中包含静态文件
- 70ae5107b 添加 应用模版 基础类
- ac90c9a88 fix(file): 统一同名文件重传和最新版本规则
- 1fa54fbb8 docs(operations): 记录 cloud 0.1.72 与 Skills 6.0.0 验收
- 6617764ca fix(llm): key tenant LLM rows by tenant and provider
- 51f824021 fix(llm): store only tenant LLM rows and read platform config from yaml
- cf20cd1d7 fix(llm): add missing java.io.Serial import for LlmServiceConfig
- 4a452410f feat(llm): resolve tenant then platform LLM config and route agents via 3100


## cloud-v0.1.72 - 2026-11-17

- Version: 0.1.72
- Previous tag: cloud-v0.1.71
- Source commit: c4d6ea4c812bb7c9ea1d063d2b67ea872e6a12b9

### Notes

- 更新 MCP / Skills 6.0.0 配置提示和精确安装版本，开放已发布配套版本的配置入口，同步 cloud Agent 的 11 个官方 Skills。

### Changes

- c4d6ea4c8 chore(release): 确认 MCP 与 Skills 6.0.0 正式发布
- ec06e77db docs(mcp): 记录 6.0.0 成品验证及本机升级
- 4d73ad2f4 chore(release): 准备 MCP 与 Skills 6.0.0 配套发行
- b973f9fc7 docs(operations): 记录 cloud 0.1.71 与后台 57 发布

## cloud-v0.1.71 - 2026-11-17

- Version: 0.1.71
- Previous tag: cloud-v0.1.70
- Source commit: df995194acaac50720ebd8a8b80b0b3f56624204

### Notes

- 新增首页 AI 协作介绍，演示内置 Agent 与 MCP 流式输出及页面、接口、工作流同步构建；优化首页配色与动态效果。

### Changes

- df995194a feat(home): 新增 AI 协作介绍与流式生成演示
- e7d0dd648 feat(home): 完善首页展示图并精简导航
- 0b1f64729 refactor(file): 将项目 ZIP 下载统一到 UploadDownloadUtils
- e46f8bff8 feat(version): 支持按历史提交下载并使用项目和版本命名归档
- 6eab0811d docs(file): 明确项目业务附件需应用显式授权
- 1daa3cf5e refactor(file): 统一文件库管理并拆分目录服务
- 21fe4df36 refactor(auth): 统一工作组角色和成员维护权限
- e047b5c26 feat(file): 支持个人机构库按需初始化和工作组成员管理
- e75ae939d fix(admin): 修复授权管理角色名称和应用筛选
- 6cc071ef7 给文件库添加类别说明，部分类别还没有使用，为了后面构建文件服务做准备
- 8fe3835d4 docs(documents): 新增项目实战一级专栏及全流程实机截图与录屏
- 05445d91c docs(documents): 重构文档中心大纲内容、更新实机配图并新增三大典型场景指南
- 800aca94e feat(storage): 按账号和应用隔离 IDE 草稿、调试记录与运行端偏好
- a5a47a9bb mcp 版本更新
- f5eef2777 feat(ide): 隔离最近项目和 Gateway 调试历史
- fee711b38 chore(mcp): 同步本地 5.0.6 连线校验候选包
- bdfb3cc04 test(mcp): 按已支持的 React 页面发布范围验证预览
- 2f403bda4 fix(gateway): 按依赖类型校验连线并保留原生参数依赖
- b8db5828a refactor(versions): 清理旧预览方案并合并归档统计和合同校验
- b059c2607 chore(mcp): 将两阶段发布协议打入本地 5.0.5 候选包
- 1bb87406b refactor(versions): 预览时冻结发布内容，确认时绑定版本号
- 6d0475c5f feat(versions): 统一发布与 Git 保存预览并提供正式内容预览包
- 59651cba2 docs(platform): 记录多租户多应用浏览器存储隔离方案与个人设置约定
- 2856ddcc3 fix(versions): 在同一窗口预览正式内容并确认发布
- eb91b0b96 feat(system): 按当前应用维护人员角色和关联字典
- ca6751028 给文件库添加类别说明，部分类别还没有使用，为了后面构建文件服务做准备
- 12434953b docs(sdd): 记录独立新需求澄清的盲测结果
- 3dd86a08e docs(sdd): 记录阈值清单复核结果并停止本题提示试验
- db8ea8b84 docs(sdd): 按验收结果排序后续工作并估算投入
- 29e6df8cd docs(sdd): 统一能力验证计划并归档 TestOnt01 两项验收
- dcacd61e7 feat(agent): 提示办理卡适用范围、定位流程误改并复验查询选工具
- 1993eca50 fix(ide): 将共享应用选择器标题改为打开应用
- 21eba53d0 feat(ide): 为 /ide 提供独立应用选择页
- a8ce6a6af docs(blueprint): 收束平台遗留项并记录本机技能与定点精度复核
- 6f1f7cdef Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 46d184146 feat(documents): 升级产品首页为瑞士工程图纸浅色风格并接入滚动动效
- 90240617a docs(blueprint): 按项登记助手办理结果、修复及后续验收条件
- e07def909 test(dde): 明确 Gateway 参数包装读取数组标量的写法
- a8aded829 docs(acceptance): 记录跨项目模块办单及高精度金额样本核查
- b8c309813 fix(assistant): 按完整单号优先推荐本人的具体待办
- ccb42ff39 fix(skills): 正确识别多客户端共用的官方技能
- 4999d9d11 docs(blueprint): 登记六步验收结果并收敛后续行动
- b016a98e2 fix(resource): 保留 ER 表数据定点字段的分位和尾零
- 6b8176b66 test(assistant): 复用真实候选查询并核对业务助手两轮结果
- cd9b8add5 fix(system): 扫码登录仅消费仍有效的确认状态
- 449c25d5f docs(blueprint): 拆分三份改进方案并确定六步执行顺序
- 19fa998ef feat(dde): 增加单接口 Postman 下载并更新首批计划
- 73f07c765 fix(workflow): 在模块选择框下显示必填提示并记录 WF-07 验收
- 7acc6d424 docs(blueprint): 复核竞品对比并按投入与效果调整行动计划
- 61c0addd7 docs(blueprint): 新增 19 项能力框架，从智能低代码研发平台视角横向对比
- e0e3b1e83 docs(blueprint): 评分表增补八维等权总分及读法说明
- cb9c0b0d3 fix(runtime): 页内查询参数变化时保留当前页面实例
- be6756d25 fix(tenant): 按目标应用确定租户并复用平台鉴权
- 58abcbc11 fix(gateway): 草稿预览统一执行 runDraft
- 2050010f5 feat(routing): 统一平台入口和应用运行页路径
- 355655afc docs(blueprint): 补充八维薄弱环节分析与升级判据
- 6fdb0bbae feat(documents): 固定版权栏并将主题开关等操作整合到单行导航
- 0724e898c feat(documents): 统一首页账号操作，拆分文档导航链接并铺满版权栏
- e46072935 fix(documents): 统一首页和文档中心的版权栏
- a77cad81f fix(mobile): 按企业目录配置显示并默认选择企业登录
- 2579dd3c2 style(documents): 让版权页脚沿用产品首页的淡绿色
- ec531d668 feat(web): 上线乐扣产品首页并统一文档中心品牌与首页入口
- 807c44b8e chore: 同步主干并保留移动壳优化
- 3fe08ca41 fix(mobile): 优化底栏与切换性能并补齐聊天代理升级头
- 2059805ac docs(blueprint): 新增八维示意分级评分表与三张雷达图，供汇报引用
- 7173df932 test(documents): 等待文章登录回跳链接更新
- ccf8125a2 docs(product): 删除过时的 ER 导出样例
- a7056cb7e feat(web): 将文档中心设为首页并更新工具栏文档入口
- b972eb0a2 feat(mobile-shell): 支持参数化线上 APK 打包与安装验证
- 3a12fb486 docs(blueprint): 对齐战略取舍、遗留问题与首轮行动计划
- 115683bed fix(editor): 统一状态圆点对齐并移除自适应画布固定高度
- 9d2f9fe69 fix(mobile-shell): 调整底部导航顺序并保留首页默认入口
- bbb370e03 feat(mobile): 接入原生聊天与即时通讯导航
- 98d1a9567 fix(mobile): 对齐导航依赖并修复我的页面切换警告
- f405dbc13 perf(mobile): 启用持久缓存并延迟加载文档中心
- afdd11184 feat(mobile): 统一移动壳蓝银主题并完善登录与个人中心
- e5be27fe9 feat(mobile): 支持移动端壳切换普通登录与内部目录登录
- 315c16df1 docs(blueprint): 补回战略层取舍并明确各差距本轮预期终态
- bacb40ba1 docs(blueprint): 复核 17 组低代码与 AI Agent 产品并更新 ShenBi 行动计划
- f503018f2 docs: 重整 Locode AI 文档导航、能力边界与改进清单
- 21b967df6 docs(blueprint): 新增 AI 低代码行业调研、ShenBi 对标与演进方向
- e87d7f264 feat(mobile): 在录入面板复用文件上传组件并回填文件 ID
- 42a4c0d89 docs(dde): 区分登录审计字段与接口授权上下文
- 9033b9896 docs(sdd): 新增规格驱动开发(SDD)调研结论与实施路径文档
- db3b927d8 fix(page): 渲染移动 Dropdown 选项面板的子控件
- 66cbc0e6b fix(dde): 让显式全量授权满足 required 锚点并保护主体变量
- 0b0cf19ec fix(workflow): 按实际岗位和有效委托校验 GW 待办提交
- 1ba26214d fix(workflow): 按运行令牌区分工作组成员
- 5db8e5524 fix(engine): 保留表达式和表单回调显式返回的 null
- de5643513 fix(workflow): 读回已存节点时保留未设置的业务编码
- 93b135a28 fix(mcp): 准许 PAT 访问专用工作流模块接口
- 386ef6f9a docs: 记录 009 和 010 本地后台验收
- eb54ba508 refactor(dde): adopt centit-database prepareObjectForSave
- 263e6a5e0 refactor(dde): adopt centit-database isOracleLockQuery
- ddc37db73 fix(mcp): 无损交付网关附件并升级本地 5.0.3
- d6bd014de fix(resource): 缺主键错误只报告缺失属性
- a4d6faa56 fix(dde): 接受单条只读查询的末尾分号
- 315023d6d fix: 修复迁移问题并清理角色有效期界面
- 71b133663 fix(mcp): 修复迁移问题并交付本地 5.0.1
- 9dda7751a fix(resource): complete H2 provisioning on retry and sync design files
- 27ac6427b docs(system): 明确测试调试入口固定免验证码登录
- a3d506eff fix(dde): script 组件异常消息剥除 Error 双前缀
- 2daca65ab docs(application): 说明跨应用导入时如何迁移 static 资源
- 233f233a0 fix(version): 四个版本页面共用异常处理菜单
- d88130d25 feat(import): 合并选包入口并自动读取导入会话
- 7f5ba7211 fix(version): 将 Git 保存和版本发布的异常操作移入浮层菜单
- 5bd3bedef feat(version): 精简 Git 历史与发布列表的列和操作
- 28bdc24b7 feat(version): 统一 Git 提交备注预览和同步入口
- 95dcfbdf8 feat(mcp): 接入项目 Git 保存、版本发布与单文件版本管理
- 8c58f90b5 fix(version): 简化保存与发布成功提示
- c4f838df2 fix(version): 在发布预览中填写版本号和说明
- f4c0a8a85 docs(version): 记录 TestOnt02 远程 Git 推送验收
- d37a3fe0c feat(version): 区分本体草稿归档与正式导入
- 70f2e637f Split ontology archive definitions and dependencies
- 4421b4791 refactor(ontology): 将新本体存储身份统一为 UUID22
- 4ebf26f9d refactor(version): 简化归档布局并统一配置列表存储
- 5725b7da5 refactor(version): 使用原生 ID 命名配置归档文件
- 84bd6fb53 fix(version): 修正 Git 状态显示并记录保存恢复验收
- 26935138b feat(workflow): 完善交互节点业务设置与页面参数传递
- 3878d7b2c refactor(resource): adopt centit-database JdbcBaselineReader
- 754947891 refactor(resource): adopt centit-database JdbcTableVerification
- 48568abc3 docs(resource): 记录统一选项查询不复用管理接口的设计动机
- 39c67ad1c refactor(resource): adopt centit-database TableDdlDefaults
- 5568ced47 refactor(resource): adopt TableFieldEquivalence for physical column comparison
- 06bffd93a refactor(resource): adopt FieldType.mapToFieldType for dialect type normalization
- a3d0813ed docs(skills): align approval generation guides and examples with runtime
- ecfdcdc24 fix(workflow): resolve return and runtime picker bugs found in UI acceptance
- 9e9fa9b0a fix(workflow): complete approval macros and handling page scaffolds
- 3a0957d59 fix(workflow): unblock approval macro acceptance and retain regression fixtures
- b96d706be Merge remote-tracking branch 'origin/master'
- 0b44e2d98 docs(operations): record native ER cleanup and metadata query patch
- 505fc6256 fix(metadata): match table list filters independently of identifier case
- 9a23e7983 fix(runtime): 应用运行打开正式发布版并调整文件状态标记
- 6224f0ba3 merge: retain Vastbase metadata support with latest master
- f5297c385 fix(database-er): separate file saves from schema refresh
- 881fcd18f refactor(database-er): unify empty design creation and default groups
- 5937110f8 fix(database-er): keep group changes local to design files
- b11b36d82 fix(validation): normalize Windows manifest checks and record master integration
- 0e6edca83 merge: integrate SWT native migration and Vastbase LoongArch validation
- bc5ed056e docs(operations): record SWT migration business restore reboot and 30-minute validation
- 5687a9544 test(operations): provide repeatable SWT readonly load and restore inventory checks
- b15ad288f test(operations): record native Vastbase transaction precision and rollback probe
- 336f62334 fix(operations): disable Quartz startup in isolated restore stack
- 2e8580879 fix(operations): restore non-public Vastbase schemas and preserve resource URL parameters
- b11f8fecb docs(migration): freeze final SWT artifact transformations and view semantics patch
- f2832eb4f fix(runtime): resolve generated and imported gateway identities in application scope
- f3d5011db refactor(database-er): limit schema reads to operation scope
- e0aa3e108 fix(resource): evict cached database configuration after commit
- c3f6d19b7 chore(deploy): record and verify native application runtime adaptations
- 5b620a20c fix(dde): use supported PostgreSQL character stream overload
- 8b5fc04ba fix(dde): bind PostgreSQL CLOB parameters as text streams
- 221b9a58e fix: allow tenant business sessions to read runtime dictionary options
- 4c5af03be fix: resolve runtime gateway file nodes within application scope
- 4699b32da fix: sort large import sessions without copying fact payloads
- 3ef54cb41 整理代码
- 6dc9072cb fix: retain verified table request identity when resuming imports
- 2d22e4e3a fix: verify native browser capabilities and isolate recovery listeners
- 4f95e1fe5 fix: use shared Redis session configuration in native task service
- 502b3abef fix: converge PostgreSQL type aliases and back up all native databases
- 5ed73848b feat: adapt cloud 0.1.70 for native Vastbase deployment
- 3544f8927 merge: 同步并发主线提交并保留本轮发布基线
- 1ab7c87d2 docs(deploy): 记录 cloud 0.1.70 与后台 56 发布验收
- 7e534a52b feat(system): enhance maintenance operations and add dictManager


## cloud-v0.1.70 - 2026-11-02

- Version: 0.1.70
- Previous tag: cloud-v0.1.69
- Source commit: 1317ea391003b212c2e326ae9cb6ca7d0c44473c

### Notes

- 同步最新主线前后台配套：应用多页签、工作区同步与项目导入导出能力

### Changes

- 1317ea391 merge: 同步 origin/master 以开始导入导出测试
- d6bfe9a04 整理代码
- 8488d2b88 refactor: remove basic data migration module and DDE component
- 5f3a88f07 chore(sdd): 纳入 SDD 项目脚手架并忽略临时工作区
- 8537426d7 fix: unify file save acknowledgements and conflict recovery
- 242481e4c fix: streamline imports and resolve workspace save conflicts
- e7100ce95 fix(import): resolve references and preserve workflow identities
- 373001278 fix: resolve workspace save conflicts and table publication verification
- f2a59782f fix(application): clarify diagnostics and remove obsolete fixed modules
- f6a7d4eb2 fix(database-er): allow continuing after partial schema read failures
- 9077a53af fix: restore missing tables and confirm shared definition removal
- 10c1aee9c fix: refresh table design snapshots and bound local recovery backups
- 48943c5cb 提交文件重构文档
- 09173425c fix(page): resolve draft tenant from owning application
- 602bc1ed1 refactor(workspace): unify docType and simplify sync recovery
- e2d098db5 fix(i18n): preserve plugin translations during hot reload
- a10348bfb fix(editor): compact file resource toolbar
- aa3c0c108 feat(file): unify uploads and path references with ZIP resource management
- d895af0ba feat(application): 按实际行为展示导入保留项
- 9f918b83d fix(application): 简化模块导入预检与批量确认
- db7ca88e9 filePath优先
- 7238b4351 docs(application): 记录两次界面导入及目标ID一致性验收
- d03ecf59f fix(ui): 版本工作台沿用单击预览双击固定
- afab86c8a docs(application): 分离现行规范与实施评审记录
- 58250204a refactor(ui): 版本管理入口使用独立工作台页签
- df64d2193 refactor(ui): 统一版本管理与运行配置侧栏
- 9fbdfcd66 refactor(application): remove obsolete compile problem storage
- 317e9769f fix(application): 落实导入阻塞整改与操作恢复
- f2e8d28c3 docs: 补充 ShenBi 重启记录与 SOP 试点说明
- 0fe354ac7 fix(application): 调整导入约束并保存阻塞评审检查点
- 6b761949b fix(session): 将 Redis 会话配置迁移到共享 core
- fbcd7fe14 Merge remote-tracking branch 'origin/master'
- 5bf7ef175 feat(application): 重构版本管理、模块导入导出与历史 tag 恢复
- ed06bc47a 修复节点期限继承逻辑：指定节点无实例时NPE问题，继承时间换算为工作日时间
- f2585d72e docs(deploy): 记录后台 55 上线与配套验证
- 2ddf52b61 test(application): 按长文本类型创建工作区文档测试列
- b4e269831 docs(release): 记录 5.0.0 配套发布与云端实机验收
- 4e2cc5db0 fix(deploy): 整体同步云端 Skills 并归档废弃指引
- 548775cb4 feat(files): 文件夹汇总显示未保存与发布同步状态圆点
- 88e46c720 build(skills): regenerate ontology validator with root dependencies
- bb87cafda docs(workspace): record SC6FB2 recovery UI verification
- 7b8c0050e refactor(shenbi): 完成 N01-N04 知识校准与子代理交接
- 44bb8350f fix(admin): 用户管理支持模糊查询并精简搜索项
- 442d91534 feat(admin): 用户机构列表增加搜索与重置
- 0988a6848 fix(admin): 修复机构用户姓名筛选与分页
- f17fb19a7 fix(publication): 发布完成后保留百分之百进度展示
- ee9138e6c fix(dde): 修复草稿嵌套循环与断点停止判断
- e470dafd9 fix(workflow): 稳定画布运行状态并记录服务加载验证
- daf7f8390 docs(shenbi): 记录必要测试复核和真实遗留问题结论
- 46572a7d3 test(shenbi): 删除废弃约束断言并迁移必要行为验收
- 8c5747400 test(workflow): 修正视口尺寸替身并清理无效代码
- 8f13a685b fix(agent): 补齐终端排队输入状态事件渲染
- c1f6ce391 fix(shenbi): 共用内部提示识别并修复摘要与历史展示
- e7ca1add5 docs(shenbi): 收口R10与R11限定验收并记录测试债务
- d0b39aa09 refactor(workflow): 编辑器与Agent共用审批宏构造
- fcf603a96 fix(shenbi): 按实际终态恢复当前会话结果
- cc8091f43 docs(shenbi): reprioritize remaining improvements after acceptance
- 9876265f2 refactor(shenbi): simplify convergence rules and close goal-based acceptance
- 9b51bd430 fix(agent-ui): 调整助手模式文案与筛选布局
- 83b403be3 docs(shenbi): 独立登记集中验收失败与改进顺序
- ab1be7ea4 docs(shenbi): 更新七项实施收尾与集中验收入口
- 96bd4df6e refactor(shenbi): 统一最近诊断与累计运行观测
- 82f7bb04a fix(shenbi): 补齐共享目标关联与累计运行观测
- 260fba041 docs(shenbi): 分开实施收尾与验收问题整改
- 982c7fa0f fix(shenbi): 收尾待办示例与接口编排指导
- 621cd5bdd docs(gateway): 明确 SQL 查询数据集与输出端口边界
- f44bb547b docs(shenbi): 更新身份简化与原生复验进度
- 3901a29cc fix(shenbi): 统一工件身份归一及草稿运行合同
- 8b8056be7 fix(dde): 将空集合筛选参数规范为空 Map
- 696f839a7 docs(shenbi): 补齐流程节点结果与脚本数据集合同
- 1cd9f1d6a fix(shenbi): 排除搜索回显假进展并保留真实能力证据
- 7b44c86bd refactor(shenbi): 删除冗余公开API骨架入口并保留内部编译器
- ca4a6f037 docs(shenbi): 澄清模块资源字段并记录组织验收结果
- be68633a1 docs(shenbi): 记录范围权限负例与最终构建检查
- 5934d4b74 fix(shenbi): 按严格可选类型装配范围适配器
- ce5ee742c fix(shenbi): 精简骨架合同并提前拒绝越界写入
- ce37b7556 fix(shenbi): 在端口问题中给出当前合法值
- 7b3dad62a docs(shenbi): 记录Mini协作验收失败及真实预算
- 5e3ff9ab4 fix(editor): 同步实际保存正文的预览调用与类型
- a85efa622 fix(shenbi): 移除模块ID的额外长度与字符集限制
- 7180b1064 fix(shenbi): 统一保存正文与原子写回执
- 6affc6d80 docs(workflow): 明确待办同步子模块参数来源
- f6e55ff97 docs(shenbi): 记录协作复验缺口并澄清报告保存来源
- 534cbb86c fix(workflow): 对齐子模块执行输入并澄清增量同步
- d6fa86ee9 fix(shenbi): 保留调试工具结果并过滤逐字事件
- 638eb076e fix(shenbi): 对齐工作流合同并删除冗余发现与核验限制
- 84a3452eb docs(shenbi): 记录对象合同CRUD复验与编辑误拒修复
- ba4b31382 fix(shenbi): 支持带完整快照的局部读取编辑
- 875b134f0 refactor(shenbi): 简化运行约束并统一对象请求正文
- 953963704 docs(shenbi): 记录正文类型修复与真实协议探针
- b0dd2dd96 fix(shenbi): 明确运行工具正文的JSON类型
- 06a7fd7c0 docs(shenbi): 记录二轮验收归因与修复边界
- c4d76b204 fix(shenbi): 修复业务验收暴露的合同与结果边界
- b3dac5799 refactor(shenbi): 统一三类子代理并实施首批能力改进
- 011f93da4 docs(shenbi): 扩展首批七项范围并明确问题工具引擎影响
- 7c4f25c58 docs(shenbi): 完善三类子代理合同并更新改进优先级
- 091518f74 docs(shenbi): 比较子代理三类职责与测试中心关系
- 2e15438c5 docs(shenbi): 补充文件问题读取与子代理影响分析
- 4667939f1 feat(editor): expose native file problems to AI
- 78cc80260 fix(workspace): clarify recovery failures and check ontology restore scopes
- 80e3f858a feat(editor): unify advisory document validation
- 950ab9e59 fix(database-er): preserve viewport on host content echo
- 69b685932 feat(database-er): group console problems by table
- 7a2b65f14 fix(database-er): remove duplicate schema status displays
- 6178e2bc2 docs(shenbi): 梳理 Agent 架构与能力复核改进方案
- e38004ed4 docs(resource): close schema state review and defer read optimization
- 1602287eb fix(database-er): preserve Diff retry feedback across member refreshes
- 15bfc1873 fix(database-er): expose schema read failures and scoped retry
- 29fd3c9fa feat(database-er): unify schema states and remove obsolete code
- 35f5b4af3 fix(workspace): complete safe recovery and preserve original sync requests
- de5d0bff1 merge: integrate workspace sync recovery with latest master
- 544bfa8da Simplify workspace recovery and remove synchronization lock cycles
- e097f0dde Clarify local backups and restore complete React drafts
- 6bbeb0e10 refactor(workspace): 合并相同恢复阻断提示
- b4647c140 fix(workspace): 明确区分未下载正文和远端目录缺席
- a369703f7 fix(workspace): 统一同步恢复入口并保护各类文档本地内容


## cloud-v0.1.69 - 2026-10-27

- Version: 0.1.69
- Previous tag: cloud-v0.1.68
- Source commit: a594b7dee1d493019acf0b78386a68d3c47ee23c

### Notes

- MCP 与 Skills 5.0.0 配套发布，配置向导同步版本、测试中心删除项及重连升级说明；官方源安装验收通过。

### Changes

- a594b7dee chore(release): 确认 5.0.0 官方源配套验收通过
- 07b6a5dac test(preview): 增加 MCP 配置向导真实浏览器验证
- 07f7d46de feat(mcp): 准备 5.0.0 配套发布并同步升级提示
- d6ce874aa docs(operations): 归档济拓交付手册并记录源码整理验证
- ea1fec17e chore(deploy): 归档国产部署脚本及可回放源码证据
- ccd403b31 fix(system): 支持平台命名空间保存个人偏好
- 3938f19aa fix(bootstrap): 对齐离线首装基线并补齐初始化保护
- 2ad3d9ad4 fix(agent): 保留模型错误原因并脱敏公共诊断信息
- 97a97ef58 feat(delivery): 支持构建时隐藏品牌栏并归档更新入口
- f2764329b fix(admin): 修复个人设置改密参数与成功后重新登录
- a59ef81d4 build(skills): 同步本体验证运行脚本与规则源
- da41cd8c9 merge: 同步 master 最新工作区修复
- 1a355f35a merge: 同步 master 并衔接多页签 MCP 页面读取能力
- 6d9da5c4e fix(workspace): 保留本地副本恢复同步并优化表结构加载
- 84bf9f9b0 style(applications): 优化多页签外观与菜单策略设置布局
- 9dbea3551 refactor(ontology): 统一前端校验并复用工作区关联核对
- ecaa3d0ad feat(ontology): 支持需求追踪校验与属性直接修复
- fef2fd7d4 fix(agent-bubble): 让聊天面板随运行容器收缩
- 117eaf7fd fix(business-assistant): 保持契约驱动补参与通用日期处理
- 21ba80f63 refactor: 移除测试中心及 ShenBi 关联代码
- 56daed840 feat(applications): 支持可选多页签与跨页签数据刷新
- 2cff6670c docs: 删除测试中心相关文档与指引
- ccac5e5b1 feat(outline): 完善接口流程大纲搜索与节点分组统计
- c3b1b4d4a fix(inspector): 统一接口节点标题图标并移除属性表单额外内边距
- 30e87555f refactor(editor-ui): 统一侧栏搜索框并提供右侧扩展区
- e8844445a fix(workflow): 将实例正常状态统一显示为办理中
- 067459a04 docs: record integrated fixes and source synchronization checks
- c9f721e1d merge: synchronize origin/master with validated ShenBi fixes
- 342c4653a merge: combine validated agent and Gateway template fixes
- a5ef70913 fix(agent): stop repeated no-progress failures and make saved tests optional
- c5b45a6cd fix(gateway): preserve structured templates and clarify SQL recipes
- 444630c28 标识更改为urlsafe
- 8770f08d6 整理文档
- 2e94a969c 整理文档


## cloud-v0.1.68 - 2026-10-22

- Version: 0.1.68
- Previous tag: cloud-v0.1.67
- Source commit: e5d8b03d371e0cd79dab70fe5f7e23551e423d06

### Notes

- 应用弹框默认禁止遮罩关闭，保留页面显式配置并统一静态弹框
- 同步ER复用、普通参数诊断、DDE算子注册及生成规则修复

### Changes

- e5d8b03d3 fix(applications): 默认禁止弹框遮罩关闭并保留页面显式配置
- b9f6dc5c0 merge: 同步最新代码用于云端发布
- 2bab89c21 docs(shenbi): 记录ER复用及参数错误修复的本机加载
- 334e5b849 fix(agent): 复用已有ER并允许普通参数错误后继续选用工具
- 41e5635e1 style(publication): 优化进度条并统一确认发布按钮文案
- 56008a9cc merge: 合并 Codefan 最新修复用于济拓离线包补发
- d520742aa docs: record source delivery without interrupting active testing
- f7acc0f77 fix(dde): register injected operators and clarify generation guidance
- 4bf723a5e merge: 同步最新代码用于济拓离线交付重建
- fffe1cd65 fix(dde): 修正越过末页时的分页总数
- 7f12b13d0 style(publication): 调整页脚排列与提示样式
- 363eeee3a feat(engine): 增加月度汇总与查询条件标准化工具
- 8a757826d feat(publication): 调整页脚布局并显示实时发布进度
- 73817b4f0 refactor(ontology): 统一校验报告并精简需求建模规则
- 59a8e2f9e feat(skills): add optional plan review handoffs without engine state
- e771479bd fix(schema): synchronize Gateway display resources
- ac8919872 fix(dde): allow zero-depth relations and clarify data-shaping skills
- 735251da6 fix(ontology): 独立控制检查器与助手并移除旧让位策略
- 7bf58ac51 docs(shenbi): 记录终态保存后的修复合并状态
- 37a444e24 Merge remote-tracking branch 'origin/master' into codex/plan-mode-finalize-20261020
- adf72428d fix(agent): 仅按正文拒绝陈旧编辑并澄清暂存诊断
- e5c766274 fix(agent): 正常收尾计划模式并更新工作模式名称
- 382384140 fix(database): 保留原生数值字段的有符号scale以恢复设计文档打开
- affec38bd fix(build): 保留既有换行规则并补充安装脚本约束
- 7f0a8cfbf docs(deploy): 记录济拓运行环境与离线交付约束
- 7351de71a feat(deploy): 增加济拓离线安装与打包工具
- 01147274d fix(agent): 补齐镜像 PDF 运行依赖与校验工具
- 7ae179a00 fix(web): 内置离线运行资源并移除默认 CDN 依赖
- 4cab1d9d0 merge: 合并领导最新修改并保留本地资源修复与交付文档
- 232f562c5 docs(deploy): 归档济拓离线安装手册与验证记录
- fc9d0b78e Merge remote-tracking branch 'origin/master'
- 90e4b612d fix(agent): 完善取消链并精简读取和同次校验
- 11f2beed4 chore(db): 建表脚本按开发库实际结构全量同步并清理无映射遗留列
- a1223bc16 fix(resource): 修复数据库列表显示与项目版本参数传递
- 7b03a90f5 fix(agent): 识别持续无效循环并提供有界诊断退出
- 08d6af8d1 fix(skills): 明确本体按需采用并修正数据库工具名
- 4f61e29a1 fix(agent): 精简回执诊断、上下文去重与异常日志
- 296b3c8a4 docs(sop): 记录试点结束与计划旧提交安全收尾
- 25c9a2d93 fix(workspace): 收尾计划未确认提交且保留人工修改
- ace9c9c99 docs(sop): 记录执行账本优化加载与保全结果
- 809b4b0c3 perf(agent): 减少执行账本重复保存并明确核验范围
- 5b6c4cd33 Document completed lightweight SOP cleanup and preservation checks
- 363e58878 Simplify plan-guided development and remove SOP stop constraints
- c0bf1cf41 docs(sop): 记录简化加载与原会话保全结果
- ec152add0 refactor(sop): 简化计划指导与持续开发接线
- e6ef6da4e docs(sop): record verified checkpoint and preserved acceptance scope
- 18f93206a docs(sop): record master merge preservation and remaining acceptance
- 428ff1bcb merge: integrate ShenBi SOP fixes with current master
- e3202af36 fix(publication): 优化发布中心布局并修复分页排序与中文表头
- 350249aee style(files): 将各处计划图标统一为橙色
- 92028e4a1 fix(editor): 调整画布工具顺序并统一适应画布文案
- fa2bb6e14 fix(shenbi): keep SOP plan sync failures local and deduplicate pasted images
- 633dc30e6 fix(editor): 修正节点选择并简化画布布局工具
- c4a744314 fix(gateway): 排除内部存储模块以修复归属选项加载
- 5b5bfbea6 docs(sop): record tenant repair and formal PC handoff
- 11610dc16 fix(ide): preserve application tenant in role and agent contexts
- 69386b4f8 refactor(application): 删除一次性配置迁移接口改用 SQL 回填
- d10053990 feat(agent): 将助手操作移入标题栏并完善双语提示
- 00c611f72 fix(editor): 统一属性栏文件 ID 复制入口
- 4f8e2e09d feat(editor): 精简本体设计面板并统一底部操作布局
- f16b3d506 feat(editor): 精简状态栏并展示品牌与联系信息
- 0313900d3 feat(editor): 统一控制台设计面板并清理独立抽屉
- 05fb86054 feat(agent): 重整助手面板工具栏与子代理详情
- 21e8cafa0 fix(types): 清理 Locode 集成严格类型欠项
- dff0a10f5 fix(mobile-shell): 统一原生壳标题返回、消除路由切换闪屏并完善底部安全区与locode-mobile规范
- 2d5991d34 docs(sop): retain baseline editor type-check limitation
- cfc77d235 docs(sop): record current-branch repairs and paused acceptance
- 3e0835261 fix(sop): prepare minimal APIs, structured questions and description truncation
- fa3dfb24c fix(agent): stabilize subagent completion and SOP generation
- e4a497a5f feat(log): 无 Elasticsearch 环境的日志存储轻量化替代
- 9faf25c40 style(workflow): 区分发布状态颜色并统一描述组件内边距


## cloud-v0.1.67 - 2026-10-16

- Version: 0.1.67
- Previous tag: cloud-v0.1.66
- Source commit: 4adfa7476a06d864d44ec8ce8c959d693a277804

### Notes

- 恢复应用入口默认框架，完善移动壳登录、会话恢复和无菜单入口。

### Changes

- 4adfa7476 Merge remote-tracking branch 'origin/master'
- d574ab914 fix(runtime): restore application framework and improve mobile shell sessions
- 9a626f040 feat(mobile-shell): 重做深色金标启动页并加入短暂品牌入场
- 2fda709c4 整理代码
- 1f1550245 refactor(auth): 改密自助服务接口化并合并挑战许可管理
- 2980cf781 fix(auth): support password-change grants with H2 sessions
- 76087cbb6 fix(agent): preserve authoritative run status and clarify workflow host contracts
- 132edeb32 fix(workflow): ignore generated editor identities in publication digest
- f15f918d0 docs(sop): 记录064至066修复与本轮发布证据
- 886f4dcbd fix(workflow): 校验自动接口结果并初始化执行上下文
- d2c2b54ec fix(agent): 统一数据库草稿指纹依据
- a7871933f fix(workflow): resolve department scopes without arbitrary fallback
- 3c99cf0bc fix(sop): preserve model review generation and reliable agent delivery
- 1120a741d Merge remote-tracking branch 'origin/master'
- 20cecf081 fix(agent): 修复计划自核验和重试终态并完善 SOP 生成规则
- f06b8204e Merge remote-tracking branch 'origin/master'
- 2c5ca9d7c fix(agent-ui): 删除遮挡工具栏的追加消息提示
- 9192e2e38 Merge remote-tracking branch 'origin/master'
- 15b983921 feat(mobile-shell): 新增移动端壳并接入滑动验证与自动登录
- bc41ed3c8 feat(agent): 独立选择数据库和 ER 设计文档
- a675bfa7a fix(application): 公共模块解析排除旧存储容器

## cloud-v0.1.66 - 2026-10-15

- Version: 0.1.66
- Previous tag: cloud-v0.1.65
- Source commit: ba0642d1cd0e034b3383dfe82e209cd04289b26a

### Changes

- ba0642d1c fix(build): 声明共享 MCP 与 Bridge 的核心运行库依赖
- f7fbfcc53 fix(build): 限定运行端应用类型检查入口
- 176fa1b9a fix(runtime): 应用路由中的移动页面不再挂载 PC 应用框架
- 4d8e1a752 feat(editor): 添加复制文件ID并记住 Markdown 文档视图
- f0b812d27 docs(sop): 明确数据库与 ER 文档选择的实现边界
- f79948677 docs(sop): 记录多数据库与设计文档选择规则
- 5da493511 Merge remote-tracking branch 'origin/master'
- 09e81c168 fix(agent): 修复 SOP 试点续接、运行消息与诊断
- 9f49db47d feat(workflow): 展示实例所属流程版本和用户机构名称
- d92d60650 fix(workflow): 使用流程实例最近更新时间查询待办
- 3587cf75a fix(workspace): 统一复制路径和 AI 引用的相对路径
- 4d91e7d2a style(runtime): 调整权限提示面板宽度
- 33104a119 style(editor): 调整流程节点状态颜色与搜索窗口布局
- a37cf793b fix(runtime): 统一页面与操作的登录权限反馈
- 57e337bf0 feat(gateway): 支持业务数据库事务内分配流水号
- bb05c2d42 feat(sop): 用 Markdown 计划编排指导与持续开发
- 7f0542789 fix(ui): 修复智能助手排版与拖动宽度边界
- 71ba9547c fix(i18n): 修复控制台问题空状态的中英文提示
- 2dcdaa31e chore: ignore documentation cleanup workspace
- 9b43dec1b docs: consolidate domain documentation and relocate machine assets
- b9177d40d docs: plan documentation cleanup and relocate archive schema
- 019da7d69 feat(agent): 共用已审工单API骨架并完成六项增量改进
- 20ce63541 fix(agent): 修复生成边界并完善校验诊断和中文检索
- 982107a18 test(agent): 完成数据库来源保存与必须工作收口
- b91f67a20 fix(agent): 修复审批元数据读取并完成双账号终态核验
- 489235de9 test(agent): 完成普通账号知识续轮与日志页修复验收
- 2e0b12897 fix(agent): 收紧数据库来源合同并修复PAT流程审计与父代理恢复
- a66b988ba Merge remote-tracking branch 'origin/master'
- cebf05ed8 fix(mcp): 修复公开CLI的PDF分发并记录审批暂存验收
- b78b7418f feat(workflow): 支持查询正式流程的完整原生定义
- 2d9167b94 fix(gateway): 统一 API 与流程设计连线样式
- 585275e0d fix(shenbi): 接通独立研究服务并修复流取消竞态
- 29715ec25 fix(shenbi): 保留接口图描述并记录需求草案原生保存
- 944e2b043 fix(shenbi): 完成计划进度回写并修复材料解析与审批回读
- 058d8c568 fix(agent): 修复原生根节点计划验证并保存现场结果
- 4582ac573 feat(agent): 增加原生计划验证
- 441e76500 test(agent): 回读空设计文档
- 2b7860412 fix(agent): 消除文档归属校验的启动循环依赖
- 4e9bdd21f fix(agent): 保留原生工件身份并校验发布接口合同
- abfda11dc test(agent): 验证菜单授权往返与业务方法分发
- f7a487b5f fix(agent): 修复菜单原子提交与 MCP 应用权限接线
- 96089a5c5 fix(agent): 保留精确主键并修复 Skills 更新接续
- e646bd135 fix(bubble): 接通本人待办入口并绑定动态任务身份
- 602d872cc feat(bubble): add scoped personal task summary
- 49ca2eaca test(applications): filter task navigation targets by scope
- 8b46e4d3c fix(shenbi): 接通智谱原生联网搜索
- 94afaefb4 docs(agent): record B15 F06 preflight gaps
- 690686ab7 docs(agent): record Bubble navigation and todo gap
- f8a66de12 docs(agent): record B15 F08 Bubble acceptance
- 1a2b5d9d3 fix(mcp): clarify database draft table selectors
- 8f49e70ca docs(agent): record B15 F05 responsive page validation
- 5fa25375e docs(agent): record B15 F05 CREATE API checkpoint
- 97f9c3218 docs(agent): record B15 F05 LIST API checkpoint
- c5be39d7d docs(agent): record B15 capability folder checkpoint
- 341c58881 docs(agent): record B15 server-generated request numbers
- 480b10db8 docs(agent): record B15 F05 ID generation readiness
- d4b1669ed test(mcp): verify progress baseline and lost commit recovery
- 654c9d4c6 docs: record B10 progress CAS acceptance
- 17028d143 docs: record B10 bidirectional MCP pairing
- 6b70b790f feat(workflow): 完善流程实例连线与分支进度展示
- 30da08082 docs: verify published Locode 4.1.0 pairing
- 5d012063f chore(release): 记录 MCP 与 Skills 4.1.0 正式发布
- 34e1dec36 Record Locode release deferral and current validation
- e01eed660 Update Locode 4.1.0 package evidence
- fd2485170 Record Locode 4.1.0 candidate validation
- 1561d8b69 Prepare Locode MCP and Skills 4.1.0 candidate
- a038760c6 docs: 更新 F04 当前闭环状态
- 652df3243 docs: 记录 B15 F04 设计文档原生闭环
- 936592891 fix: 支持 MCP tableDesign 工件校验与差异
- 57b7abde5 1
- 8cef8da9c test: 验证 ShenBi MCP stdio 同任务一致性
- 517a36167 docs: record MCP connection verification
- 027a75596 docs: record MCP credential and B15 scope status
- 7b2bee9e1 docs: record Bubble todo capability limit
- 1a19ed237 docs: record resumed B15 acceptance progress
- 7ee28f0e1 fix: explain charts with no plottable values
- e92340cfb docs: record F05 tool discovery limits
- 68ef586a7 docs: record F04 remote read scope limit
- 99f9bb277 fix: show honest empty state for bubble charts
- 9055a36c2 docs: record Bubble query and chart acceptance
- 5d01624cd docs: record B15 F04 and Bubble acceptance gaps
- f4d421bf8 fix(mcp): require reviewed fingerprint for table publish
- fa4dcea09 docs(agent): record B15 F04 physical validation
- 8a005578f docs(agent): resume B15 F04 validation
- 8821fd932 feat(agent): align ShenBi skills and MCP capabilities
- c57476d2c docs(agent): record B15 native field acceptance
- 0d9e0c60b docs(release): 记录认证修复云端发布与验收
- 85cf60bc8 chore: 合并云端发布期间的主分支文档更新
- d383a4908 docs(agent): record synced runtime validation
- bbb946255 docs(agent): clarify ShenBi MCP scope

## cloud-v0.1.65 - 2026-10-12

- Version: 0.1.65
- Previous tag: cloud-v0.1.64
- Source commit: 5dc7cfc342f1348a6aca9b597ce6d8fef69ea8a4

### Notes

- 回补登录验证码环境策略和安全自助改密；统一 Applications、平台登录页面及 IDE，默认开启验证码，改密仅退出本机并保留 Redis 会话。

### Changes

- 5dc7cfc34 fix(applications): 统一登录验证码策略并完善改密退出
- 210fa198e fix(auth): 回补登录验证码策略与安全自助改密
- 5de117275 feat(page): share query condition layout across runtime and templates
- 1a446cf4d docs(dev): raise local backend heap default to 6 GiB
- 8fd95ad3f feat(confirm): support vertical centering across runtime adapters
- 847f03383 fix(workflow): resolve node operator names within instance tenant
- d825f0d32 docs(dev): set local backend heap limit to 3 GiB
- 1d154f42b style(permission): compact grant rows and align group descriptions
- 96a9da973 fix(dde): release JavaScript contexts after detaching script data
- 4d141ee9c fix: 符号链接防逃逸校验限定在存储根目录内部，不再向上遍历到文件系统根
- fa871133e fix(permission): separate menu grants and refine role list layout
- 99f7d3679 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 390f95d2a docs(shenbi): 完成当前计划逐项验收与阻碍收束
- 6d5cadf13 fix: 异常处理器在响应不可写时不再补写错误响应
- 56ba4a1cb fix(applications): 切页等待期间保持已加载页面身份
- f8bcaf8ee Merge remote-tracking branch 'origin/master'
- 899ee92e7 fix: 模块 preModuleId 改为宽松父指针，不再参与写入门禁目标解析
- ede56b4e4 docs(shenbi): 登记公司续验和有界 CREATE 抽验终态
- 2bcc1cac1 fix(agent): 透传 GLM Coding 原生思考强度
- cfbcb118a fix(workflow): fit design canvas when opening flow files
- 3fa0e8286 fix(workflow): use translucent instance minimap viewport fill
- ad18820b0 fix(workflow): fit version previews and default to pan
- 27b36ccfd refactor(workflow): unify embedded instance views with designer rendering
- baa193e65 refactor(editor-ui): share standalone canvas controls and styles
- 2c44734c2 fix(runtime): correct workflow instance graph loading and execution evidence
- f74c01bf4 docs(shenbi): record origin merge and delivery receipt
- 41d06693d Merge remote-tracking branch 'origin/master'
- e80885e2e test(shenbi): record bounded create probe and native token stop
- 953126767 fix(workflow): preserve instance routes and round diagram edges
- d62d249ca Merge remote-tracking branch 'origin/master'
- 8e94b3087 docs(shenbi): record company recovery and live form validation
- 606840658 feat(sql): support explicit CLOB parameter bindings
- c7655da00 fix: Git Token 使用框架统一的 aescbc 加密
- 5e847aa12 docs: 更新当前未完成报告及环境接续顺序
- f6a033a3e fix: 合并表单必填简写与既有校验规则
- 515e9f9ee test: 核验许可取消并登记公司验收差量
- 065d481ad chore: 合并发布期间的主分支更新
- 4bb2a4b82 Merge remote-tracking branch 'origin/master'
- 749e6d5c5 fix(agent): 为单次执行增加可证明无变化的停止门
- 591a12502 docs(shenbi): 登记正式表单必填和小数验收反例
- 0eec8411e fix(sql): preserve non-paged Oracle row locks and record approval verification

## cloud-v0.1.64 - 2026-10-09

- Version: 0.1.64
- Previous tag: cloud-v0.1.63
- Source commit: 33d5bb0bbc35a53bd22989301ebda32378f72a5f

### Notes

- 更新工作流发布校验、版本管理、附件权限与 Agent；配套 MCP/Skills 4.0.0，保留 Redis 会话。

### Changes

- 33d5bb0bb chore(locode-mcp): 确认4.0.0正式发布并开放配置
- 15c364ca1 test(editor): 修正发布环境与国际化回归夹具
- d5ce66c57 test(backend): 补齐启动迁移夹具并验证中断操作恢复
- 93d6c51d8 docs(locode-mcp): 冻结最新源码4.0.0候选验收
- e65f2cf5e chore: 合并最新流程选项与运行端修复
- c89032721 fix(gateway): load flow options from API module and preserve dynamic values
- 348fe82f1 fix(runtime): use a 3px overflow scrollbar for the sidebar
- 03d27e2b5 fix(ops): 发布时可选添加就绪探针保护滚动更新
- 2bd76bc32 docs(locode-mcp): 记录4.0.0候选隔离验收与发布前提
- db681bc21 test(locode-mcp): 验证 4.0 分页发布与未知提交恢复
- b1f01b0a7 test(metadata): 通过公开接口验证 H2 表元数据
- 5a13228eb docs(shenbi): seal company runtime admission and unfinished verification
- 3b1416147 feat(locode-mcp)!: 准备原生发布与恢复契约4.0.0
- 805b8591a fix(auth): 恢复 Redis 会话与令牌默认配置
- 97b42acff test(preview): 修正附件上传夹具的节点类型
- 7b6bb510e chore: 合并最新主分支并保留运维验证改进
- f307cfa5f fix(shenbi): 支持单次请求预算与首输出超限停止
- fd3d5e0a7 Merge remote-tracking branch 'origin/master'
- 671620f77 fix(shell): 热更新复用根节点并取消过期启动
- 07a573b82 fix(shenbi): 集成工具历史投影和页面归属指导
- d194bd8ae fix(runtime): align fixed columns and restore scrollbar visibility
- 768b28eb7 fix(session): H2 会话新增属性并发写入改为 MERGE 幂等 upsert
- 2a58f5d44 refactor(config): 清理统一配置后的旧别名与读取残留
- dd8eda534 refactor(im): 清理共享聊天重构后的废弃转发与插件残留
- f87cb6217 fix(runtime): preserve menu context and keep page scrollbars visible
- 2406ec52b fix(permission): improve role management scrolling and code copying
- c3ac32ae3 docs(shenbi): replan efficiency verification from delivery and monitoring evidence
- 69750a6bd fix(agent): 修复模型目录加载失败并保留用户偏好
- 19ab73178 refactor(im): 复用聊天工作区并恢复默认连接
- e3e13d1d5 Merge current master feedback updates
- bb3a2219f feat(pm): 完善个人问题反馈与任务协作
- 37d7fe212 Merge latest master into approval platform fixes
- 298ceac02 fix(mcp): resolve uncertain workspace creates without replaying writes
- 425371cb7 feat(file-upload): support business-controlled attachment access
- ee5f0948f fix(files): enforce isolated attachment ownership and permissions
- b14ffc227 fix(gateway): match authorized roles without ordering assumptions
- 2523d7c6f fix(database): 修复初始化时序、H2 比较与 DDL 预览
- 490c31833 feat(version): 完善模板导入和数据库映射
- 0cc1ac1f9 refactor: simplify Git archive validation
- 322e2cc0f Merge remote-tracking branch 'origin/master'
- d0b77b021 feat(version): 完善 Git 保存、发布和草稿恢复
- b71e15f78 refactor(agent): 移除 AI 助手手机接入入口及专用实现
- 73911720a fix(runtime): remove bottom gap in full-height tables
- aae0dcce7 fix(workflow-layout): expose source entries for browser consumers
- 78e10dc3c fix(applications): constrain runtime outlet height and table scrolling
- 1181a4671 feat(workflow): add release history and preserve version audit
- a022dcd7b fix(workflow): validate published definitions before starting flows
- 3c0054a51 fix(resource): handle optional JDBC generation metadata
- 92625008f docs(shenbi): record bounded company acceptance and remaining gaps
- 7f1edd380 docs(shenbi): record company runtime and bounded acceptance evidence
- 7f9b0850b fix(ops): 完善后台与 MySQL 联合重启及回归验证
- 712c21889 fix(shell): polyfill crypto.randomUUID for non-secure contexts
- 7421f7028 test(config): cover combined cache and rate limiter switches
- 0682859b5 Merge application runtime and frontend cleanup updates into master
- 977549e7e feat(application): configure runtime pages and section settings
- d828624be fix(auth): use BCrypt for local MySQL login
- 7f6064bec fix(editor): align responsive layouts and console visibility
- b03f47f54 feat(pm): add runtime feedback
- 4f7b7b9a7 refactor(git): remove legacy GitLab configuration migration
- bb39583df refactor(config): centralize frontend and agent environment
- 60fab75fa fix(admin): align tab icons and dock personal settings
- 2d321c7f0 refactor(frontend): remove remaining test-only dead implementations
- 3a7681529 refactor(editor-api): use TypeScript as the runtime source
- d7cbb159d refactor(schema): remove generated JavaScript source copies
- f96d3608d refactor(frontend): prune unused dependency declarations
- 2753e8dc3 refactor(frontend): remove unconsumed APIs and disconnected panels
- abf65a385 refactor(frontend): retire test-only legacy implementations
- d6da8ff93 refactor(frontend): remove unused symbols and private branches
- 436060196 refactor(frontend): remove orphaned implementations and metadata
- 86678e0ca Merge remote-tracking branch 'origin/master'
- 04b218244 fix(rate-limit): gate rate limit filter on cache redis availability
- 5e472a630 fix(config): disable framework request rate limit
- 08be80569 docs(shenbi): record P25 company handshake blocker and retained runtime
- 7d75a5a69 docs(shenbi): preserve P24 paused restart evidence and P25 resume boundary
- a43b0e04c feat(runtime-monitor): filter API logs by execution duration
- 83bc63e3c fix(runtime-monitor): unify API execution logs across console and monitoring
- 239f6acbd feat(i18n): complete platform frontend bilingual UI
- baffbdb61 refactor(ide): simplify application picker and contextual console
- 5b793f2f4 feat(editor): unify runtime monitoring and application logs
- 3a09af20a refactor(swagger): render dynamic API contracts directly
- 08837e030 fix(documents): restore hierarchical help document maintenance
- 942141153 feat(editor): add indexed workspace full-text search
- a8b424655 refactor(editor): remove unused navigation implementations
- baa5edfab refactor(editor): detach migrated features from legacy navigation
- 44077d96d docs agent遗留问题，待现有的重构结束后再执行
- d83e47a11 fix(auth): align PAT storage with session persistence
- 3e88fc3df fix(editor): bundle shared logo and update browser page titles
- 8e101654d docs(shenbi): record controlled company runtime and paused validation
- 80568e680 refactor(editor): relocate MCP and local database toolbar actions
- 302c7b98c fix(files): normalize uploads and restore text previews
- 26abdb2cb refactor(editor): align console tabs and project file resources
- 0e462be77 refactor(editor): unify single-file transfers in version management
- 0e35d82d3 docs(shenbi): record current company MCP and Swagger validation
- 922f567cc refactor(editor): remove legacy VFS project package import and export
- 70dcefaa9 docs(shenbi): seal current company readback and unfinished acceptance
- 00393bf84 docs(shenbi): record company backend deployment with H2 sessions
- 323316c3b docs(shenbi): close bounded T11 probe and prepare company session settings
- 237f77a6f docs(shenbi): record T11 guidance trial and owner query acceptance
- 843373252 docs 任务文档编辑
- 9f5acc341 docs(shenbi): record bounded T14 run and UserA draft acceptance
- b9220aee8 fix(config): support disabling Redis cache without auth fallback
- e6adfac3c fix(editor): 修复项目版本上下文透传并提供安全重载入口
- 5d46bee82 docs(shenbi): seal current unfinished acceptance report through I132
- ba968991f docs(shenbi): preserve first API error stop and isolated source delivery
- ea3af6eb6 docs(shenbi): record manual publication and current contract evidence
- 951f9295a docs(shenbi): record original company read-only recovery and unknown
- c0cfa9715 docs(shenbi): seal single T14 author draft and unresolved admission
- 36677b8ee docs(shenbi): record loaded transport experiment and publication stop
- ead4a3bc6 docs(shenbi): record publication skill gate and trace59 cost
- 515413b35 docs(shenbi): verify published detail API negative runtime guards
- 0ef2db971 docs(shenbi): deliver complete current unfinished acceptance report
- e422ec56f docs(shenbi): retain native publication drift stop and delta cost
- 6f7bee09a docs(shenbi): close bounded authoring diagnosis with blockers retained
- 192f2c1d0 docs(shenbi): seal current published API contract evidence
- 656b4baf9 docs(shenbi): seal actual Gateway deployment and bounded readiness
- 346a7106c docs(shenbi): prioritize necessary high-value acceptance work
- 2ebdd5edb fix(dde): include application ID in generated Gateway URLs
- 4575da1b6 docs(shenbi): seal description correction and cost trace 57
- 0853aad45 docs(acceptance): diagnose canonical metadata and invalid shadow gate
- 1ca073dd0 docs(acceptance): seal media publication and author scope failure
- bd0a09187 docs(shenbi): seal two published API native fake observations
- 7bc527331 docs(shenbi): seal T06 minimum fixture API grants
- c4e850d11 docs(shenbi): record published API contract and fixture gaps
- acf246212 docs: verify native T05 T06 publication and cost55
- 46e32967c docs: seal complete Agent acceptance progress checkpoint
- 0f61993a9 test(shenbi): record real draft client validation results
- f0c203ed8 test(shenbi): seal native ontology source inventory
- f195c7ad1 test(shenbi): seal second C01 API draft inspection
- 39e5848c1 test(shenbi): record T15 no-author terminal and cost54
- d618289f9 test(shenbi): record T14 early stop and native cost53
- 64484c68b test(shenbi): seal first three C01 readonly API layers
- 87eb96050 docs(shenbi): 记录 T13 空转早停与未生成状态
- da72d75fc docs(shenbi): 记录 T12 调整失败与停止超额
- 913bc4dde docs(shenbi): 记录 T12 未写出页面及真实读取进展
- 51974234c docs(shenbi): 记录 T11 修正保存与原生收口缺口
- 1f6e81fde docs(shenbi): 保留 T11 首稿和编辑加载验收缺口
- b775fba8e docs(shenbi): 记录 T09 一次策略调整失败并转独立页面
- 1df23ca49 docs(shenbi): 保留 T09 输出截断失败和原始目标身份
- c5aab3a29 docs(shenbi): 记录 T08 定向修正收口和剩余验收缺口
- 242ef212d docs(shenbi): 记录 T08 草稿和预算超限并保留 T09 原 ID
- 4cdc93f43 docs(shenbi): 收束 T06 T07 原生保存并登记成本43
- 09cfa9efa docs(shenbi): 记录 T10 原生收束及成本42并继续双接口验收
- 716b6a72d docs(shenbi): 记录流程文件名修复部署与 T10 路径恢复验收
- 08b3dffef fix(workflow): 分离流程业务名称和工作区文件名
- eebd7549f docs(acceptance): record T10 same-ID save and workspace path failure
- d17c48ccc docs(acceptance): register deployed workflow repair and continuation policy
- 0f02b8752 fix(workflow): preserve authored intent across persistence
- ed248fa5b fix(agent): retain session ownership through host cleanup
- a6d7166e8 fix(agent): await lifecycle cleanup and clarify task page selection
- e7816de62 fix(ide): unify file sidebar and toolbar interactions
- db38841ef fix(dde): 修正 SQL 参数示例并完善验收日期校验
- 9096d6b40 fix(dde): 保留桩数据空值并修正文件移动版本守卫
- 90b09c17b fix(dde): preserve explicit nulls in API examples and JSON columns
- b96a8abc0 fix(shenbi): verify native database identities and compact interrupted traces
- e49eb5597 fix(shenbi): preserve ontology intent and allocate native database targets
- 0cf1d2fe9 test(shenbi): archive isolated local acceptance plan and checkpoint evidence
- 8f70db89e fix(identity): bound module IDs and manual input; clarify saved Markdown contract
- 9eeeb0e85 fix(admin): hide metadata for non-database resources and resource pickers
- c8338234e fix(database): close MySQL design and file recovery acceptance
- 5f329880c refactor(page): store page definitions as JSON objects
- 76f605506 docs(version): record user deferral of document push
- bfa45e63d docs(version): close limited phase-one acceptance paths
- 3689ea4f7 fix(admin): correct application resource state initialization
- c51bd422e fix(version): restore explicit native null and lazy fields
- c58ce6f39 ui(im): move member chat above settings
- 8afeb5040 docs: pause version release development and prioritize remaining acceptance
- 3da8b71d7 style(editor): highlight unpinned preview tabs
- a30e527b7 fix: refresh released versions after successful operations
- 5084ca6e6 docs: record native file version UI acceptance and download results
- 1d1e05ea7 fix(editor): fill available file version preview height
- 017d687cc feat(version): add native file history and shared read-only previews
- ebc090752 docs: record successful GitLab push after connectivity recovery
- ca8781f0a docs: preserve local UI checkpoint pending GitLab connectivity
- 560e69aca fix: constrain native Git diff panes and record browser acceptance
- 2c6041d1f docs: record complete B C source identity and database protection proof
- 9124e43b2 docs: record OA release, restore and B C acceptance
- 6ff759ff5 fix: convert workflow query references and compare current import drafts
- 899b2e041 docs: record restore completion and real B C append acceptance
- af679b374 fix(version): allow restore artifact checkpoint continuation
- 0ff8a4440 fix: align native restore comparison and preserve API runtime receipts
- 9748444f1 docs: record real OA baseline and D1 B0 remote acceptance
- 216bd86a1 docs: record workflow guard deployment and exact OA date correction
- ea94a8ab9 fix: scope workflow duplicate lookup to the business object
- f92a2954a docs: record OA alias repair and original successful request receipt
- 3bfc3341c docs: record local OA runtime repair and scope preflight evidence
- f9f873603 Validate saved publication against existing artifact references
- a6079ae7a Implement native SOURCE_ID import identity and resume local T01
- 08e030bf7 fix(version): preserve generation proof and checkpoint live OA setup
- 76fdd8cba feat(version): complete cold Git cache and import workbench flows
- 6c36664e4 feat(version): persist restore results and resume forward Git phases
- 12746d1af feat(version): implement native release import and project write gates
- b7ac9f7ca feat(version): checkpoint archive and import foundations
- 254eb807a fix(metadata): validate field types and converge native H2 schema changes
- 25abe572c fix(metadata): finish database design closeout and orphan actions
- d22828d0c fix(metadata): align shared drafts, skills and group selection
- d3b9141a2 feat(editor): remember project navigation and default to files
- ac0f8b6d3 fix(editor): truncate title bar application and tenant names
- 189fcde24 fix(metadata): align legend and constrain new table database field
- 462895fdd fix(metadata): improve group actions, database picker and toolbar layout
- 642607050 fix(metadata): unify design toolbar and publication, repair logical groups
- 706ca7a1e refactor(metadata): 删除失效链路并统一数据库设计逻辑
- d35b3a853 feat(metadata): 完成数据库表结构设计重构及页面验收
- 3bfa53916 chore(config): 补齐本地H2配置并保存待恢复检查点
- 18a35bff8 Use local H2 sessions when Redis sessions are disabled
- a0042446c 描述 数据表结构更改说明
- afdc49d8a fix(metadata): 非ASCII默认值比对归一与发布链路前端修复
- 1061269c3 docs(agent): 保存下一小批与外部依赖恢复点
- e4f460a8a fix(agent): 保留阶段历史并记录示例契约真实验收
- fc74d464f fix(shenbi): 校验示例契约并修复原生接口路由查询
- 63bdc5350 docs(shenbi): record native metadata recovery and retained contract gaps
- dc737f33d fix(agent): 规范元数据复用工作区提交并保留拒绝与回执
- b8f2da45a fix workflow node receipts and verify original partial commit recovery
- 6561cffce fix(shenbi): 拦截函数值包装并记录跨域部分提交
- 3f49892cc fix(shenbi): 拦截原生数组表达式截断并记录 glm 对照
- c00f406d2 fix(shenbi): 补齐原生流程发布和空值回读合同
- 064211f9a fix(agent): 未知工作区提交持久化并先回读原始回执
- 3f2bfae1a test(agent): 确认真实浏览器检查点停止并区分任务与接续输入证据
- 44fad1baf fix(agent): 前置发布技能检查并记录浏览器旧合同反例
- 5036a6fe6 test(agent): 验收数据库运行语义并记录真实模型反例
- d60f75e9f fix(agent): 保留限流截止时间并验收六类恢复组合
- c9801a49d perf(agent): 按真实排名复用重复文件读取正文
- 83e6b8fc6 fix(agent): 按明确检查点停止批次并保留完整任务分母
- f5aff28ea Merge remote-tracking branch 'origin/master'
- b5348b5f7 fix(agent): 约束重复发布预览并保留确认与回读证据
- 938e2729a 描述 数据表结构更改说明
- cbacd7015 fix(metadata): 表发布状态收敛修复与发布拦截死锁解除
- edf0306b0 docs(agent): 收束当前优化范围到明确收益与必要验收
- ef9a04822 perf(agent): 分页草稿差异并缩减上下文回显
- 1d3df08db docs(agent): 记录真实发布与有界续跑验收
- 32434666e feat(agent): 补齐草稿发布与版本回读闭环
- e06c51787 perf(agent): 文件树分页去重并保留完整身份分母
- 76c442ef2 feat(agent): 归因具体工具上下文并保留完整结果分母
- f364a74c1 fix(agent): 补齐合法枚举反馈并明确接口请求体契约
- b63da9825 fix(shenbi): 预检接口说明并复审剩余优化投入
- b779b9004 docs(shenbi): 保存审批暂存阻碍与最小授权提案

## cloud-v0.1.63 - 2026-09-30

- Version: 0.1.63
- Previous tag: cloud-v0.1.62
- Source commit: be7058642b6c66d224d7aae6d22909fc2a3eacbb

### Notes

- 工作流布局均衡紧凑、手工保护与局部整理；MCP 和 Skills 3.0.0 版本提示同步

### Changes

- be7058642 test(shenbi): 补齐五域接口版本与账号验收证据
- 576df6338 chore(locode-mcp): 确认 3.0.0 npm 发布与安装验收
- 89786c668 feat(locode-mcp)!: 发布工作流布局与技能契约 3.0.0
- c2208d9c3 chore(workflow): 同步主分支最新协议修复
- 1c58e6ae2 test(database): 对齐草稿回读失败的部分提交断言
- 16c801302 chore(workflow): 合并主分支更新并集成布局优化
- e6339621e fix(shenbi): 隔离协议拒绝响应并保留原始审计
- 0859dd53d fix(shenbi): 恢复被旧拒绝草稿阻塞的同步队列
- 8589aeac3 fix(database-er): 反向工程对话框与画布文档格式恢复修复
- b0671beee fix(metadata): H2 发布链路修复与新建草稿标识符统一大写
- 11da27bf5 fix(config): ES cluster-name 修正为实际集群名 locode
- cb2df7692 fix(shenbi): 对齐流程模块字段和暂存诊断
- 2eabc5aa5 fix(database): 恢复草稿回读失败的部分写入错误
- 36e4aa05d fix(shenbi): 限定参数恢复指令的生效轮次
- 00d4296e5 docs(shenbi): 更新剩余优化计划并恢复五域评测
- dda1d8b86 docs(shenbi): 记录五域评测恢复与上下文预算缺口
- 5e412e18e fix(resource): 按保存的资源身份读取数据库连接
- 57a87cdbb fix(metadata): 消除 MetaDataManager 与 TableBatchManager 循环依赖
- 9af9d5f6b 整理代码
- 34bf62fba refactor(metadata): 合并 TableBaselineManager 入 TableBatchManager 并内联发布回执管理
- 92a6bccd7 refactor(metadata): 发布状态对比复用待发布 DDL 判据，移除基线表持久化
- ab3351c49 feat(locode-mcp): 统一布局候选接口与技能保护规则
- c6bd14d46 feat(workflow): 预览局部整理并保护手工布局
- 75e7bdfd5 feat(workflow-layout): 支持均衡紧凑与固定选区约束
- 2d6d42a8b fix(editor): 合并远端更新并修复跨文件脏标记
- 8e6d6626c feat(locode-mcp): 统一工作流布局工具与技能生成规范
- 40fd74165 feat(workflow): 支持可撤销的端口折线编辑与布局持久化
- 158cada78 feat(workflow): 抽取共享布局引擎与几何校验
- 9b2adf10f fix(editor): 修复草稿恢复后的冲突残留与跳过提示
- 69792365b fix(locode-mcp): 统一工作流拓扑校验与技能规则
- d43935f57 fix(ontology): 恢复物理快照表建模候选回退；修复阶段5最佳实践测试路径
- 58153b133 fix(workflow): 限制普通节点单出线并调整审批分流
- 9c235ed7b perf(ontology): 依赖索引发布时全量重建，仅保留最新版本
- 361f0323f fix(ontology): 右侧属性面板无法录入中文——跨树面板自由文本统一非受控
- d52a9cd25 refactor(ontology): 发布流程简化——删预检与令牌、评审连发、技术检查点击驱动
- e02ff3fb3 fix(workflow): 统一紧凑节点样式并修正布局端口
- 1353f3450 fix(ontology): 校验链路四项修复——保存后假脏死循环、列表跨编辑保留、IME、未实现标记
- 8457cbd00 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- a5320d9fc 微调
- 4dffb52f6 fix(editor-core): 同步 renderer tab 保存后的宿主 EditorState 脏标记镜像
- 206dab108 docs 整理PPT文档
- 30e7f113d feat(ontology): 诊断分级展示与分类批量修复
- c9f02793b feat(project-stats): 接口活跃/失败调用排行改为纵向柱状图
- 24ca2b06f merge: 合并远端 master 并保留表结构改造
- 3c27422ca fixs(bug)修改获取路由接口列表错误
- 454c97fea docs(agent): 区分本体语义身份与文档存储身份
- 7e8db0755 perf(agent): 精简数据库上下文并保留完整分页证据
- 82bdd6f7d fix(agent): 限定工作区检索范围并记录本体生成证据
- 14ef4608c fix(agent): 统一工作区本体文件后缀并记录实测恢复
- 7f33cafad 更改H2内置数据库前缀为\_H2
- d36fe5301 fix(database): 贯通索引发布与独立回读验证
- 0df2ac114 fix(agent): 去掉文件读取中的重复文档正文
- bee4be256 docs(agent): 记录读取恢复实测与需求覆盖缺口
- 72978d9cb fix(agent): 明确完整读取恢复并按实际范围判定
- 58f0f9122 docs(agent): record live module creation and recovery evidence
- 417ade4e4 feat(agent): create business modules with stable identity and readback
- 975830f18 fix(shenbi): 提前拒绝文档类型冲突并记录五域评测证据
- b3e82bf88 docs(agent): 记录五域评测恢复与独立回读边界
- 06cc7613c fix(agent): 核对文档回读身份并保留模块范围
- 07239b699 docs(agent): 固定五域纵向评测需求与验收分母
- cb6354b0b feat(agent): 绑定本体草稿版本与后台语义诊断
- 4d635075c feat(agent): 绑定真实成果身份并核验跨域字段引用
- 626d14d17 feat(agent): 从权威计划核对完整需求分母
- cb1a275b5 feat(agent): 绑定跨域上游版本并局部重开失效证据
- 9eac5426f test(metadata): 补充隔离回归与分层迁移说明
- 9dcc2cc9f feat(agent): 增加数据库三层差异与表行为验证门禁
- ee9ba12b7 feat(metadata): 接入工作区保护并适配管理员与 MCP 操作
- c8606abf7 refactor(database-er): 统一多库文档身份与共享草稿生命周期
- 783246b04 refactor(metadata): 分离反向工程与草稿恢复并建立正式基线
- a1c44ee4e fix(agent): 按JDBC标识符规则核验真实表身份
- 93a43bb5c feat(agent): 增加严格物理表结构回读与约束证据
- 80b1e877e Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 4761bf239 feat(resource): checkVersionField 统一兼容属性名与列名并修复乐观锁静默失效
- 42ec7e310 feat(agent): 接入数据库原生分层验证与完整结构验收
- 08305f87c Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- a02374b0b docs(metadata): 补充两配置字段的等价简写形式与 AI 生成标准格式
- 5c581e02b fix(agent): 严格核对数据库草稿回读并更新接续计划
- 95cd95b0a Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 8733eba45 docs(metadata): 补充 MetaTable 逻辑删除标志与乐观锁版本字段格式规范
- 92fc7d36b test(agent): 记录独立接口生成验收通过及真实用量
- 379d6b338 fix(agent): 逐项审计响应契约并消除验收漏检
- a56e493ff fix(skills): 明确响应描述数组并记录独立失败样本
- 667ce8e2a fix(skills): 明确响应状态码类型并保留真实复测证据
- 8990a23e8 test(agent): 固化接口生成前向验收并补齐契约指导
- 8ea141bf9 fix(agent): 保留历史工具失败与未执行状态
- ebd34ad3f feat(agent): 精简常驻任务账本并提供分页证据查询
- 720ecfbbe refactor(agent): 删除旧账本迁移并校验任务范围完整性
- c7276baab feat(agent): 限制无变化的重复读取并保留回读能力
- 43b046448 feat(agent): 为资源发现增加分页和定向筛选
- f5c4d4e57 refactor(skills): 按接口任务加载资料并统一契约语义
- 41aed49ae docs(skills): 统一ID分配规则并删除错误重复配方
- 737275f90 fix(agent): 精确发现工具并避免无关上下文扩张
- cb8b9fc28 refactor(agent): 精简逐轮上下文并按需加载测试配方
- 561838bfe fix(agent): 约束技能资源路由并补齐读取来源
- abd52e1a0 feat(agent): 按需读取应用正文并分页发现成果
- 6cd85f58c 表结构改造需求文档
- 274d90acc feat(agent): 共享工具发现并按需发送 Max 领域 schema
- 27571c625 fix(agent): 保留语义疑点解决审计并重新验证成果
- ff725c136 feat(agent): 按参数与错误证据退避重复失败工具调用
- 39f4f37b0 refactor(skills): 按需加载跨域映射与运行验收配方
- befc8a08b fix(skills): 统一后台身份规则并删除短ID兼容校验
- 679092f76 fix(agent): 防止冷却目标占满批次验证名额
- 574df7702 fix(agent): 分离接口响应语义并按真实结果验收负例
- 90bfd3aea fix(agent): 按接口版本预检请求体并记录执行阶段
- 55ca7f422 feat(agent): 展示上下文来源分项并区分未测量状态
- e3ee32173 fix(agent): 统一 Pi 出站上下文来源计量与压缩后快照
- 82cb86c52 refactor(skills): remove legacy migration and preserve unmanaged files
- 1485b318a refactor(skills): route remaining domains through focused references
- 12190714d refactor(gateway): remove redundant loop source compatibility field
- c2772a07d fix(skills): detect generated contract content drift and preserve usage guidance
- 245f36aff Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 79563a686 refactor(resource): 删除无消费的 updateCheckTimestamp 字段
- 802d752ba fix(agent-pi): 保留批量账本并接入回读完成门禁
- e32229244 refactor(skills): 按场景拆分数据库流程与本体资料
- 38ce2f792 perf(agent-pi): 共享参考正文投影并保持压缩后全文可见
- ee048a283 perf(agent-pi): 按当前完整上下文去重技能正文
- 2d76f0918 test(agent): 统一工具规模基准并稳定权限超时回归
- 0791c970b Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 7744b2a9f docs(claude): 同步 IM 能力位置至 packages/im
- ed8af1dda fix(application): 项目统计排除逻辑删除的接口/页面/流程
- 87ef431c2 fix(agent-pi): 恢复资源真实重读并删除无效缓存机制
- 2733b562a perf(agent-core): 仅在当前请求中去重完整MCP资源正文
- 800cffb49 fix(agent-ui): 对齐测试契约并修复折叠思考滚动触发
- adde8ec4a refactor(api-doc): 从动态接口元数据生成展示与导出
- e1847d53d feat(agent-core): 按实际出站上下文记录来源占比
- 2c68ec119 fix(agent-hosts): 补齐调度和调试可见性事件处理
- 8fd906941 fix(shenbi): 统一接口契约元数据并移除旧Swagger工具
- 6f9ad2218 refactor(skills): 精简高频入口并按场景加载参考资料
- 424cc4f1a docs(agent): 将上下文瘦身与技能库整理纳入首批计划
- f2fbd130b perf(agent): 避免重复注入当前上下文中的技能正文
- e99e94edf fix(agent): 退避期间使变更成果的旧验收状态失效
- 48b245c8c docs(agent): 归档长任务观测证据与能力增强计划
- 71178189e fix(gateway): 保留请求体类型的缺省与显式值语义
- e934efa32 fix(agent): 加固长任务验证恢复与运行诊断
- 015d40aff docs: retain Agent observation checkpoint before service refresh
- b7c84b004 fix: avoid repeated conflict copy suffixes during recovery
- 581b3b84e docs(sync): 记录合并版本加载及零冲突回读证据
- e49e1725f merge: integrate upstream sync coordination and protect stale acknowledgements
- f3f5fc37e fix(sync): reconcile agent drafts and canonical directory identities
- 0fe8c5c8a fix(deploy): 固定 Harbor 上传端点并隔离推送认证

## cloud-v0.1.62 - 2026-09-24

- Version: 0.1.62
- Previous tag: cloud-v0.1.61
- Source commit: 8f4a24a6701d369ad7921082cc432028de2433ef

### Notes

- 工作区同步与 Agent 更新：
- - 修复无关工作区版本变化导致同一文件冲突记录重复累积；保留原始版本证据，按受影响文件展示。
- - 内置 Agent 暂存前完成已保存文件同步，使用一致的正文、远端身份与版本，修复自身写入的假冲突。
- - 合并已确认提交回执的冲突清理、数据库资源元数据、Agent 长任务核验和 MCP 权限修复。
- - 内置聊天隐藏固定上下文面板与事件数量，浮动/停靠按钮移至最左侧。

### Changes

- 8f4a24a67 merge: 合入运行时系统选择器应用上下文修复
- 23b6a045d merge: 整合同步恢复、Agent 长任务与权限修复
- 758da5819 fix(runtime): pass application context to system pickers
- 31228bf6c fix(sync): 去重冲突并衔接 Agent 提交与本地同步
- 407d1061a fix(sync): reconcile confirmed metadata observations after merge
- e9aa6037d merge: 整合同步恢复与 ShenBi 长任务能力修复
- b255fc91f fix(shenbi): strengthen long-task execution, skills and sync diagnostics
- e08c5e767 fix(mcp): allow draft execution, ontology reads and test statistics
- ac868086a fix(模型适配): 支持 DeepSeek Flash 别名的思考参数
- 1d8488a13 fix(智能助手): 修复批量接口校验的上下文与草稿保存问题

## cloud-v0.1.61 - 2026-09-24

- Version: 0.1.61
- Previous tag: cloud-v0.1.60
- Source commit: f3165b8e16cf90def8b8a988c368f1f138b85c6b

### Notes

- 修复数据库删除后本地残留状态持续显示“待恢复”的问题。
- 草稿同步与恢复面板增加单项“清理本地残留记录”和“清理所选残留记录”；清理前核实完整远端目录与文件身份，备份现有内容和元数据，再原子移除残留节点、同步任务、冲突与基线。
- 保留旧标识写入防护；身份不明、远端文件仍存在、正在编辑/保存或提交结果未知的文件不清理。普通远端恢复不自动清理缺失文件。
- 修复清理后定向入口重新显示旧文件的问题；隐藏恢复区记录显示数据库名称；同步面板入口明确标为批量处理。
- 本次不修改后台数据库，不发布业务页面或接口，不发布 MCP/skill。

### Changes

- f3165b8e1 fix(workspace): clear deleted file residues with atomic backups

## cloud-v0.1.60 - 2026-09-24

- Version: 0.1.60
- Previous tag: cloud-v0.1.59
- Source commit: c048018c73f4ae5747c7edb5585e35120af905ed

### Notes

- 修复文件显示待同步但同步队列为空的问题，统一检查文件、正文、持久同步状态和任务，展示具体原因与待恢复数量。
- 补全缺少本地正文时的远端恢复入口，支持选择文件批量恢复；保留可用正文、元数据及版本基线备份，继续执行版本和编辑保护。
- 发布中心和文件树直接显示待恢复文件并定位处理入口；已确认同步的资源不再被无关的残留待恢复文件阻塞。
- 发布状态由后台核对草稿和正式版本；缺少可靠后台结论时显示“发布状态待确认”，不再由本地待同步状态推断“未发布”。
- 修正受保护草稿被误报为 Manifest 独有的问题。恢复草稿不自动发布页面或接口，不清空浏览器数据库或删除用户草稿。

### Changes

- c048018c7 fix(workspace): recover orphaned draft sync states safely
- 9e989e6d7 fix(www): restart occupied applications port in preview launcher
- 7ec4bdedb fix(preview): 固定开发端口并清理本工作区旧预览服务
- 3a8334077 feat(engine): 支持嵌套页面骨架加载和弹窗居中配置
- 2fde68af7 docs(workspace): 记录后台镜像48部署与线上验证结果
- a57873ac1 docs(workspace): 补充云端发布与界面验证记录

## cloud-v0.1.59 - 2026-09-24

- Version: 0.1.59
- Previous tag: cloud-v0.1.53
- Source commit: 15f874234236048bc97e0d76a4f1ee8c52562c19

### Notes

- 同步冲突增加完整路径、搜索筛选、跨页全选及批量处理，保留版本检查、恢复副本和未保存保护。
- 修复业务菜单及登录页的页面选项缓存，旧绑定可重新选择，继续保存工件 ID。
- 增加 Workspace 与后台双向一致性检查；该功能需配套部署本次后台版本后使用。

### Changes

- 15f874234 chore: 合并主分支最新嵌套页面运行时修复
- dfd9e0546 fix(permission): 修复菜单页面绑定选项无法刷新
- e00d144a8 fix(workspace): 完善目录一致性检查与批量冲突处理
- 21d5a5cbd fix(engine): inherit host fetcher in nested Model runtimes
- c3a1099f7 fix(workspace): 修复文件排序引发的发布状态误判
- 0a0ae3821 fix(agent): 隐藏文件引用的 workspace 前缀
- 0c50e0e49 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 81f486323 chore: 发布 cloud-v0.1.58
- 587930695 test: 固定同步恢复测试中的冲突前提
- fb3f7a58f fix: 完善草稿同步冲突恢复并改造 ER 表数据编辑
- 7997d61a4 fix(ui): lock existing dictionary codes and space chart labels
- b5156d94a chore: 发布 cloud-v0.1.57
- 0261ecab4 feat(编辑器): 优化静态诊断展示与应用预览导航
- 8ebe7183d feat(IM): 支持应用内聊天入口位置配置
- 2fd6cfb61 chore: 发布 cloud-v0.1.56
- c1947bb82 fix(im): gate background connections behind disabled-by-default switch
- 9037505ea merge: 同步 master 最新应用内聊天交互更新
- e502b48f8 merge: 同步 master 的 MCP 状态上报超时修复
- 695ebdb87 fix(助手): 修复 clear 命令未重置会话上下文
- d4a4db26c feat(即时通讯): 支持应用内聊天按钮与窗口独立拖动
- 591017caa fix(mcp): 为状态上报增加超时保护避免阻塞工具调用
- ef965b048 merge: 同步 master 最新悬浮助手交互更新
- 16b38246e merge: 同步最新 master 并保留业务助手增强
- 55b57f8e3 chore: 发布 cloud-v0.1.55
- d20a1966c feat(助手): 支持悬浮聊天按钮拖动并防止误点击
- 6e2bdf993 chore: 发布 cloud-v0.1.54
- 6d7bbf8e4 feat(运行端): 整理用户菜单并支持助手浮窗拖动
- 3226fd1a2 fix(mcp): 修复浏览器加载 React 页面校验时的白屏问题
- 2a28ba658 feat(业务助手): 增强动态能力发现与页面参数契约检查
- 68119c7a5 feat(engine): support tooltip headers and styled Excel table exports

## cloud-v0.1.58 - 2026-09-23

- Version: 0.1.58
- Previous tag: cloud-v0.1.57
- Source commit: 587930695b517d05b02612c273d2b2df72163780

### Notes

- ER 表数据支持行内编辑、多行暂存后统一保存，以及新增、删除统一暂存；记录与长文本预览改为可调整大小的详情栏。
- 修复表格高度、横向滚动条和分页可见性，优化预览／编辑／删除按钮，并增加离开保护、部分失败和结果未知时的核对入口。
- 修复草稿长期待同步、连续保存假冲突与冲突处理后再次冲突；明确阻塞文件和原因，提供版本比较、保留本地、接受远端及恢复副本。
- 后台兼容历史内部模块归属，完善提交回执与正文版本校验；同步纳入 MCP／Skills 2.0.1 的恢复流程。
- 合入字典编码锁定及图表标签间距优化。

### Changes

- 587930695 test: 固定同步恢复测试中的冲突前提
- fb3f7a58f fix: 完善草稿同步冲突恢复并改造 ER 表数据编辑
- 7997d61a4 fix(ui): lock existing dictionary codes and space chart labels

## cloud-v0.1.57 - 2026-09-23

- Version: 0.1.57
- Previous tag: cloud-v0.1.56
- Source commit: 0261ecab447545d2e077c7e572aa19ca5ccf2982

### Notes

- 应用内 IM 支持左下、右下与顶部入口配置；隐藏页面/API 静态诊断展示，新增应用草稿预览与返回租户工作台入口，修复移动端预览 hash 地址。

### Changes

- 0261ecab4 feat(编辑器): 优化静态诊断展示与应用预览导航
- 8ebe7183d feat(IM): 支持应用内聊天入口位置配置

## cloud-v0.1.56 - 2026-09-23

- Version: 0.1.56
- Previous tag: cloud-v0.1.55
- Source commit: c1947bb823378685dafcb9fd97cc226fd8933f37

### Notes

- 应用内 IM 入口按钮与聊天窗口支持独立鼠标拖动，未读角标跟随移动，同一应用内保留位置，兼容手机全屏与键盘操作。

### Changes

- c1947bb82 fix(im): gate background connections behind disabled-by-default switch
- 9037505ea merge: 同步 master 最新应用内聊天交互更新
- e502b48f8 merge: 同步 master 的 MCP 状态上报超时修复
- 695ebdb87 fix(助手): 修复 clear 命令未重置会话上下文
- d4a4db26c feat(即时通讯): 支持应用内聊天按钮与窗口独立拖动
- 591017caa fix(mcp): 为状态上报增加超时保护避免阻塞工具调用
- ef965b048 merge: 同步 master 最新悬浮助手交互更新
- 16b38246e merge: 同步最新 master 并保留业务助手增强
- 2a28ba658 feat(业务助手): 增强动态能力发现与页面参数契约检查

## cloud-v0.1.55 - 2026-09-23

- Version: 0.1.55
- Previous tag: cloud-v0.1.54
- Source commit: d20a1966ca75192b1517a5d48519b831a5cea8cb

### Notes

- Agent Bubble 的 FAB 按钮支持独立鼠标拖动、视口边界限制与当前页面内位置保留，拖动松手不误触聊天开关。

### Changes

- d20a1966c feat(助手): 支持悬浮聊天按钮拖动并防止误点击

## cloud-v0.1.54 - 2026-09-23

- Version: 0.1.54
- Previous tag: cloud-v0.1.53
- Source commit: 6d7bbf8e4ffb4c6570705e38d6fa744941a1b5c5

### Notes

- 运行端移除反馈入口、主题设置移入用户菜单，Agent Bubble 支持鼠标拖动并保留当前页面内位置。

### Changes

- 6d7bbf8e4 feat(运行端): 整理用户菜单并支持助手浮窗拖动
- 3226fd1a2 fix(mcp): 修复浏览器加载 React 页面校验时的白屏问题
- 68119c7a5 feat(engine): support tooltip headers and styled Excel table exports

## cloud-v0.1.53 - 2026-09-23

- Version: 0.1.53
- Previous tag: cloud-v0.1.52
- Source commit: 81571154141f4aa6084b59d4da4ac3c6405d77dd

### Notes

- 修复空白页面选中根容器后组件无法拖入画布的问题。
- 区分新增组件和已有节点移动，恢复根容器及子容器落点。
- 补充连续拖动回归及 iframe、普通画布缩放后的真实浏览器验证。

### Changes

- 815711541 fix(编辑器): 修复空白页面组件拖入画布失败
- ec1594396 merge: 合并最新 master 并保留 P5 会话分页改动
- c61dbc7f3 feat(业务助手): 完善 P5 会话恢复与分页并取消历史额度
- e557b1c07 fix(preview): 检查运行服务与编辑器后端目标一致性
- 65f58c936 fix(preview): 修复启动依赖构建与统计图表高度自适应
- 48b898c94 fix(agent): 补齐 AgentBubble 默认 Profile 契约与技能指引
- 8dd0bdf44 feat(业务助手): 完成 P5 多事项切换与恢复首批验收
- a04c82398 fix(认证): 容错读取缺少必需字段的 Redis 会话

## cloud-v0.1.52 - 2026-09-22

- Version: 0.1.52
- Previous tag: cloud-v0.1.51
- Source commit: 2c74f077f365a8cbcd38e509672f10ab5784700a

### Notes

- 修复上下文重复计数和无效压缩，支持 Go 模型百万上下文并展示实际输入用量

### Changes

- 2c74f077f fix(智能体): 修正上下文计数与压缩并适配百万上下文

## cloud-v0.1.51 - 2026-09-22

- Version: 0.1.51
- Previous tag: cloud-v0.1.50
- Source commit: 1fca87be255f7e2aae9a60fe5ee5adaf7ac93256

### Notes

- 修复 Go 模型会话请求头，为 deepseek-v4.1-flash 与 mimo-v2.6-flash 启用图片输入，并修正生产 Go 服务地址

### Changes

- 1fca87be2 fix(智能体): 补齐 OpenCode Go 模型请求的会话标识
- 35f48b578 refactor(即时通讯): 删除废弃的独立 IM 门户
- cfc0d5b79 Merge remote-tracking branch 'origin/master'
- c5020a0f6 refactor(im): 移除旧独立 IM 的业务助手接入
- 935d386b8 chore(发布): 同步远端更新与 cloud-v0.1.50 发布记录
- 6341a3225 工作流文档最佳实践迁移
- 054a27b84 merge: 合入业务助手 P3 阶段成果
- 0cecdd1fa feat(agent): 完成 P3 统计分析与业务进度验收
- 00d9d906b feat(agent): 支持统计补参与连续分析快照复用
- 7b47652e7 feat(agent): 增加真实统计分析卡片与会话恢复

## cloud-v0.1.50 - 2026-09-22

- Version: 0.1.50
- Previous tag: cloud-v0.1.49
- Source commit: a45cf672231a57d406aee415dfadba12fa84b6be

### Notes

- 应用设置新增即时通讯开关，默认关闭并保留已有配置。
- 应用运行端支持桌面聊天浮窗、移动端全屏、租户通讯录、群聊、附件与站内消息提醒。
- 共享账号会话与未读状态，完善重复消息去重、可见性已读、重连校准、账号切换清理以及 AI 入口避让。

### Changes

- a45cf6722 docs(数据库): 记录表数据发布与大库代理修复验收
- 21de8f360 feat(即时通讯): 支持应用内聊天与消息提醒
- 48c3a31cf chore(发布): 合并数据库缓存修复与 cloud-v0.1.49 记录
- 873999d65 fix(数据库): 保留隐藏上下文的本地文件身份
- e649efef7 chore(发布): 合并数据库上下文修复与 cloud-v0.1.48 记录
- 315151745 fix(数据库): 按正文识别中文名称资源上下文
- 055a4bdc1 chore(发布): 合并数据库状态修复与 cloud-v0.1.47 记录
- 0c77dc230 test(数据库): 验证共享文件扫描快照持久化边界
- 214512340 fix(数据库): 支持共享目录设计文件解析资源绑定
- 9d9868935 fix(数据库): 避免未登记物理表误显示为已同步
- 62b1fd858 chore(发布): 合并数据库数据编辑与 cloud-v0.1.45 记录
- 1496c38b8 feat(数据库): 修复表数据入口并支持类型化数据编辑
- f9d4af173 docs(验收): 记录空副本提示清理上线结果
- 8fa534de3 chore(发布): 合并空副本提示修复与 cloud-v0.1.44 记录
- f47af30f3 fix(同步): 安全清理无正文的历史本地副本提示
- baf2c9c4f docs(验收): 记录后台文件找回发布与生产补回结果
- 06f500c11 chore(发布): 合并文件找回验收修正与 cloud-v0.1.43 记录
- 6c67c42d2 fix(文件): 兼容找回接口省略根目录字段并同步提示语言
- f29eb0e4d fix(工作区): 优先提示已删除对象的回收站状态
- 97e605a79 chore(发布): 合并文件找回功能与 cloud-v0.1.42 发布记录
- eb1a997ac chore(合并): 同步远端更新并保留文件找回功能
- ea46e9896 feat(文件): 增加后台文件找回面板并保护本地副本
- 391031a7d feat(工作区): 支持后台文件安全核对与目录补登记
- 2683279d6 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 7035c4175 fix(workspace): manifest 孤儿节点容错修复，不再阻断 commit
- ad59ec543 fix(agent): 完善业务补参与流式回复体验
- 1bd6fa96d docs(mcp): 记录 2.0 云端上线与浏览器验收结果
- 47d7c5fbb merge: 合并 MCP 2.0 云端正式发布记录
- 823f49e8f docs(mcp): 标记 2.0 正式发布并保留早期候选记录
- 5e5222ebf merge: 合并业务助手更新并保留 MCP 2.0 发布记录
- 88716fa72 Merge remote-tracking branch 'origin/master'
- a8aff2c29 merge: 合并P2业务助手开发与验收
- 4ef322ad7 docs(mcp): 记录 2.0.0 候选本地验收结果与发布步骤
- 5722db067 docs(assistant): 暂缓运行期本体接入并明确后续评估条件
- d506b4f7d feat(assistant): 完成P2办理验收与IM应用切换
- 0ebd33c09 feat(assistant): 完成P2历史复用与复杂参数页面降级验收
- 268662908 feat(assistant): 完成P2批量办理与异步受理阶段验收
- 0dddee3aa fix(assistant): 补齐生成诊断和 P2 双引擎及真实写入验收
- 28c7bd2a9 feat(assistant): 完善 P2 页面参数、对象选择与真实链路验收
- a50640778 docs: 明确菜单导航与页面打开独立能力并记录P2基础验证
- a2e8e2de7 docs: 重订业务助手双入口设计与P2研发计划

## cloud-v0.1.49 - 2026-09-22

- Version: 0.1.49
- Previous tag: cloud-v0.1.48
- Source commit: ebdee5b6657cfd56714c1d8059a540d55bacb1f1

### Notes

- 修复隐藏数据库上下文不能按本地文件 ID 读取导致资源绑定误清理、同步预览无结果的问题；保留隐藏状态及恢复副本隔离规则。

### Changes

- ebdee5b66 fix(数据库): 保留隐藏上下文的本地文件身份

## cloud-v0.1.48 - 2026-09-22

- Version: 0.1.48
- Previous tag: cloud-v0.1.47
- Source commit: 631b5a241cd98d538118b4e99c05d2a7db53dfa9

### Notes

- 修复中文文件名的历史数据库上下文无法进入同步预览；按有效文档类型解析资源 ID 并校验当前应用绑定。延续数据库首次加载提示、准确同步颜色、表数据增删改查及类型化编辑。

### Changes

- 631b5a241 fix(数据库): 按正文识别中文名称资源上下文

## cloud-v0.1.47 - 2026-09-22

- Version: 0.1.47
- Previous tag: cloud-v0.1.46
- Source commit: a663988f83d1dfa94e4a8643f3a4e22db06ec022

### Notes

- 修复共享目录数据库设计文件缺少旧本地绑定时无法打开同步检查的问题。
- 按合法数据库设计正文解析资源引用，并重新校验当前应用资源归属。
- 保留原共享文件ID和本地工作副本，沿用既有结构扫描缓存，不自动执行同步、发布或业务数据写入。

### Changes

- a663988f8 fix(数据库): 支持共享目录设计文件解析资源绑定

## cloud-v0.1.46 - 2026-09-22

- Version: 0.1.46
- Previous tag: cloud-v0.1.45
- Source commit: 40f29e5c4a8d910b232d84dac74d112fe28f1f9b

### Notes

- 补充修正数据库画布状态：只存在物理库、未登记元数据的表显示灰色未对齐，不再默认显示蓝色已同步。
- 保留正常已同步表的蓝色与表数据操作，未对齐表提供已有单表元数据检查同步入口。
- 不修改表结构、业务记录或后台元数据登记。

### Changes

- 40f29e5c4 fix(数据库): 避免未登记物理表误显示为已同步

## cloud-v0.1.45 - 2026-09-22

- Version: 0.1.45
- Previous tag: cloud-v0.1.44
- Source commit: 42ee18984041139e51d01ae6e149a931a171889c

### Notes

- 数据库设计打开时立即显示加载进度，失败可重试，旧请求不会覆盖新资源。
- 修复蓝色已同步表受旧缓存影响而隐藏表数据入口的问题，按资源重新核对正式表ID。
- 新增表数据查询、筛选、分页、记录新增编辑删除，支持复合主键、中文字段名及按字段类型编辑。
- 数据写入复用现有后端接口，保护主键和只读字段，超时保留表单并要求刷新核对。

### Changes

- 42ee18984 feat(数据库): 修复表数据入口并支持类型化数据编辑

## cloud-v0.1.44 - 2026-09-22

- Version: 0.1.44
- Previous tag: cloud-v0.1.43
- Source commit: 76d1c3cb1b5063733b95b9c618563c08da59ba6c

### Notes

- 修复文件找回后空本地副本冲突无法处理的问题。
- 增加清理空副本提示，事务核对正文、同步任务和冲突；保留旧版本的发送保护，不删除文件正文。

### Changes

- 76d1c3cb1 fix(同步): 安全清理无正文的历史本地副本提示

## cloud-v0.1.43 - 2026-09-22

- Version: 0.1.43
- Previous tag: cloud-v0.1.42
- Source commit: 591992a401d5aa6c4828af726cc1efbb3325e70a

### Notes

- 修复后台省略根目录空字段时找回请求无法提交的问题；找回原因跟随界面语言，配套后端优先提示回收站记录。保留严格校验、未保存内容和已有冲突。

### Changes

- 591992a40 fix(文件): 兼容找回接口省略根目录字段并同步提示语言
- afb890117 fix(工作区): 优先提示已删除对象的回收站状态

## cloud-v0.1.42 - 2026-09-22

- Version: 0.1.42
- Previous tag: cloud-v0.1.41
- Source commit: 4f9992690a46969349348dda20187d26e7f3f505

### Notes

- 新增找回后台文件：预览核对页面、接口、流程及文档，安全补齐共享目录；补回后完整刷新目录，保留未保存内容、冲突和待同步副本。后端增量接口配套发布，不自动发布业务文件、不恢复回收站记录。

### Changes

- 4f9992690 feat(文件): 增加后台文件找回面板并保护本地副本
- 504853c05 feat(工作区): 支持后台文件安全核对与目录补登记

## cloud-v0.1.41 - 2026-09-22

- Version: 0.1.41
- Previous tag: cloud-v0.1.40
- Source commit: 70a435cfd8a061de801edcfe71b05e2f32f8b0cf

### Notes

- MCP 与 Skills 2.0.0 完成 npm 官方安装包验收，开放连接向导的令牌创建与配置复制；配套后端已更新租户发现接口。

### Changes

- 70a435cfd chore(mcp): 发布 2.0.0 并开放客户端配置
- 8d63b2493 fix(mcp): 对齐 2.0 发布文档与安装包回归校验
- 41426b834 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 912076d35 fix(publication): 待发布资源优先排序
- ab1eeff11 refactor(system): 用户租户/应用接口重构
- be29d0f19 feat(project-stats): 优化趋势渐变配色、分组排行与指标对齐
- dfdc31ebe refactor(system): 移除应用地图后端 API 与存量数据清理
- e468229f0 refactor(frontend): 移除应用地图前端包与两应用集成
- 6d4d52968 refactor(agent): 移除应用地图 AI 工具链与配套技能
- cb173af4f fix: keep dropdown scrollbars visible and consistently thin
- 2c90f6818 fix(project-stats): 复用统计实例避免重复请求并调整标题图标
- 25c22bf61 docs(system): 应用地图功能清除方案
- 21d1de08f docs(page): f_page_define.TOP_UNIT 存量回填脚本
- 708778d3d feat(dde): 异步 API 返回执行ID并支持按 runId 查询日志
- c8f24cc5a feat(project-stats): 优化卡片说明布局与骨架加载
- 1f2efe2d0 feat(project-stats): 合并统计图表并优化概览布局
- e86acae75 fix(applications): reduce runtime header height to 40px
- b05625d8b fix(applications): compact header and scroll sidebar menus independently
- 7fe9bbf04 feat(files): add page API and flow dependency queries

## cloud-v0.1.40 - 2026-09-21

- Version: 0.1.40
- Previous tag: cloud-v0.1.39
- Source commit: 97010a7e040cd287ad4d354ee916872ec412ef56

### Notes

- 修复后端升级后旧工作区仍缺少接口方法角标的问题，自动重新补齐目录元数据，保留正文、未同步修改和冲突记录。
- 后端镜像同步升级至 42，目录批量返回接口类型，无需打开接口正文。

### Changes

- 97010a7e0 fix(files): 后端升级后重新补齐接口类型缓存
- 6f1ee72ad test(backend): 修正 H2 测试库重复索引名

## cloud-v0.1.39 - 2026-09-21

- Version: 0.1.39
- Previous tag: cloud-v0.1.38
- Source commit: 2473bbbd3d5a7fae4e0a072466f22137b6ba7739

### Notes

- 文件打开立即切换标签并显示加载与重试，保留原文件修改和撤销历史，处理快速切换、关闭重开及数据库资源解析。
- 文件和目录通过右键或 F2 重命名，双击继续遵守原打开设置。
- 接口方法角标直接使用目录元数据，为旧工作区补齐缓存并正确合并方法变化。

### Changes

- 2473bbbd3 chore: 合并主分支最新更新
- 345dac3ae fix(editor): 优化文件切换反馈并补齐接口类型角标
- 9271cdbd2 fix(mcp): allow document summary reads for context_get
- 2a8501b96 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- ef632cd4a feat(resources): refine toolbar and add viewport-aware context menus
- c6d7920dc Merge remote-tracking branch 'origin/master'
- 6cb0b6155 Merge remote-tracking branch 'origin/master'
- c6382d096 docs(opt-agent): 调整 P2 至 P5 计划并记录测试数据准备
- c0f912b2c feat(editor): add close tabs to the right action
- 558703510 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 710c43841 feat(project-stats): refine dashboard layout and themed card icons
- f553d1554 merge(opt-agent): 合入 P1 全部实现并完成阶段收尾
- 957ac6290 feat(opt-agent): 完成 P1 动态能力、业务导航与会话持久化
- 41194d929 Merge remote-tracking branch 'origin/master' into HEAD
- 78c9f0c13 docs: merge P1 assistant documentation into master
- bca9e27c0 docs(opt-agent): record P1 design and pilot acceptance
- 84d3268b7 fix(ui): unify file icon colors and sizes across explorer and tabs
- ee4dd83a8 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 203b8f8b0 fix(ui): adapt workflow colors and enable admin theme switching
- c9c04f7bf feat(login): 应用登录页按租户获取企业登录目录

## cloud-v0.1.38 - 2026-09-18

- Version: 0.1.38
- Previous tag: cloud-v0.1.37
- Source commit: 0c8d7ebb90d0425fd585946397196f7bc2169f67

### Notes

- 文件树已发布状态改为绿色勾选；移除网站地图和 MCP 活动入口，包含最新聊天修复。

### Changes

- 0c8d7ebb9 feat(editor): 精简发布标记
- 0c565404e fix(chat): 完善聊天时间显示并修复窄容器适配
- ba11bf04e fix(agent-pi): 修复超大工具参数 malformed 后恢复必然失败的问题
- d9f681e2b feat(files): 为接口文件添加紧凑类型角标

## cloud-v0.1.37 - 2026-09-18

- Version: 0.1.37
- Previous tag: cloud-v0.1.36
- Source commit: bff4ca66aded9cd13afa73f0d21851e54ea69b0d

### Notes

- 修复数据库顶部批量同步与发布，保护未保存字段并优化结果展示；合并项目统计与接口调用统计修复

### Changes

- bff4ca66a fix(database-er): 修复顶部批量同步与发布并保护未保存编辑
- e9e2d633f feat(stat): 新增 IDE 项目统计页面（插件形式）
- 9f076d807 fix(dde): 修复 API 调用统计 ES 链路三层故障
- b35a8d996 fix(preview): 过滤 dev 代理噪音日志并将 web-api 未就绪统一回 503

## cloud-v0.1.36 - 2026-09-18

- Version: 0.1.36
- Previous tag: cloud-v0.1.35
- Source commit: 5f32722084b2cd25a7d2d30619c7a77e4f12c71f

### Notes

- 发布聊天组件布局优化、紧凑附件交互和可视化配置更新。

### Changes

- 5f3272208 feat(agent): 优化聊天组件布局并完善可视化配置

## cloud-v0.1.35 - 2026-09-18

- Version: 0.1.35
- Previous tag: cloud-v0.1.34
- Source commit: f289f902d3ffde0d2e8080aff2af47aaec247136

### Notes

- 统一页面与接口发布工具栏的图标风格，保留状态文字、操作提示和待发布数量角标。

### Changes

- f289f902d style(publication): 统一页面与接口发布工具栏图标风格
- 76c71c797 chore: 合并 cloud-v0.1.34 发布记录
- 1d53cdd48 fix(publication): 发布事务提交后刷新接口定义缓存

## cloud-v0.1.34 - 2026-09-18

- Version: 0.1.34
- Previous tag: cloud-v0.1.33
- Source commit: 1f65b8d29ac1ca490b9a0a2d2344e157390efa76

### Notes

- 支持接口草稿与正式版本管理，统一页面和接口发布中心，优化批量发布按钮、类型筛选和失败详情。

### Changes

- 1f65b8d29 feat(publication): 支持接口发布并优化统一发布中心
- a048aadbc fix(editor-ui): 调整 editor-ui.css 的 @import 顺序消除 postcss 告警
- 0933c000d fix(workflow): 修复流程实例图首次加载与过期响应处理
- 74e9b1102 feat(deploy): 支持后端镜像发布与 KubeSphere 滚动更新
- aca1e5c83 fix(ui): 搜索文件与命令面板弹窗全窗口居中，定位引用遮罩层级调整为 110
- 1fd0f3bf7 feat(files): 文件树右键菜单新增「定位引用」
- 88908913f feat(editor-ui): 头部新增搜索文件功能（Ctrl+Shift+F / Ctrl+P）

## cloud-v0.1.33 - 2026-09-17

- Version: 0.1.33
- Previous tag: cloud-v0.1.32
- Source commit: b484b785321a10638767634ea4362633ec6812de

### Notes

- 支持页面发布状态、单页发布与一键发布；发布前保存同步并校验草稿摘要，区分草稿预览和正式版本。

### Changes

- b484b7853 merge(page): 整合远端资源身份规范与页面发布功能
- e8817f385 feat(page): 支持页面发布状态、单页发布与一键发布
- bc43a2ffd merge: 同步远端 Agent 设计文档与云端发布记录
- 98fd625b3 merge(opt-agent): 合入 P0 准备交接与动态能力设计
- d14aa81ba docs(opt-agent): 收敛动态能力设计并完成 P0 准备交接

## cloud-v0.1.32 - 2026-09-17

- Version: 0.1.32
- Previous tag: cloud-v0.1.31
- Source commit: a54722a2fc5f024057cb64fdea1b2d3b12381215

### Notes

- 统一菜单、页面、接口与流程的工件引用；无效旧绑定提示重选，缺失映射不再回退节点 ID。后端菜单保存校验已提交，Java 服务需单独部署。

### Changes

- a54722a2f fix(resource): 统一工件引用并阻止无效菜单绑定

## cloud-v0.1.31 - 2026-09-17

- Version: 0.1.31
- Previous tag: cloud-v0.1.30
- Source commit: db2103450eeade5288d049249bf74ea3cf459640

### Notes

- 统一节点 ID 与工件 ID，修复预览、菜单、页面引用、流程及 MCP/Agent 的运行身份。
- 旧节点链接兼容需线上 Java 后端同步部署；本次 publish:cloud 发布前端与内置 Agent 服务。

### Changes

- db2103450 test(resource): 补充异构资源身份集成回归与部署规范
- f11450c22 fix(resource): 对齐预览菜单引用与流程及智能体运行身份
- 5cabb3737 fix(resource): 统一节点与工件身份解析并兼容旧资源入口
- 4e5cee955 1
- 4943f001c fix(menu): cascade visibility changes and show saving indicator
- 45be9b656 refactor: 创建类 REST 接口统一返回创建后的对象（含生成主键）
- d8d7e0e60 merge: 合并角色管理与通用模块修复
- 2909e12b1 fix: 修正角色创建编码与应用角色范围及通用模块选项
- a1461666a merge: 完成业务助手 P0 基础与统计准入
- baa7e6559 docs(opt-agent): 关闭权限差异并完成 P0 验收
- 62f03674f feat(opt-agent): 完成统计只读准入并记录授权复验
- 8b5e8669c feat(opt-agent): 补齐 P0 统计接口与数据验收准备
- 34f306bcd merge: 同步 master 最新整理到业务助手开发分支
- 25588e621 docs(opt-agent): 记录 P0 部署验收与本批次合并范围
- d029b7caf feat(opt-agent): 实现可信身份与只读业务助手准入
- 2fedbac44 feat(opt-agent): 完善 P0 授权工具契约与定义摘要
- 4a9ab6a11 整理代码
- 4f7a9bd7f fix: 接口调用交由后台鉴权并修复权限保存加载竞态
- c348a667d docs 废弃代码分析报告
- d1866830c docs: 全领域文档复核更新——过期内容修正、状态横幅与断链修复
- 010bedb5f docs: 按代码现状更新平台文档并清理过期内容

## cloud-v0.1.30 - 2026-09-16

- Version: 0.1.30
- Previous tag: cloud-v0.1.29
- Source commit: 86e45bc806d1be71a7e74d70e28b91388da12d05

### Notes

- 上线 MCP 1.7.0 与 Skills 1.3.0 的客户端连接配置及安装指引。
- 同步本体编辑、工作区文件操作和权限管理等已提交更新。

### Changes

- 86e45bc80 chore(release): 发布 MCP 1.7.0 与 Skills 1.3.0 并开放连接配置
- bc975419a chore(release): 准备 MCP 1.7.0 与 Skills 1.3.0 发布
- 34f5d9c98 refactor: 移除 IDE 常量配置及相关前端代码和文档
- 34c3b14fc fix: 保存业务后按排序字段更新列表顺序
- 43b596715 feat(ontology): 统一底部面板并完善动作与权限编辑
- d7bbb28a8 fix: 修复组织用户字典加载及隐藏业务授权显示
- 5081d73d6 chore: 合并远端更新并同步本体测试路径
- 9ba1ebb0d 层级bug
- 220c4f4cb Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 2e36296ec feat(workflow): add instance path animation and interactive minimap
- 79d44585c refactor(ontology): 将 ontology-schema-v1.json 迁移为模块标准资源
- def17a393 fix(permission): 刷新角色授权版本并防止重复保存
- 6de9558e0 docs 整理文档
- 652f5b578 refactor(ide): 统一项目配置与业务权限管理
- 0bf85b67e fix(mcp): 对齐发布包诊断与客户端配置指引
- 6ed4ef6a5 fix(agent): 完善远端同步与提交权限检查
- 5e34a88ea fix(mcp): 修复计划文档适配与提交后上下文缓存
- d54d33002 fix: 同步菜单权限并修复限流计数永久失效
- 7421e6856 docs(ontology): move enhancement proposal to Description
- 89ca3745d chore: 清理临时文件与无用脚本
- 49d5a27d4 docs(im): add application AI enhancement proposal and roadmap
- ce63d7167 chore: 合并远端 master 更新
- 0459fbaa4 feat(files): 文件树数据库节点改为只读，移除新建/编辑连接入口
- f1d846883 fix(editor-ui): 工作区宿主接入应用级命令通道，修复树内数据库打开为空画布
- 7e0b20fd2 fix(locode-shell): 同步适配器暴露 getFileSyncState，修复树内数据库打开拿不到 docId
- 91aecdcd7 feat(database-er): 文件树数据库节点复用资源画布与连接编辑全链路
- 8408425f1 feat(files): 统一文件树新建与视图过滤菜单，拆分需求/计划文档并支持新建数据库
- 1861aa635 feat(ontology): 统一本体论编辑器交互与样式
- 1d3056b77 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 9bf527726 完善鹰眼图
- 41c637fc7 Merge remote-tracking branch 'origin/master'
- 85540141c fix: request LDAP membership attributes during user synchronization
- 2be86ce55 fix(files): prevent context menu clipping at viewport edges
- e77f2b813 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 4f0f12ed6 微调
- 115782354 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- f5c509a8e fix: correct LDAP email lookup and user tenant assignment
- 30f37e710 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- d5c871f01 bug修复
- 6058f39ca 更新用户权限缓存
- 5dfa9b988 Merge remote-tracking branch 'origin/master'
- e1053fde3 docs(sop): 完善过程方案、收益评估与分阶段开发计划

## cloud-v0.1.29 - 2026-09-14

- Version: 0.1.29
- Previous tag: cloud-v0.1.28
- Source commit: c00b6f73550d7cd01b4c1e7e1917d186b71b8354

### Changes

- c00b6f735 docs: 非代码类文档统一收编到 document 模块化目录
- c5f2d991a fix(applications): resolve editor-ui subpath imports
- 7467c1170 Merge feature/ontology: complete ontology phase one
- ce810c74b docs(ontology): close phase one and summarize delivery
- 4ecf3e3dd docs(ontology): clarify closure scope and user review path
- e75ebcfaa Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 46636bc1c 优化微调
- 1c1ff2a3f docs(ontology): consolidate delivery acceptance and explicit limitations
- d092a3cd6 docs(ontology): record real approval and rejection page closure
- 02c52aa6a 整理文件模块中的 应用文档的类型
- c6ec869a9 docs(ontology): 明确神笔生成分工并记录审批页面实测
- 8e47454f1 fix(agent): 容纳完整审批模型的有界页面上下文
- 8bad4e4bf fix(gateway): 提前校验接口说明的存储长度限制
- 8af215bec docs(ontology): 记录审批辅助API追溯纠正及执行图核对
- fbe74232d docs(ontology): 同步审批详情测试的真实通过状态
- 79582fc9a docs(ontology): 记录网络恢复后的真实接口与页面验证
- d7ddc0766 docs(ontology): checkpoint P3 for network recovery and resume
- 6f4dad108 fix(agent): honor explicit page-writer requests for local edits
- df4316cf8 test(ontology): prepare read-only review detail acceptance
- cb7a228bf fix(page): reject ignored text and unsupported action aliases
- 675130d59 docs(ontology): record first controlled P3 comparison failures
- fcff14ac0 docs(test): document applications runtime startup for task-page acceptance
- 072606a7f docs(ontology): fix P3 comparison scope and criteria before execution
- 29ea332e1 docs(ontology): close P2 generation acceptance and enter P3
- 9e2c0ed09 fix(agent): reject unsupported constant wrappers in DDE drafts
- c2f46bc5b test(ontology): verify self-review business guards with restored fixture
- 115ad8ec8 fix(agent): expose unpublished table drafts in database context
- ff19fc63f docs(ontology): record verified post-save rollback and current P2 gaps
- a33a48c67 fix(agent): validate row visibility and clarify atomic write policy
- 862230512 fix(agent): refresh workspace after file operation commits
- bd48a4737 test(ontology): verify generated purpose approval with real roles
- d5a2e25e9 docs(ontology): record real purpose form increment acceptance
- ec83c8ee7 fix(agent): align page state and method schema guidance
- ddf77c6c4 fix(agent): 显式提供页面完整行为字段的提交Schema
- d18226485 test(ontology): 验证用途保存API真实主从写入与输入边界
- 7d5b62ac0 docs(agent): 明确API级联输入与真实保存验收
- a45e2b5b1 fix(agent): 衔接已保存API草稿的定位与显式调试
- ce9860bc5 docs(ontology): 记录用途表生成发布和物理回读验证
- 2d5d3e707 fix(database): 物理元数据读取复用运行时资源定位
- b80853559 fix(agent): 补齐中断会话缺失的工具回执
- ab2cfd6a6 fix(database): 保留未列入选择器的隐藏草稿绑定
- fd5db1011 fix(agent): 拒绝数据库草稿宿主空回执的假成功
- 9e547e23b docs(ontology): 记录双入口页面闭环和用途验收资源
- 3bcc71aed fix(agent): 提交工件时移除虚拟工作区根目录
- 8a1b0dcdc docs(test): 记录用途变更验收并统一Web测试会话
- 308f51d0a fix(agent): 补齐页面技能参考并保留会话加载记录
- 5a1cf50c5 fix(agent): 在页面工作单Schema中对齐主键条件必填
- 43f02f1d3 fix(workspace): 保持数据库AI快照本地存储并恢复误入同步的缓存
- 1b2ba61d4 fix(agent): 统一可编辑明细生成示例并接入Kimi备用配置说明
- f5df35be6 fix(agent): 明确模型依据失败的纠错路径并记录双入口验收
- 8dcdf40cc fix(agent): 对齐页面提交契约和Qwen工具纠错参数
- af4fa8769 fix(agent): 保留技能工具结果并修复表格行编辑状态
- 22a7b759b fix(agent): 修正页面委派完成状态与动作校验
- 602b1840a fix(schema): reject invalid page methods before agent acceptance
- dc50d4925 fix(agent): load required skills in delegated page sessions
- 54b840116 fix(agent): share model-backed page context with ShenBi Mini
- b73f13cd4 feat(agent): pass optional reviewed model context to existing page writer
- 8670fb2c0 docs(ontology): 记录真实 Agent 复审结果与验收边界
- 7cb91f7da fix(ontology): 按需求证据约束 Agent 缺口分析
- b65e6d954 docs(ontology): 记录 AI 配置与内嵌 Agent 联调进展
- 721586f91 fix(agent): 修复 Coding Plan 路由与浏览器上下文读取
- 6a4be0fb3 docs(ontology): record clean authenticated workflow editor check
- fbcab2c67 fix(editors): align generated DDE and flow diagnostics with runtime defaults
- 434a096f3 fix(ontology): support action-first design and verify Agent draft round trip
- 56e486f17 fix(ontology): validate current sources before P2 generation
- 8715413b8 refactor(ontology): simplify design path after P1 review
- 709378c12 feat(ontology): complete P1 graph editing and file acceptance
- 63adba285 feat(ontology): persist personal object layouts in workspace storage
- bab8317af feat(ontology): add action policy graph layers and rule editing
- d2b282de4 feat(ontology): add model search and property rule navigation
- 130e658ef feat(ontology): add business graph and traceable semantic details
- 6986d7291 fix(ontology): resolve editor subpath in Vite and record live login checks
- 383e2a3ed feat(ontology): navigate diagnostics and confirm saved design reviews
- 754161fec feat(ontology): 绑定已保存修订接入诊断和设计评审暂存
- 632b8ad75 feat(ontology): 在模型文件中维护对象属性关系并统一编辑历史
- 9c2d8255d feat(ontology): 补齐目标验收要求并支持按模块名称创建模型
- 5c0da76c9 docs(ontology): 承接精简基线并明确独立运行时边界
- 85ff102fd refactor: 精简本体实现并收敛研发计划
- 78d78be44 merge: 合并 master 并将本体模型接入 workspace 文件
- 60ba5ddef docs: rename workspace organization directory and update links
- 8e167673d fix: close recycle lifecycle gaps and complete refactor acceptance
- 5c92058d1 chore: complete internal module migration and verify references
- 8b30f3230 test: verify physical publishing and record VPN migration progress
- 457e5a34f refactor: unify workspace artifact lifecycle and document data migration
- f55a64d2f refactor: migrate common module identities and simplify ER document grouping
- aa2552fcf refactor: align object Git versions and table relations with workspace
- 80f15f316 refactor: connect workspace version import and export
- 9818a00f8 refactor: remove unclassified files and obsolete workspace sync paths
- e8a4b2fe8 feat: align offline gateway documents with runtime contracts
- 8fe05182f feat: add canonical workspace page document and workflow codecs
- 384874f96 feat(workspace): add archive validation and stable import identity matching
- f356f952a feat(workspace): expose unclassified files without registering directory nodes
- ce461ea2d fix: 固定通用模块身份并修复 MCP 地图契约测试
- 1c6219e06 fix: 补齐 workspace 路径校验与流程模块上下文隔离
- 2a54cb63f refactor: 将文档和 Agent 文件写入接入 workspace 原子同步
- 2e9d5fea7 refactor: 稳定文档身份并保留业务模块权限归属
- 5973e8f33 refactor: 合并模块与接口授权并移除菜单占位接口
- d04c934e0 refactor: 区分菜单与接口权限并统一业务模块归属校验
- e0fffd5cc docs: plan workspace file organization and permission refactor
- 153becca6 feat(ontology): 装配查询生成图并验证真实数据范围和属性映射
- 61bb0d14e feat(ontology): 增加按会话归属和显式字段生成查询片段
- 94fa7e62d fix(ontology): 拒绝审批回写期间的申请人并发变更
- 794405b94 feat(ontology): generate and verify terminal approval artifacts
- a60a435dd fix(ontology): 拒绝状态回写中的冲突效果和主键变更
- ff627b822 test(ontology): 部署并验证候选真实HTTP权限与修订路径
- c8bf58e9b test(ontology): 验证内嵌设计工具实际调用及拒绝路径
- 5b86a68d2 fix(ontology): 统一里程碑进度并补齐设计模式工具入口
- 45ed91675 feat(ontology): 接入Agent转换生成工具并检查评审变化
- 9a186b528 fix(ontology): 发布强制绑定设计评审并修复持久化修订比较
- 0f38c3f7a feat(ontology): 增加候选分页发现及MCP入口
- f24f95491 feat(ontology): 将需求及生成工件写入TestOnt01验收项目
- 1efe0b66d feat(ontology): 校验动作参数并接入双端只读预检工具
- 4b39b5c11 feat(ontology): 隔离候选评审历史并接入显式生成选择
- 83f460ff0 feat(ontology): 接通设计评审生成上下文及动作预检边界
- c4534b2da feat(ontology): 从生命周期生成条件回写草稿片段
- b535113a9 perf(ide): 共享页面修改路径并减少接口画布无效更新
- 0a9bb7a89 perf(ide): 同步状态和数据库文件树改读轻量元数据
- 1411a8146 fix(ide): 限制调试数据并清理过期执行状态
- 33a57499a fix(ide): 统一关闭文件清理并释放接口历史缓存
- e00673f25 fix(ide): 降低大应用启动内存占用并隔离编辑态运行时
- a2104d07e fix(ontology): 校验生命周期转换与动作效果归属
- 5fd1dbeb7 feat(ontology): 统一提交返回契约并验证响应丢失重试
- 8af586797 feat(ontology): 补充提交恢复验证并迁移专用测试脚本
- 568d99ecc feat(ontology): 补齐模块发现分页并更新M3进度
- dc468abb6 feat(dde): 统一SQL执行结果并生成出库条件提交
- eb2a48c5f feat(ontology): 生成出库切片工件并验证保存与提交规则
- 41cce937c test(ontology): 支持验收账号登录与隔离角色准备
- fa2027b78 feat(ontology): 完善授权上下文与发布预检契约
- a92a93b77 fix(locode-shell): 修复 database-resources.test 类型错误，type-check 清零
- 1abca2b8f feat(admin): 我的应用页新增"我参与的"筛选复选框，列表更名应用列表
- 706770c53 docs(ontology): 分离通用与本体专用测试环境
- 6e319ae76 fix(config): CORS 白名单追加局域网开发机来源，修复其它机器登录 403
- 7e6ae3fd4 docs(ontology): 确定联合验收路径与测试基线
- c1376e5e2 fix bug 解决查询列表速度慢的问题
- 77c34a054 refactor(ide): 数据库面板文档列表化与资源模块机制退役
- 930efe1bf feat(application): 数据库资源绑定收口——绑定自动建应用级设计文档，解绑级联删除
- e8ec9baba fix(ontology): retain authorized source bindings
- 288e5d836 feat(ontology): bind M3 context to preview scope
- 9c05c679c feat(ontology): expose canonical schema to M3 consumers
- 236b37137 feat(ontology): finish M1/M2 validation and advance M3
- 59e8a05c0 docs: 应用-数据库资源绑定逻辑重构计划（分析定稿，暂缓实施）
- e4f3b144d docs(ontology): 修订本体研发计划与生命周期边界
- 268b2af70 fix(ontology): 完善业务试点映射、语义诊断收尾与联调文档
- 1e65d51fd fix(ontology): 补齐M1/M2权限发布门禁与迁移验证
- 26113d150 docs 脚本
- e28ce847a Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 7acd3545b 下方控制台被遮挡
- 51e79cd9e feat(ontology): 完成 M2 校验与影响分析
- cba78733f feat(ontology): 支持统一表设计的逆向绑定与漂移检测
- 6a5c815a7 fix（bugs）登录信息错误
- 595e7dc79 fix（bugs）登录信息错误
- 1c6befb8d feat(ontology): M3-003 MCP 本体只读工具
- f59d43ca1 feat(ontology): ONT-EXT-006 逆向建模后端内核
- 2da69918b docs: 应用-数据库资源绑定逻辑重构计划（分析定稿，暂缓实施）
- 8f0643b87 feat(ontology): M2-106/107 语义上下文与影响分析服务
- 95d1f4a8c feat(ontology): M2-006 漂移检测器
- a3997667f refactor(ontology): ADR-8 界面收敛与原型收口
- 15915ed22 feat(ontology): M2-103/104 实现契约与权限安全校验器
- 38f68ba72 feat(ontology): M2-101/102 校验器与发布门禁
- 908aed35c feat(ontology): M2 绑定适配器重定位——语义猜测归 Agent，适配器做清单与对账
- 271c8b117 feat(ontology): M2-001 表结构绑定适配器（快速建模内核）
- 2d54d98c8 docs(ontology): 需求溯源简化设计 + ADR-8/9 原则确认
- 839148525 feat(ontology): 本体定义 Controller（M1 门禁闭合，M3-001 子集提前）
- e39a66063 feat(ontology): M1 后端持久化——PO/DAO/草稿存储/发布服务与 p10 迁移脚本
- 97bc8a37c docs(ontology): M1-002 表达式与函数引用契约
- 54fcd18ba docs(ontology): M1-003 诊断契约与错误码表
- f66c10baa feat(ontology): M1-001 本体 JSON Schema v1 与存储方案文档
- 7fe4f5be6 fix(editor-ui): 活动栏新贡献项在缓存顺序中按声明 order 插入
- fa3c85238 feat(ontology): M0.1 Ontology Studio 插件（React 原生）与设计决策更新
- 60d452da6 docs(model-design): M0.1 效果图设计阶段与 Ontology Studio 交互原型
- 64d770297 docs(model-design): M0 方案冻结产出与测试环境

## cloud-v0.1.28 - 2026-09-10

- Version: 0.1.28
- Previous tag: cloud-v0.1.27
- Source commit: 2e633a085b4cdc2e10d8a63102ba74e3218a7a95

### Changes

- 2e633a085 fix(workflow): initialize instance list context in production

## cloud-v0.1.27 - 2026-09-10

- Version: 0.1.27
- Previous tag: cloud-v0.1.26
- Source commit: ff74a2f19248d333f7d0c2202dbe21b91c1aba84

### Changes

- No committed changes since the previous cloud release tag.

## cloud-v0.1.26 - 2026-09-10

- Version: 0.1.26
- Previous tag: cloud-v0.1.25
- Source commit: ff8400afe217a9da655a5a5cee4a265fd4fa24d5

### Changes

- ff8400afe fix(workflow): 修复画布拖拽时整体闪烁
- 49cf184aa fix(workflow): 实例图渲染端口把手并弱化未执行线标签
- 901b579d0 fix(workflow): 持久化流转线起止端口位置并在加载时还原
- 08c917a94 1
- f7662ab21 修改密码添加验证码校验
- d0d511bc6 Merge remote-tracking branch 'origin/master'
- 26f3c6a66 docs(model-design): 本体层方案增补逆向建模与设计文档存储决策

## cloud-v0.1.25 - 2026-09-08

- Version: 0.1.25
- Previous tag: cloud-v0.1.24
- Source commit: 0c66a1fcca5bcc9ba4054fa6b1d747d79d890755

### Changes

- 0c66a1fcc fix(logic-flow): declare editor UI peer dependency for builds
- 0c7259e7d Merge remote-tracking branch 'origin/master'
- 08d9f88be docs: tableDesign 列表 UI 信息收集与决策点（第11节，暂缓实施）
- ea5c3d574 refactor: 文档写删接口收敛为 POST/PUT/DELETE + GET /{docId}
- 8f0fc73bb feat: tableDesign/requirement 多文档化第一步——迁移命名、默认解析与发布合并
- 4c7007758 docs: 白屏事故复盘——vendor locode-mcp v1 依赖清除
- e852118a8 fix(vendor): 精确清除 locode-mcp 对应用地图 v1 兼容层的依赖
- c0cbcc323 docs: 记录 vendor bridge dist 重建修复白屏问题
- 500b12ddb chore: 清理重构废弃的 i18n 消息键
- 8afc7ac63 refactor: 复查修正与复盘记录
- ab04fd4a4 codes 整理代码与文档
- 482e90b57 refactor: 应用地图菜单描述改用 moduleDesc，撤销 requirementSummary
- 1317d7f33 docs: 记录阶段3执行结果与遗留事项
- dc593cc9a refactor: 阶段3清理——PO 大字段移除与 schema 同步
- d2b17f788 docs: 记录阶段2执行结果
- ea23a054a feat: 设计文档导入导出闭环与 documents/ 版本目录结构
- 42262d16d docs: 文档多份支持与 documents/ 命名规则修订（docId 为文件身份）
- 845403a80 docs: 阶段2补充决议——设计文档导入导出闭环与 documents/ 目录结构
- fa67732f0 docs: 记录阶段1执行结果
- 1961240fb refactor: 清除应用地图 schema v1 相关代码（数据库已无 v1 存量）
- e0c2064c3 样式微调
- 5e8817c92 pnpm 1 ip 不对
- a1781b530 docs 更新编码规范
- 0a5dccc5d refactor(www): 前端切换到设计文档新 API
- 61f26c372 refactor: 设计文档存储改道 F_APPLICATION_DOCUMENT，WorkspaceSync/ApplicationMap 重写存储通道
- 75bc10321 docs: 确认第7节决议，记录阶段0执行结果
- 3ab096b74 feat: 新增应用设计文档四层结构与 /app/document 接口；应用级文档约定改为 MODULE_ID=APPLICATION_ID
- 8b09615ba feat: 新增 ApplicationDocument PO
- 65883c21c docs: DOC_ID 改为确定性 MD5 主键，去除唯一索引，新增 DOC_NAME 与迁移 SQL 附录
- 2a17c4269 docs: 文档类型 workspaceSync 更名为 workspace，补充方案B迁移拆分细节
- a60e1805f docs: 应用/模块设计文档独立存储重构计划（F_APPLICATION_DOCUMENT，方案B）
- 9f4009f20 docs(model-design): 本体方案目录迁移至 document/model-design 并同步更新引用
- fd2ebf831 docs(sop): 标准作业过程目录迁移至 document/sop 并同步更新引用
- 4237c5754 docs(model-design): 对照FDE本体论落地实践增补本体层方案与开发计划v1.2
- 40394bbee Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- af11f4b58 feat(流程): 流程实例入口迁移至流程画布左上角悬浮按钮
- 5f8ca8345 style(流程): 调整流程实例列表列宽并移除预警/暂停时间列
- 1a849caf9 docs(platform): 数据中台能力文档改为能力视角并补充可扩展能力
- 63f3a3c20 docs(platform): 新增数据中台（数据治理）能力汇总文档
- dd252a59e Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 8d3850ad8 fix(认证): 修复 session 过期后需重复登录的问题，自动登录恢复可用
- e964e88e8 feat(www): dev 启动支持参数切换后端并开放局域网访问
- ad5c6fa8b Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- e02730cfe feat(gateway): 创建流程节点流程代码改为内部流程模块下拉选择
- 26faaaca9 fix（权限）更改获取应用权限信息
- 18384c67b fix（权限）更改获取应用权限信息
- eb9e66e2c fix(界面): 隐藏活动栏未实现的搜索入口
- 8255ed533 fix(界面): 修复点击 AI 使用统计后无法切换其他页面
- 308202435 refactor(i18n): core 全模块 ObjectException 异常消息国际化
- 25c26fdb6 fix(界面): 统一活动栏未读徽标样式
- d8cce875c feat(admin): 完善数据字典树形明细并统一 Agent 名称
- 17c14b630 feat(导航): 调整导航与数据资源入口
- 5d634b3fe merge: 合并远端 master 更新
- 62a35e6d4 feat(application-map): 支持菜单树与复合界面
- b0694eed5 fix(workflow): requireUpdated 报错文案携带节点真实状态
- c52f3cc7c feat(dde): objWrite XML 输出新增 ignoreNullValue/prettyFormat 参数并全链路同步
- 4af0f7449 fix(application-map): 修复 AI 空地图规划
- 90cba32d1 fix(agent): 兼容 Kimi 工具参数校验
- ac850cec6 fix(application-map): 修复空画布并强制逐节点规划
- da3396fee feat(application-map): 支持渐进式 AI 网站地图规划
- 32479f3de merge: 合并远端权限表达式更新
- 128dea19e feat(application-map): 升级业务模型并支持功能点
- cf61d1d3e 接入权限表达式 弹窗
- 3e86733c7 fix(application-map): 修复静态连线首帧不显示
- 384f5341c Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 5866e338d fix(workflow): 修复创建流程实例时阶段定义空指针
- e62c2ce11 feat(application-map): 支持万级画布与 AI 浮窗
- ff44321be Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- d6c96e5ae 自动节点接口调用操作参数bug
- ee8082d0a docs(propaganda): restructure investor PPT to 4-chapter arc and regenerate deck
- 48ee287ea fix(application-map): 修复网站地图打开时无限更新
- bcd2ab114 merge: 合并应用网站地图首版闭环
- cb8b1d3d0 docs(propaganda): investor-facing PPT outline v2 and generated deck 乐扣宣传260902
- 2ecfc46fb fix(workflow): 修复工作区同步发布流程时的锁等待超时
- 25c2bcdc6 docs: 本体层方案增补参考产品特性分析（Semantica/allmeta/Foundry 2026）
- 05991a11c feat(application-map): 实现应用网站地图首版闭环

## cloud-v0.1.24 - 2026-09-01

- Version: 0.1.24
- Previous tag: cloud-v0.1.23
- Source commit: afac50aa762e1c474f437019e9d620ab665af7ed

### Changes

- afac50aa7 feat(mcp): 精简配置向导并更新正式版本
- a54ae6ef2 fix: 修复服务器上 i18n 词条被回退为英文的问题
- fed05eec0 Merge remote-tracking branch 'origin/master'
- b02185784 docs: SOP 定位校准为帮助为主，新增最佳实践库建设方案
- fb465cfad fix: 发布 React Page 正式版本
- 4dccac66d Merge remote-tracking branch 'origin/master'
- 4a4cd5b2e docs: 标准作业过程方案吸收业界过程体系调研成果
- 7a94ea75f （docs）添加新版的宣传ppt

## cloud-v0.1.23 - 2026-09-01

- Version: 0.1.23
- Previous tag: cloud-v0.1.22
- Source commit: 9c6224119061de40b695eed8e1e5655b773e013d

### Changes

- 9c6224119 fix: 修复 React 页面菜单配置与草稿预览
- b9fd52da6 docs: 05 工具治理方案更新平台工具清单口径（45 个，2026-09-01 清点）
- 4fbc8ec52 Merge remote-tracking branch 'origin/master'
- 5d99dc6b2 docs: 架构文档迁移至 document/platform 并完成五项细化
- fb586d2d8 fix(mcp): 修复PAT字典应用关联权限
- 614b7a12a feat(mcp): 增加数据字典创建与更新能力
- ee63551a4 （docs）提交 提示词
- 52186365a Merge remote-tracking branch 'origin/master'
- e9123bb79 docs: 新增标准作业过程方案，架构文档升级为第二版
- 6b5c70acd chore(release): 发布 Locode Skills 1.1.0 与 MCP 1.5.0
- 1a0f65742 feat(docker): 新增独立 Web 与 Agent 镜像构建
- 697f6075b docs(document): BestPractice 目录迁移至 document/BestPractice 并同步全仓引用
- d6435f7f3 fix(applications,permission): 应用运行时展示用户头像并隔离角色用户租户数据
- 0506ab36f Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 9f9f7ef85 fix(preview,admin): 切换应用时同步租户 topUnit，避免角色用户下拉数据串租户
- 56464a00f fix(workflow): 工具箱审批环节(宏)不再显示禁用灰
- 26181d6de feat(system): 租户用户目录列表支持 canLogin 过滤参数
- 89fe26ebe fix(permission): usePermissionState 显式监听 applicationId/topUnit 切换
- ee4b1e3f6 fix(permission,admin): 角色用户列表与下拉选项对齐后台管理
- fe362f77c feat(workflow): 工具箱审批环节更名'审批环节(宏)'并移入其他组首位
- 95f11fba2 Merge remote-tracking branch 'origin/master'
- cb6ecd42b docs(dde): 阶段5 三表模型吸收 opt_idea_info 实战字段（逐字段评审后采纳）
- 96edb9929 build(www): web-api dev 脚本先重建 core 再重建 runtime

## cloud-v0.1.22 - 2026-08-31

- Version: 0.1.22
- Previous tag: cloud-v0.1.21
- Source commit: fb6e0e728c28ae7dc7d992f25cf16c9607e4c258

### Notes

- Applications 支持普通账号与活动目录登录切换
- Applications 菜单按账号角色授权加载

### Changes

- fb6e0e728 feat(applications): 支持登录模式切换与角色菜单
- fa6240c49 fix(workflow): 审批增强批二次反省整改（死变量/改名漂移/通知落表/提交示例）
- c726265ca revert(workflow): 回退增强批 E-3（待办/已办 DTO 审批投影）——按阶段5最佳实践
- a949724b9 feat(workflow): 审批场景复审增强批 E-1~E-6（体验层补齐）
- 35464bb84 Merge remote-tracking branch 'origin/master'
- f61b52d7d docs(workflow): 交叉检查报告补 §6.1 跨节点令牌碰撞评估（结论暂不修复）
- 64e959f68 fix(workflow): 审批方案交叉检查整改 R1-R8（减签/回退/并发/提交约束 + 文档工具修补）
- 28b0a7444 feat(page): 新增流程实例图组件
- 12ecc858c fix(mcp): 修复流程草稿转换与遗留资源发布
- 42a5ae4e6 fix(workflow): 完善流程节点后台字段转换
- 5adfa0cf5 fix(workflow): 审批方案白盒审查修复（M1-M6/H1 + 低危项 L2-L12）
- 8821e9dc2 docs(workflow): 操作流水表 OPT_DESC 改名 OPT_CONTENT 并新增 OPT_RESULT_TAG
- 7ad010a1c docs(workflow): 阶段5 最佳实践扩展为流程业务集成三表模型
- 61548183e docs(skills): A6 locode-flow/locode-api 审批配置知识同步收尾
- 8786c8e92 feat(workflow): A5 审批结果通知与人工催办（与超时预警同通道同概念）
- 9976e45ea feat(workflow): A4-1 驳回动作 rejectAction=toStart（办理人显式驳回到发起人）
- 993e03072 feat(workflow): A3 审批环节宏与逐层/自由链（L/F 串行重开 + V 型多实例）
- 063e8db03 feat(workflow): A2 审批节点声明式收敛
- 90f842830 feat(workflow): A1 审批结果语义与提交入口
- f6d2fabc3 docs(workflow): 审批方案标注前加签addPreNode与F后加签区别，A6-6组件能力完整性对账
- f94cd97c3 docs(workflow): 审批方案增第5模式F加签、同人自动沿用与场景全景边界
- 6f68466c9 docs(workflow): 审批方案补出口选择机制与配置入口说明
- b76071d38 docs(workflow): 审批方案增配置对比、代码修改清单，四个决策点定稿
- e51fbbcdc docs(dde): optNodeCallParams 补两条易错警示
- 260038e63 feat(workflow): P3a/P3b 待办同步模板交付与真实库集成测试

## cloud-v0.1.21 - 2026-08-26

- Version: 0.1.21
- Previous tag: cloud-v0.1.20
- Source commit: 976057f0d0338c873e21b734b0269c297c6c340a

### Notes

- 统一内置 Agent 显示名称为 Agent Max 和 Agent Mini

### Changes

- 976057f0d feat: 统一内置 Agent 显示名称
- 5c14ef516 docs(workflow): P3 同步再简化——去状态过滤（全量同步）+ map 降为可选
- 89a6742b2 docs(workflow): P3 同步语义修正——upsert+孤儿置关闭，废弃先删后插
- d686ae2ff docs(workflow): 性能方案 P3 补同步步骤与编排模板逻辑
- 16ab3d6ef fix(workflow): 修正 join 查询字段映射为驼峰并简化时间参数
- 3ab3c85d5 refactor(workflow): optParam JSONObject 化 + 节点查询单 SQL + 最近变动查询
- 8a8a84cda docs(workflow): 性能方案评审修订——P3 业务侧待办表升为主推
- ee5047e2a 整理代码
- abd5e291e docs(workflow): 待办查询性能专项方案（跨库业务数据联合查询）
- 90b11308e docs(workflow): 审批方案按标准结构重构定稿
- 31d7e69ed docs(datascope): 平台权限能力问题清单逐条回答（23 问）
- c4ff46519 docs(workflow): 审批方案二次修订——配置承载改 optParam JSON（零 DDL）
- 0cba9981e feat: 完善元数据字典、系统选择器及 MCP 能力
- e9f83f210 chore(sync): 合并远端 master 更新
- 9a41580b3 feat(ops): 新增 Locode 后台与 MySQL 一键重启脚本
- 1ad666ce7 docs(workflow): 审批方案修订——判定移至审批节点声明式规则+逐层审批
- fafe544ee chore(mcp): 发布 1.4.1
- 76243a39e fix(agent): 根治工具参数流损坏与 Locode 短路径提交
- 2118a30ea i18n(file): UploadController 返回前端的提示信息国际化
- c47bc315e fix(expression): 同步 SHA-256 函数文档与编辑器目录
- 3e765c36f docs(agent): 补充 Skill 与 MCP 文档治理规范
- 4b404d272 feat(workflow): R-C 死信端点前端同步（重触发计时按钮+命令桥）
- a439ac724 docs(workflow): 审批场景易用性专项方案（审批模式封装，待实施）
- c287a7531 docs(workflow): 背景文档按可靠性专项完成情况更新并复评薄弱环节
- d41996985 fix(workflow): 可靠性专项完工校验缺口修复（L1-L6/L8/L10）
- 1f0ef4aff fix(locode): 修复 H2 资源迁移与页面工具输入恢复
- 20c352019 fix(locode): 修复页面二次提交伪冲突
- 8174d2859 Merge remote-tracking branch 'origin/master' into codex/sync-java-timeout-20260820
- 4ac410c52 修复：调整数据库连接默认超时时间
- 989b29b22 Merge remote-tracking branch 'origin/master' into codex/sync-quick-generation-doc-20260820
- 316965274 文档：补充 Locode 快速生成测试说明
- 744f15a0e Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 305a0f40a fix(gitignore): add .env.cloud to ignore list
- 8ce9b7a90 Merge remote-tracking branch 'origin/master' into codex/sync-page-observability-20260820
- 52bf702ce 更改数据初始化脚本
- 5ff386206 修复：迁移旧页面会话并完善 Agent 可观测性
- 718a43722 添加自定义 数据库驱动类
- bbb4d1599 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 734d732c2 添加扩展参数
- c159b0591 修复：根治页面子代理提交超时
- 27a321b5a 用户登录添加登录日志
- 36ccfe423 用户登录添加登录日志
- cbe540ba6 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 0ae77591a 整理代码
- 4dae3db40 refactor(workflow): 修复分层违规与三段重复异常处理（规范性）
- 3d068a1ef docs(workflow): 可靠性方案 R-C 标记完成（零 DDL 版 c3f463310）
- c3f463310 feat(workflow): 超时动作限次重试与死信（可靠性 R-C，零 DDL 修订版）
- ea860736f 合并：同步远端主分支更新
- dc90973bb docs(workflow): 方案三修订为零 DDL（废弃 RETRY_COUNT 列与 R 状态）
- c97e2bb6e docs(workflow): 可靠性方案更新执行情况（R-A/R-B/R-D1/R-D2 完成，R-C 暂缓）
- 1eef2dc3c feat(workflow): 终态实例标记式归档与查询口径（可靠性 R-D2）
- 79769ae16 feat(workflow): 事件终态行 TTL 清理与从表索引（可靠性 R-D1）
- 4f04ee8b1 feat(workflow): 并发提交正确性收口（可靠性 R-B）
- 94510b2ca fix(cloud): 添加 /documents 路由的 SPA 回退配置，修复线上文件页面 502 问题
- 4cc22ee47 feat(workflow): 提交链路 correlationId 贯穿（可靠性 R-A）
- 82181f01f docs(workflow): 可靠性方案补 DDL 变更清单附录
- 8fa37d741 docs(workflow): 可靠性专项方案（§5.4 四项详细设计与执行计划）
- 0b72c37eb fix(workflow): 修正 list-as-map 会话模板写法（value:#{} 无法转换）
- 6c5993870 docs(workflow): 背景文档按表单增强 Phase 1/2 更新并新增最薄弱环节分析
- 0b73e9c3f feat(workflow): 参数映射表与办理页脚手架（表单增强 Phase 2 前端）
- 01882413b feat(workflow): 页面绑定发布校验与出参映射数组化（表单增强 Phase 2 后端）
- 1e5065230 feat(workflow): 页面绑定契约化与待办跳页接通（表单增强 Phase 1）
- 92f370ccd fix(workflow): 修复待办页面绑定丢失与坏列引用，统一 getFilterField 列名风格
- 7d2a20a8c docs(workflow): 工作流引擎与页面引擎衔接（表单增强）方案
- 661a7b49e refactor(workflow): R3-1 巨型流转方法拆分（测试先行）
- a17977952 fix(permission): 修复角色接口数据权限保存后刷新丢失的问题
- a92a91c10 给字段添加描述
- fe96d2dc6 docs(workflow): 工作流引擎现状总结背景文档
- c369650a2 docs(workflow): 组件规范检查表与交叉验证改进计划执行记录（R6）
- 3b045503d feat(workflow): 定时任务事件乐观认领与统计多方言真库验证（R5）
- 1ba1cde42 feat(workflow): 任务组件数据范围收紧与委托/已办能力（R1+R4）
- 0be187040 refactor(workflow): R3 结构优化（模板抽取/样板下沉/DAO 收口）
- dc1f27129 refactor(workflow): R2 治理收尾（状态语义统一/脚本可观察性/分层修复）
- 3918c5268 fix(workflow): R1 组件层缺陷修正与租户防护增强
- ea944f6f2 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- f8e3ccab6 暂存

## cloud-v0.1.20 - 2026-08-20

- Version: 0.1.20
- Previous tag: cloud-v0.1.19
- Source commit: dbc7c2361aff06fd5d2f13f155e0c424b8206e9b

### Changes

- dbc7c2361 修复：兼容云端 Web API 的 ESM 依赖加载
- 217af835e feat(mcp): 支持安全本地文件提交并发布1.4.0
- 079db7892 fix(mcp): 严格校验大页面工具参数并发布1.3.8
- c667c72e6 fix(locode): 修复页面提交契约与停滞判定
- 3d8400473 fix(agent): 优化子代理页面生成与日志诊断
- eb5db9195 fix(agent): 修复子代理自动委派与并发写入
- 51382f07f fix(agent): 阻止非法工具参数重复执行
- 45d681bc0 merge: 集成内置 AI Agent 优化
- f0b67e096 merge: 集成移动端 Agent 远程会话
- c7999a0d2 feat(agent): 增加 Pi 与 Claude 统一子 Agent 系统
- 0f2cbd93e feat(agent): 增加本地 Trace 日志与断流诊断
- 316307d04 merge(移动端): 同步主分支提交
- bf48323f4 Merge remote-tracking branch 'origin/master' into codex/mobile-websocket-chat
- e28dfebfc Merge master into codex/mobile-websocket-chat
- 26f91090e fix(editor-ui): 统一顶部 Tab 与默认面板联动
- e5d77ca95 feat: 支持文件树 Manifest 差异预览
- aac00ca5b fix(editor-ui): 修复顶部 Tab 与左侧面板联动
- 4d9fd37f0 feat: 增加文件树 Manifest 手动同步
- e0ea839d7 feat(ui): 将项目导入导出迁移到标题栏
- 36b736d9a feat(files): 支持多选复制移动并同步文件上下文
- d65335ba8 fix(editor-ui): 修复顶部 Tab 切换联动面板
- ba8793cd0 feat: add mobile agent remote chat

## cloud-v0.1.19 - 2026-08-18

- Version: 0.1.19
- Previous tag: cloud-v0.1.18
- Source commit: ed44c101dde4896e4febec19d3b1688d0a038653

### Notes

- 修复空项目直达链接错误进入我的应用

### Changes

- ed44c101d fix(shell): 修复空项目直达进入管理页
- 3359091dd test(dde): 数据中台集成测试默认排除，按 profile 启用
- c97bf2e34 feat(dde): 数据范围权限放开跨表表达式并统一表名匹配
- 9f9e5941c Merge remote-tracking branch 'origin/master'
- f3cd7236d Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 8d6dbd159 fix(documents): 帮助文档页修复重复接口请求、鉴权期间延迟加载与头像显示

## cloud-v0.1.18 - 2026-08-18

- Version: 0.1.18
- Previous tag: cloud-v0.1.17
- Source commit: a289b1143e526289efdee7c1b5e3b5ecbd2ef66a

### Notes

- 修复 MCP 状态灯跨时钟活动判断

### Changes

- a289b1143 fix(mcp): 修复状态灯跨时钟闪烁

## cloud-v0.1.17 - 2026-08-18

- Version: 0.1.17
- Previous tag: cloud-v0.1.16
- Source commit: f2383c4f516c64a4747fe20f6147b1446f2b0834

### Notes

- 修复多客户端 MCP 活动状态聚合与重连状态

### Changes

- f2383c4f5 fix(mcp): 修复多客户端活动状态聚合
- 67a21a037 chore: 合并远端 master 更新
- d16d664c2 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- d72b9e339 需改数据范围
- c7f926a8b fix（bugs）字段长度不对
- d45d5d2f1 fix(dde): 数据算子交叉验证修复——sqlRun 批量错绑与冲突检查、sqlQuery fail-loud 等
- c8afcbfcf fix(dde): sqlWrite 批量失败异常携带行号区间定位 + 死代码清理
- 08f0d519c chore: centit 依赖版本号 JDK21-SNAPSHOT 更名为 JDK17-SNAPSHOT
- 17b9b5de8 docs(dde): 数据范围权限文档整理——同步实施状态、删除失效计划
- 5c2a31862 i18n(dde): 数据范围表达式校验错误消息国际化
- 966266b36 feat(dde): 数据范围保存时编译校验 + 前端编辑界面与预设快捷模板（第二阶段收尾）
- caf8c7f6e fix（bugs）给用户查询添加过滤条件
- 7a4d3037e feat(dde): 数据范围机构表达式接驳与集合 in 展开（第二阶段步骤1）
- a83cf7900 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- d7636fc92 应用列表限制权限
- 2bdc2c9f2 fix(locode-shell): synced-vfs 删除容错——recycle 404 幂等 + 清理过时测试
- c42dfd86e feat(dde): 数据范围权限第一阶段——简化契约落地（零 DDL）

## cloud-v0.1.16 - 2026-08-18

- Version: 0.1.16
- Previous tag: cloud-v0.1.15
- Source commit: b990c3892c76241b683f4974e1431a51934a9133

### Notes

- 修复云端 MCP 状态灯路径与 WebSocket 通道

### Changes

- b990c3892 fix(mcp): 修复云端状态灯连接路径

## cloud-v0.1.15 - 2026-08-17

- Version: 0.1.15
- Previous tag: cloud-v0.1.14
- Source commit: 22dfbcaf458ff5c2e2d6b4bf4e79dda49405bb9d

### Changes

- 22dfbcaf4 fix(im): 修复会话字段类型推断
- b3b510760 feat(admin): 优化应用列表分栏与名称排序
- 0c8ba4ca6 fix(mcp): 修正失焦时活动标签未切换
- 6f2ef04d9 fix(mcp): 确保活动事件实时送达
- e0ea38c6d fix(mcp): 支持逐文件引用已提交依赖
- 5634186b5 feat(locode): 发布逐文件生成工作流
- f381f43f7 fix(locode): 修正 V1 同步状态重试
- 5da72810a fix(editor): 优化 MCP 逐文件预览与同步状态
- 67f39c5e6 fix(db): 修复连续发布后表状态未刷新
- 32afd0f99 fix(db): 优化数据库表聚焦与无闪刷新
- d3636b53f fix(mcp): 严格校验数据库元数据同步
- b1fae58e1 fix(mcp): 保持活动序列跨重启递增
- d71e8be90 fix(editor): 可靠刷新外部数据库元数据
- 4cbc12feb fix(db): 兼容 H2 物理表扫描与同步状态
- 9c603bd9a docs 更新文档
- 3c517b101 docs: complete data scope permission design
- 7cd6fcf84 docs: correct centit-persistence development baseline
- 3fe37171a docs(dde): 新增阶段3-4集成能力总结报告与后续行动计划，纠正陈旧口径
- aede1bf83 docs(dde): README 决策补三条边界措辞 + 新增 session 接力提示词
- c378e5edb Merge branch 'master' into worktree-feature-scope-power
- e1fed9322 docs(dde): 数据范围权限设计补充三条边界（对齐研发平台定位）
- 6a0431cd7 refactor(auth): 统一 M2M token 端点路径并收紧 API Client 授权语义
- 8eeb87e1b chore: 从仓库移除误提交的 .claude/settings.local.json
- 663650ad3 chore(build): 默认跳过测试运行，加速 mvn install/deploy
- 1ddc7282e docs(dde): 0.2 core 全量 595/595 重跑确认
- 6a09641ce Merge branch 'worktree-feature-scope-power'
- adaa836c9 docs 添加 提示词和分析报告
- 1de26f551 merge master: 同步最新进展；保留数据范围权限设计 v0.2（P0 已落地）
- 252fd4837 feat(dde): 数据范围权限 P0 — 补齐算子覆盖 + 统一注入工具 + 缺陷修复
- 820d17774 docs(dde): 0.1 结论"并发"细化为"生产规模并发"
- e058ac82a test(dde): 补 M4.1 本地门（P1-6）全页基线+deadline+并发泄漏
- 7ded0fde8 test(dde): 补 M3.3 本地门（P1-5）深链基线+递归deadline+并发泄漏
- 1d5e393e6 docs(dde): 新增数据范围权限设计方案
- 5b7dbe9ba feat(dde): M3.2 血缘摘要字节门（P1-4）与 fieldMap JSON 写入修复
- c7252be71 docs(monitor): 新增平台服务监控能力设计方案与研发计划
- 3fd6b304b docs(dde): 新增数据范围权限设计方案
- c4737a732 fix(admin): 修复租户切换后用户/机构下拉数据未刷新的缓存键缺陷
- 31d0280e6 删除旧版本的规范，这个不在使用，并且会干扰新版本的内容
- 1d659364d feat(dde): 阶段3-4元数据/血缘/质量有界组合与 C1 增强，闭合 P0 门禁
- 37e58d499 chore(mcp): 准备发布 1.3.4 实时活动版本
- 0085a4d37 fix(mcp): 修复窗口失焦时未自动打开变更资源
- 02cc87253 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- ca76ebfbc feat(mcp): 实现实时变更跟随与设计器聚焦
- cdc473685 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- c8fd3fdbc 小bug+微调
- cd0f7d601 test(dde): DdeMysql 集成测试基类内置默认 MySQL 测试库
- 251fe07ff feat(dde): userManager/sessionData 算子增强，闭合用户状态与凭证生命周期3缺口
- 3c13422b1 fix(dde): 修复 userFilter/unitFilter roleFormula 分支判断反转，新增系统管理算子完备性分析文档
- 8e2f8b8ea 修改用户是否能够创建租户的逻辑。
- 9b82b422a fix(im): 修复会话列表显示和刷新问题
- 20d3b228e fix(mcp): 隐藏已撤销的访问令牌

## cloud-v0.1.14 - 2026-08-10

- Version: 0.1.14
- Previous tag: cloud-v0.1.13
- Source commit: 30e48713d0b6b61a0501a451d63509ff180699d6

### Changes

- 30e48713d feat(mcp): 支持安全复用令牌并同步发布版本
- aa6d359f9 fix(cloud): 根治 Skills 漂移与重复构建

## cloud-v0.1.13 - 2026-08-10

- Version: 0.1.13
- Previous tag: cloud-v0.1.12
- Source commit: eda22bda8bb7dfdcb6026a917b9ddb5f79c0fd44

### Changes

- eda22bda8 chore(skills): 同步 Locode Skills 发布清单
- 54cb78fbd feat(mcp): 增加用户级令牌与租户防串线校验
- d30ec6aa5 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 94279308f chore: ignore local generated reports
- 54c828c85 feat(calendar): add visual attendance cell templates
- e125c830c Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- e7fb76ebc zuida huanyuan
- 529ebaf94 stage3-4: 新增治理组合模板与真实库集成测试基线
- 045cce7a3 Merge branch 'feature/dde-stage2-job-orchestration' into master
- a9fe16899 stage2: correct dependency test evidence
- b4292ebaa stage2: align roadmap control scope
- 4a661a19d stage2: record closeout evidence and conditions
- 6b31c226d stage2: add JobRun query performance index
- f341c332b stage2: close orchestration race and e2e gaps
- 9d7ade1eb stage2(docs): 同步迁移后的文档引用到 BestPractice，并忽略 .pnpm-store
- a318d9db6 stage2(docs): 新增作业调度算子编排分析并归集最佳实践文档
- aeb8f2df1 stage2: document hub operator runOpt contracts
- db77cd16e 整理代码
- 1f3b3a050 stage2(m2.7): acceptance report and doc closure
- ba64b5d0e stage2(m2.6): real MySQL cross-process E2E coverage
- 7b58e6139 stage2: fix job orchestration correctness bugs
- ba5251786 stage2(m2.5): sync gateway contracts and operator descriptors
- 039ce4c45 stage2(m2.4): add jobRun query and control operations
- 37bdc1719 stage2(m2.3): add jobDependency sensor
- dd5a5a663 stage2(m2.2): add jobSubmit operation
- fac6ef2d5 stage2(m2.1): share job orchestration service
- 570186dc1 stage2(m2.0): freeze job orchestration contract

## cloud-v0.1.12 - 2026-08-07

- Version: 0.1.12
- Previous tag: cloud-v0.1.11
- Source commit: d8845a9b9bb4a39beb598fbec1494665b08a562a

### Notes

- 修复 Manifest 同步面板点击扫描后自动关闭，并补充孤儿草稿回收确认

### Changes

- d8845a9b9 chore(skills): 同步 Locode Skills 发布镜像
- fcf96531e fix(files): 修复 Manifest 同步弹层交互
- 5a9786533 chore(git): 忽略考勤审计产物
- 0541f40bc fix(后台): 默认启用 MCP PAT 并放行云端来源
- e64d8e230 docs: add data middle platform stage2 plan
- f72ee2f88 merge: 合并数据中台阶段1交付
- 2aba5278a feat: 完成数据中台阶段1集成闭环
- 2a03ebe84 fix(发布): 稳定后台镜像构建与推送
- 4096d9736 feat(mcp): 支持空目录删除并升级版本
- 6e5f9e0fd chore: 合并远端 master 完成云端发布
- 283dc9ed1 整理代码
- 1385e931d feat(dde): M0.8 前端 作业配置i18n + 日志与状态面板(T类型任务状态)
- 04384c898 feat(dde): complete stage0 S2-S7 repairs
- d0a026553 plan(dde-midplatform): 确认 sqlRun 支持 DDL，闭合 ddlSync 前置
- e77d7683d stage0(plan): 更新 M0.8/M0.9 交接（P0 修复后状态）+ 纳入验收复核报告
- de235219a stage0(cleanup): 删除重构遗留死代码（callApiFromAgent / LEGACY_TASK_EXCHANGE）
- fcfcc7d53 stage0(P1/P2): A 档低成本修复
- d9306d776 stage0(P0): 修复 M0.2–M0.7 六项阻断问题
- 691569b6d stage0(plan): 新增 P6「不过度设计」原则与 P0-6 单 agent 前提说明
- 0b8d49e7f stage0(plan): 新增 M0.8/M0.9 续作交接文档
- ee01f2d82 stage0(M0.7): 作业配置 UI（gateway 编辑器扩展）
- 8a3ceb571 stage0(M0.6): jobContext 算子 + 四源同步 + businessDate 注入
- 7779f3634 stage0(M0.5): 告警 + 作业管理 REST API
- 6d100d214 stage0(refactor): M0.2-M0.4 调整为 PENDING 队列模式（控制/执行分离）
- 6630cd46d stage0(M0.4): DAG 依赖触发 + 补数据
- 4c5c19b03 stage0(M0.3): 失败重试 + 断点续跑
- 897d111a4 stage0(plan): 补充前端里程碑 M0.7/M0.8（作业配置UI + JobRun监控页）
- 319dd346f stage0(M0.2): 异步执行 + JobRun 状态机
- 8ace51bfd stage0(M0.1): JobRun 模型 + JobConfig 解析
- de2ca6933 stage0(dde): 新增 f_dde_job_run 建表 SQL 并统一计划表名
- f71cdc09d Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 075d110b6 功能限制
- c70c60317 docs(dde): 澄清阶段0 JobRun 存储策略——存平台 MySQL 而非 ES
- 151a6b3f5 docs(dde): 新增阶段0增强 timed-task-agent 详细工作计划
- 206891087 refactor(dde): 重命名 analysis 包为 hub、gateway-analysis 为 gateway-data-hub
- 93a6028b9 重构代码
- 5794ffa69 docs(dde): 新增数据中台业务拓展差距分析与开发计划
- 37f4e6c5e test(dde): drop flaky timing baselines, keep memory guard in sqlWrite perf test
- 49b354630 docs(transaction): record rdb-connection recheck findings and p3 outcomes
- 8b9082206 fix(resource): finalize read-only leases and harden dynamic jdbc edges
- f76ca5fe0 docs(transaction): record rdb-06 and acceptance matrix results
- 86cd4024a test(transaction): verify pool non-accumulation over repeat runs
- 4f5208531 fix(transaction): expose close failures as observable state
- bc31b0845 docs(transaction): finalize remediation execution record
- 71c17fa4d 整理代码
- 9c8f488fb docs(skills): 同步数据治理算子 P1 增强到节点契约描述
- 8f29f8f13 整理代码
- 381171d53 docs(skills): 补全 gateway-analysis 三原语组件契约描述
- c65f43559 feat(transaction): expose scope age and pool safeguards
- 1d9c17ca4 docs(skills): examples/nodes 对齐 ${} 双场景结论（模板推荐 {expr}，cycle source 已废弃）
- 8128faa65 test(transaction): enforce active scope contracts
- d2b171866 fix(resource): centralize runtime service refresh
- cc94812f4 fix(transaction): unify transaction segment outcomes
- 8ddf77708 fix(transaction): fail closed leases during scope completion
- 260e4392a fix(transaction): make write failures rollback-safe
- 0689d4a3c test(transaction): verify production entrypoint scopes
- a998a785e fix(transaction): establish rdbms connection lifecycle baseline
- dc53c3a88 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 1dd6322e0 name
- 57510d3e3 docs(transaction): analyze non-spring rdbms pool management
- ddceffda0 docs(ai-prompt): 模板场景推荐用 {expr}（省略 $），${expr} 仅向前兼容
- fb881ce53 docs(ai-prompt): 澄清 ${} 在表达式里仅用于特殊变量名，普通变量名直接写
- f97a1a0f6 docs(ai-prompt): 新建 formula.md 表达式解释器文档并统一 AI 契约
- 7e6ff72d8 fix(dde): Demo map 拼接改用直接表达式（${} 是模板写法，不包拼接表达式）
- 1d7200e32 fix(dde): schemaInspect 加 catalog 参数 + optFlowExample cycle 更新 loopObject
- a0cb780e6 fix(dde): 修正 DATASET_JOIN_TYPE_LEFT 拼写错误 leftJ→left
- 3ef01f64e fix(www): 修复同步项目文件删除后刷新复活及批量删除中断
- b4ec0465d fix(www): 统一插件包入口为源码，修复 applications 依赖解析失败
- df3bf1376 feat(dde): 阶段3五类组合Demo文件化与真实MySQL运行（批次C+D）

## cloud-v0.1.11 - 2026-08-06

- Version: 0.1.11
- Previous tag: cloud-v0.1.10
- Source commit: f4f899572746859928bc19f70dbca585b026aae2

### Changes

- f4f899572 fix: 修复云发布构建后的 Git 状态误判
- 7c6727677 fix: 修复技能清单跨平台构建漂移
- 53f2449d8 fix: 修复同步冲突内容缺失恢复
- e428251ba feat(mcp): 支持文件结构批处理与工作区 V2
- 551742a00 feat(mcp): 支持三客户端无 CLI 自动配置
- db9249a32 fix(文件管理): 明确空目录状态并修正同步冲突摘要
- 3b0680fae feat(文件管理): 重构双源工作区增量同步与本地缓存
- 1aae0c166 fix(文件管理): 修复文件加载半提交与孤儿草稿循环
- ce9b615db fix(文件管理): 修复批量删除竞态与文件复活
- 796ba3d9d fix: 统一 React 19.2.7 并修复 Gateway 测试环境
- fc1a681e7 test(dde): sqlAnalyze 补 CTE/merge using 子查询血缘完整性测试
- a60991da4 feat(dde): schemaInspect 细粒度明细上限与 sqlAnalyze parser 场景测试
- 4f83aaccf fix(dde): 完善数据治理三原语资源/安全契约并补 Operation 级测试
- 0693a947c style(skills): 规范化源 md 末尾换行，根治 build 产物 diff 循环
- d10400eb6 feat(gateway): 接入数据分析节点并统一画布渲染
- 16aec34c7 chore(skills): 同步 skills 产物到源
- 8bc137bcc fix(www): 修复 locode-skills 构建与 applications vite build OOM
- f0af9d6d8 feat(www): preview:web 新增 -t 0 localhost 后台预设，支持 -p 指定端口
- eb4be9dbb docs(dde): 添加阶段2阶段3交叉验证报告
- 03a45fb17 修改注释位置
- e307c1d31 refactor(file): 拆分 FileManager 为 FileLibraryManager，OptNodeParamUtil 下沉 adaptor
- a04ce8f46 test(dde): 新增 sqlWrite/sqlQuery/relations 真实 MySQL 集成测试与性能门禁(39 项)
- 486319625 perf(dde): sqlWrite merge 批量化消除 N+1 并启用 rewriteBatchedStatements
- ec3c47149 docs(dde): 补充 recordMatch 算子功能与使用场景注释并合并重复循环
- 1a39e3ad6 fix(dde): 实施数据治理算子审查报告的三批收尾修复
- 96361632b feat(dde): 新增 sqlAnalyze/schemaInspect/recordMatch 三原语并同步 QueryUtils 重构
- 9928e542c Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 712cbc635 启动报错
- 7cdcaff2a feat: complete P1 DDE operator enhancements
- 36c02666f refactor(dde): clarify adaptor and core boundaries
- 518d71ea3 feat(dde): complete phase0 closeout
- 4031b69de docs(dde): record performance-first closeout constraints
- 9e14bf7ac refactor(dde): simplify runtime execution and serialization
- 11569506d feat(dde): establish P0 governance execution baseline
- 7c61dbaa9 docs: establish DDE phase0 operator baseline
- 57d996de1 docs: add DDE data governance operator analysis
- eb3b358e6 docs: add check operator enhancement plan
- 0b5e9d52b 修改注释中的错误信息
- 4363ec272 chore(skills): 同步 Locode Skill 生成内容
- e781ff4cc fix(auth): 修复登录验证码与认证流程
- 352179730 fix(agent): 修复 Pi 上下文压缩消息顺序
- 4b3077982 docs: refine six operator enhancement plan
- 44ac5e87a fix(locode-shell): 支持局域网 IP 访问前台开发服务
- 3451feafd feat(skills): 独立发布 Locode Skills 并强化 MCP 契约校验
- 833dc1308 fix(agent): 修复 Locode Glob 根目录文件匹配
- a05cc23d5 fix(agent): 修复 Pi 工具调用分片聚合
- d0cce09de fix(applications): 将 Issue 反馈入口移入用户菜单
- b5513b7dc fix(locode-shell): 恢复应用运行预览登录态传递
- 6b7aa26f1 fix(dev): 迁移 applications 本地端口并修复误复用
- 1df08a7ab fix(documents): 补充编辑器依赖与开发别名
- a4e293536 chore(repo): 忽略 Locode 迁移临时目录
- 516c68af5 feat(agent): 支持 Claude 与 Pi 双 Agent 切换
- 985e552d8 feat(locode): 完善待办系统 MCP 与人员机构组件
- b5b2a896f fix(locode-shell): 应用 Logo 等文件预览地址在开发环境不可达
- 8aae7697f feat(admin): 我的应用列表支持列表/卡片视图切换
- c0940fc3c chore(mcp): 将 npm 包迁移至 @locode2 作用域
- 2c3f2aa8f feat(mcp): 改用 Redis 存储个人访问令牌
- 1160bb385 feat(mcp): 增加 PAT 隔离认证与安全配置向导
- 2301a6c0d fix(mcp): 隔离浏览器与 Node 运行时依赖
- e956bd661 feat(mcp): 支持独立运行与多客户端协作
- e55b0c32c test(core): 修正 JWT 篡改令牌用例的篡改位置
- e48129810 fix(docker): 一体化镜像 nginx 增加 /apis/locode/ 代理
- 14451a083 chore(config): 更新 Redis 服务地址
- 76aff0d1f docs: clarify cascade configuration modes
- aea814eb7 docs: simplify pre-release batch operator design
- 0a1329ccc 记录提示词
- 743e76e74 docs: add phase one batch operator enhancement plan
- 2bfb77881 整理代码
- d2d85c82a docs: clarify data governance operator abstraction
- b5ef59a91 docs: add data governance operator enhancement plan
- ac9eafd1e docs: add ontology investment decision report
- c7f846b00 docs: add ontology development plan
- 9f72d7426 docs: add business ontology design proposal
- 1c45734f7 整理代码
- 16553f8ae feat(transaction): complete P2 resource pool lifecycle
- 3d8b074bb 整理代码
- 3318fab4c implement DDE P1 transaction safeguards
- e066d6796 整理代码
- 83bbfcc05 add structured DDE transaction outcomes
- dc565e239 document DDE transaction design and roadmap
- 31bef2d51 report manual multi-database transaction outcomes
- 35914c51f record multi-database transaction outcomes
- fe71af0e2 fix DDE transaction and resource lifecycle management
- 73fbf040f refactor workflow services and converge node closing
- da446b814 refactor(workflow): 碎片类合并 + 低风险清理（Cleanup/Stats 合并、死依赖、事务修复、i18n 下沉）
- bcb1e759b refactor(workflow): FlowEngine 归位删除 + 命名/语义一致性重构
- 369397c30 fix(workflow): publishFlowDef 锁包住事务修复发布版本号竞态
- 01261ff78 refactor(workflow): 拆出 FlowDefinitionMetadataService + 优化只读事务
- d23a76132 refactor(workflow): 清理旧拼写命名与零调用死代码
- dacc85568 refactor(workflow): 统一任务迁移 Command/计数/事务语义
- a59a69cbf refactor(workflow): 统一流程状态批量联动规则
- ef517e94a refactor(workflow): 任务查询 Service 入口强制可信租户
- 353cd9833 docs(workflow): consolidate refactoring plans and review
- d9769f215 refactor(workflow): remove legacy manager facades
- 8a17e432b refactor(workflow): Phase5 续 FlowView 端点和服务更名统一 + 流程执行上下文增强
- dab990cc3 refactor(workflow): Phase5-P0 删 7 个零调用死代码方法 + 修 FlowInstManagerImplTest 项3 测试债
- 597fb0db6 sql 添加创建V_FLOW_INST_STATE视图脚本
- 71f0315b8 refactor(workflow): Phase4 P2/P3/P4 结构清理(分页兜底+FlowWarning去重+@Transactional去冗余)
- 6280315f9 fix(workflow): Phase4-4 FlowTimedTaskImpl 修 expire 单项隔离缺失与定义未判空
- 50b6dc033 refactor(workflow): Phase4-1 UserTaskListDao 抽共享 SQL 片段重构 4 非方言方法
- 54e678b9d docs(workflow): Phase4 项1 UserTaskListDao 重构方案 + H2 视图测试策略
- c54f0a7b5 refactor(workflow): Phase4-3 抽 FlowInstanceCleanupService
- 5aa92b725 refactor(workflow): 补 3.1-viewFlowInstance 拆 FlowViewProjectionService，Phase 3 收尾
- 7e45bb684 refactor(workflow): 3.5-2 迁移流转核心到 FlowExecutionService，FlowEngine 作 Facade
- 46a3a8904 fix documents tree drag while editing
- 2435568dd refactor(workflow): 3.5-1 抽 FlowExecutionService（close+end 独立关闭）
- 9745d7b84 refactor(workflow): 3.4-2 抽 FlowAssigneeResolver + 补 selectTransitions 到 FlowRoutingService
- e1595e09c refactor(workflow): 3.4-1 抽 FlowRoutingService（路由出口选择）
- aa2739792 docs(workflow): Phase 3.4/3.5 引擎核心重构方案 + 新会话恢复指引
- c228ba4ef docs(workflow): 集成测试完成（createInstance+submitOpt+不变式3/4），3.4/3.5 安全前提就位
- 779367a96 fix documents editor theme and upload handling
- 63e48d26c test(workflow): submitOpt H2 集成测试通过（不变式 3/4 完整覆盖）
- bd55de013 test(workflow): createInstance H2 集成测试通过（端到端创建流程实例+首节点）
- 30c8b2388 docs(workflow): 记录集成测试基础设施突破（context+建表+DAO 打通）
- 9b81a18ef test(workflow): centit DAO + H2 端到端验证通过（FlowInstance save/get）
- dbea76359 test(workflow): H2 建表验证通过（schema.sql 75 表加载成功）
- 8b2223198 test(workflow): 主应用 H2 集成测试基础设施打通（context 启动成功）
- 4497c112c docs(workflow): 补集成测试明确方案（6 步）+ core 已 install
- 3ae194c43 docs(workflow): 记录集成测试多障碍调研（core 跨模块 + background-apis 独立 + H2 兼容 + Redis/ES）
- 908fd7624 docs(workflow): 更新进展——集成测试 core 受阻调研 + 写命令守卫测试
- 8d3778f97 chore(workflow): 添加 H2 测试依赖，补充 createTables.sql 建表脚本
- 326f95f28 test(workflow): 补 FlowEngineImpl 写命令守卫测试（createInstance/submitOpt 入口）
- 2e65c16d7 docs(workflow): 更新 Phase 3 进展（3.3 完成 + 3.4/3.5/3.6 风险评估）
- 21ce5a17d refactor(workflow): 拆分任务服务 Query/Delegation/Transfer（Phase 3.3）
- a6c8e5aec docs(workflow): Phase 3 路线图与进展日志
- 28356db15 refactor(workflow): 拆分上下文服务 Variable/Team/Organize/Timer（Phase 3.2）
- d814329f0 refactor(workflow): 拆分 FlowQueryService/FlowStatsService（Phase 3.1 第一步）
- bd1fdf074 test(workflow): 补工作流 Phase 3 不变式测试保护网
- d354a427c 完善项目文档功能及相关适配
- 5b8e01492 refactor(workflow): Phase 2 收尾——4 处写命令 JSONObject 改为强类型 DTO
- 071f8d4a8 refactor(workflow): Phase 2 命令与查询契约统一
- c51dfb415 fix(workflow): 任务迁移方法加事务并修正 ByOs→ByApp 命名
- 48324550e docs(workflow): Phase 2 重做方案与 P0/P1 核查更正
- 9bfea59fe fix(workflow): internationalize DDE tenant guard errors
- 083b0e8b9 fix(workflow): complete phase 0 and phase 1 fixes
- 733691767 docs(workflow): prioritize confirmed fixes before refactoring
- 488e2b781 docs(workflow): explain priority and phase mapping
- 443d92d5d docs(workflow): clarify DDE authorization boundary
- 47ccd87fe docs(workflow): 补充引擎代码评审与重构计划
- 5dc47fee7 不符合规范
- 49e97fb44 feat(workflow): 添加流程查询与统计组件
- 5338234c0 修改npe缺陷
- bcf6a5553 文档接口前端参数名不对
- 9115493ca fix: tenant switch persistence
- 50c3911ee 整理代码
- 4104299f1 保持一致
- bbb728028 refactor DDE API log naming
- 988fa841e refactor DDE log management and permissions
- 4cf151a62 更新依赖和 admin 插件样式调整
- 198f95aac 重构 documents 插件：合并组件、简化 API、优化样式
- 082d5645f fix Elasticsearch deep pagination and add help document search
- d042c5167 完善注释
- 066b001b4 ！删除废弃apps/admin
- 4a6771047 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 6653a10a3 二级菜单租户管理权限
- c82f8ad9e Merge remote-tracking branch 'origin/master'
- 8ba19578e 添加注释
- a8fd34d9d 修复一体化 Docker 构建依赖
- cc276b73d feat(mcp): 支持多应用连接与应用级路由
- b04a55400 Merge remote-tracking branch 'origin/master'
- f2e13339b 修改了一个标题
- de3f6ebaa fix(issues): 恢复 GitHub 风格 Issues 图标
- 354ca8596 fix(issues): 使用任务日志保存 Issue 元数据
- 46bdce1f0 fix(application): 复用原有应用统计接口
- 48627c2c1 fix(admin): 补充应用删除预检动作白名单
- 7da881d32 feat(application): 增加应用安全删除与强确认流程
- 29f86e231 fix(editor-ui): 仅在我的应用页隐藏 AI Agents 面板
- 62c285bca feat(applications): 菜单切换时更新浏览器标题
- f023f6ae8 feat(issues): 完善 Issue 模板与富文本编辑体验
- 07c2451b2 fix(issues): 修复图片粘贴上传与预览闪烁
- 264dc9a02 feat(issues): 完成 Issue 前后端与 IDE 深度集成
- b0b08b0df docs(propaganda): 新增乐扣宣传260716 PPT 与改版结构大纲
- d919936a2 整理代码
- ed3f4b2df feat(agent): expose scheduler runtime status
- 8c8d98b2c 修改配置想默认值
- 03c9b5398 fix(api): separate mandatory and optional scheduled tasks
- 6a52a3e7a refactor(api): configure maintenance tasks with Spring scheduling
- e9fd52abe 移除 对 centit-quartz-extend 的依赖
- 96a2e4e82 refactor(agent): remove custom quartz extension dependency
- de2d24075 更新配置文件
- d1ba8fa28 更新配置文件
- ba4eff52f feat: bind file backup options from configuration
- 79b98d373 refactor: execute file backup with ApplicationRunner
- 2c1f8f0e6 docs: document task agent configuration and startup
- 44b936566 refactor: migrate file backup to Spring Boot configuration
- 677612ad3 整理代码摘要
- cd0d98fd9 perf: simplify equivalent stream and hex processing
- 6c87ed917 refactor: modernize equivalent switch branches
- f1b10690a refactor: simplify repeated type casts
- 670d7e002 refactor: modernize low-risk JDK17 syntax
- 5d1ce038c build: establish JDK17 release and test baseline
- 435e636e7 整理代码
- e1e1b1dfe refactor: 替换废弃的 StringUtils API
- 9334b1ff5 整理代码
- 9e29bd934 国际化默认设置为中文
- f7749367f refactor(workflow): internationalize flow engine errors
- 24c52a5db feat(system): add tenant API client management
- 088f83d55 整理代码
- 80cb5f434 refactor: isolate draft and debug session authorization
- 15d76a97e refactor: separate draft run and debug session routes
- d52c286c4 build: centralize core dependency versions
- 874a9617b docs: add authentication refactor handoff report
- 4570fe241 docs: clarify directory extensions and m2m tokens
- 614cdb4bd refactor: harden authentication flows
- 18de0a59c 更改配置文件参数
- 0d8194517 use unified tenant directory routes
- 8d094d6d3 refactor tenant directory and LDAP responsibilities
- 113add93f fix(认证): 接入第三方状态清理定时任务
- a24f745cb 整理代码
- c91544917 feat(认证): 完成 P7 M2M JWT 认证
- ff9fa3e75 docs(认证): 同步重构现状与后续研发路径
- eda3a84f1 feat(认证): 完成 P5 并统一认证配置
- 1b0343e6b feat(pm): 完成 Issue Lite 后台接口与测试
- 3d1f7d72d feat(认证): P4 SSO 协议适配器抽象 + CAS 打样
- 420d21eed feat(认证): P2 USBKey 挑战-应答登录方式
- 9585b3f13 refactor(认证): P0/P1 收尾调整：包结构与接口下沉
- 84a72db6a 小bug
- 147d5d42e Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- a9083e388 泡泡
- 4ff60eacf feat(接口文档): 优化 Swagger 请求参数展示
- c9574f2ec fix(接口文档): 避免显式结构显示无效推导警告
- 69ec2770c Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 85a65e8ce Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 84f950a64 修改群消息重复bug、新增群添加成员
- c35b572e0 feat(接口文档): 完善 Swagger 生成与展示
- 543e085ff refactor(认证): P1 引入 AuthenticationMethod 抽象包装现有三条登录路径
- f25eee50e refactor(认证): P0 抽取登录收尾逻辑 LoginSessionHelper
- f6962f1ed docs(认证): 从认证重构方案中移除实名认证内容
- b57642463 认证方案增强路线与计划
- 8c0b6e887 feat(im): improve group avatars and image paste send
- dad6bae5a 更改初始化脚本
- 28fed4a9c fix(应用): 修复 Swagger 文档展示与路由
- 2b57d2e80 docs(审批): 提交实施清单并忽略临时目录
- 60cfa72ed feat(应用): 添加 Swagger 文档页与入口
- 28d6d97ad fix(接口): 修复 Swagger 图标标记读取
- 87ae0ded1 refactor: 抽取应用运行入口 URL 公共方法
- 0621f4417 feat(接口): 支持 Swagger 文档生成与文件树标识
- de0a1d8a6 docs(propaganda): 丰富 PPT 大纲并生成 shenbiIDE.pptx
- 9995c4e52 docs(propaganda): 新增 PPT 大纲文档
- 4c78e4b99 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 44778578a 合并测试专用 i18n 资源到主 dde 消息文件
- dae97d886 refactor: clean up im plugin types and styles
- 9fa4fc2d5 暂存下
- 717e01676 feat: 优化个人设置租户创建流程
- 5a52d1e07 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 0255e067c feat: 优化IM群聊与成员管理交互
- 3b7ad563c 重命名资源文件
- 5db7940de 删除没有意义的日志信息
- e62b78599 修改bug，字段名错误
- 3f772647a 注释掉没有什么价值的日志信息
- 13095ae07 添加函数 canCreateTenant
- c822063d9 给isDeleted 设置默认值false
- 412e5fc69 迁移老版本中的合理修改代码
- 17f4980cf Polish IM image preview overlay
- e7927688a IM群组管理和查询均有错误，已修复
- 034bc0c5b Adjust IM chat avatar presentation
- fa3eb8dad Refine editor shell and IM behavior
- 0f6f5be73 feat(admin): refine role-based readonly behavior
- 302328b07 整理代码
- c4f9c6101 Restrict admin activity groups by tenant role
- 694095f75 Adjust admin application permissions and IM badges
- 09da98aae Refine preview IM notifications and member permissions
- b2f41ba14 完善IM的上传，群聊
- 08ebde0af 新消息提示框
- 8182164e3 优化代码
- 63c037bad feat(dde): 接口文档端点加访问权限控制
- 63bdaf5b1 refactor(dde): MCP 端点改名 user-tools → mcp-tools + 清理未用 import
- a5ba0438c feat(dde): P1 收尾 - user-tools detail/cursor + 应用目录关联 + 单测
- 27a80a5c4 Merge remote-tracking branch 'origin/master'
- ba7b29a79 feat(dde): P1 后端 - 接口元数据/文档组装/MCP/Postman 导出

## cloud-v0.1.10 - 2026-07-07

- Version: 0.1.10
- Previous tag: cloud-v0.1.9
- Source commit: 8800d6618364171257ab8c44cd737f2191c68594

### Changes

- 8800d6618 Merge remote-tracking branch 'origin/master'
- 660f16fcf Merge branch 'codex/fix-admin-jump-prefix'
- 3a767a3a9 整理代码，准备下一步DOC文档开发
- 180d0df85 整理代码，准备下一步DOC文档开发
- f8010d94d docs(dde): 新增接口元数据/接口文档/MCP 工具规范与研发计划
- 9fb71e9e3 fix(locode-ai): 修复内置 AI 工具重复注册
- 30ef0f3bc fix: 应用无 pageId 时默认打开首个菜单页
- 4bd9539e6 fix: 修复图标组件类型构建错误

## cloud-v0.1.9 - 2026-07-06

- Version: 0.1.9
- Previous tag: cloud-v0.1.8
- Source commit: f01d1617763c9ba0754ae509175db6737f8356f1

### Changes

- f01d16177 fix: 修复云发布构建类型错误
- c0ae5fe8a fix: 修正应用和 IDE 跳转前缀
- dc1a32405 暂存下
- c21d597c0 fix: 修复AI发票附件识别失败状态
- b15f2fb8e Merge remote-tracking branch 'origin/master'
- 424b6eded fix: 改用Locode文件接口上传AI附件
- f14113722 整理代码
- 974d61c83 整理代码
- 09283a772 fix: 避免只读AI工具触发页面写操作
- 50f552336 Merge remote-tracking branch 'origin/master'
- 354000467 feat: 完善请假报销 AI 工作台确认与发票上传
- 257d6ce90 feat: add captcha input for locode password reset
- ee9413002 fix(agent): 保留运行时对话历史
- ea09232f2 fix(agent): 注入运行时日期上下文
- 39d5b09ec Merge branch 'codex/ai-kb-config-chat'
- 7aebd168c Merge branch 'codex/figma'
- f9c8b60dd merge: 合并 master AI 工作台工具联动
- 1f2ccd248 merge: 合并 AI 工作台工具联动
- 05f881c5e feat: 支持 AI 工作台工具成功联动
- 3e145f5b8 Merge branch 'codex/ai-kb-config-chat'
- 4fb13a978 docs(skill): 补充 React Page 多文件与接口调用规范
- 7cb844846 merge: 合并知识库文档查看接口
- b29d766d7 feat(agent): 增强知识库文档查看接口
- 9eda3cac5 整理代码
- 98e20f1c9 merge: 合并 Agent Runtime 调试修复
- ec4742394 fix(agent): 修复知识库与业务工具运行时调试链路
- 31f34cdb0 整理代码, 给修改密码添加验证码
- 609e20a56 feat(react-page): 支持 Locode 运行时请求
- cf1625368 fix(applications): 优化菜单背景色预设
- 355e068a5 merge: 合并 Locode MCP 数据库表结构工具
- 0e51bd59c feat(mcp): 补齐 Locode 数据库表结构工具
- 3b9f15c5a feat(applications): 增强外观设置抽屉
- a98a81225 fix(react-page): 修复编辑态模块预览解析
- d0c14f837 fix(applications): 设置抽屉内容宽度文案中文化
- eb24d6133 merge: 合并应用外观设置抽屉
- 251423eba feat(applications): 新增应用外观设置抽屉
- 2aac403f3 Merge branch 'codex/sc-datav'
- 0e93413b3 Merge remote-tracking branch 'origin/master'
- d462a802d fix(react-page): 展开多文件模块草稿
- 91a9d6482 merge: 合并 Agent Runtime 路径修复
- 6a6f249ad fix(runtime): 修正 Agent Runtime 请求路径
- dfe86b206 merge: 合并 Agent 工具集管理接口
- 776b77bc8 chore: 更新 Claude Code 本地命令权限白名单
- 0e2ee33a9 refactor(im): listMyOneTimePages 支持过滤条件+分页查询
- 02d542463 feat(im): OneTimePage 增加保存接口 + creator 权限校验
- d5028c586 feat(agent): 增加工具集管理接口
- 19442d4c7 merge: 同步远端 master
- 3446a03ec merge: 合并 React Page 多文件模块能力
- 63d0a849b feat: 完善 AgentBubble 模型配置与工具运行时
- fc4691084 feat: 支持 React Page 多文件模块草稿
- 19b24c076 feat(figma): 支持通过链接直连导入设计
- ec18dba7c feat(agent): 打通文档知识库问答闭环
- b6e1f401f feat(figma-importer): 支持 Figma 像素级导入模式
- 4181916a3 feat(agent): 增加知识库文档与提示词配置接口
- dc6a46ca1 feat(AgentBubble): 支持知识库文档配置
- 81db38a3c fix(figma-importer): 拒绝非 Figma JSON 导入
- 4bc8bae83 fix(AgentBubble): 修复流式 Markdown 显示
- a483e3c32 feat(react-page): 支持源码级大屏依赖
- cef9a35b0 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 373769e79 接通websocket
- e13725937 未登录修改密码时后台自主获取用户信息
- 76be1d4c1 merge: 合并远端 master
- c6971ce08 fix(IM): 修复 WebSocket 消息处理器注册
- b5047aceb feat(react-page): 支持源码级大屏依赖
- 21085340d merge: 合并 AgentBubble 编辑态预览修复
- d16cc63a9 fix(AgentBubble): 对齐编辑态预览并支持画布选中
- 0e00c7da5 fix(preview): 修复依赖预构建解析
- 7cd96f06f feat(react-page): 支持复杂 TSX 页面资产引用
- 3b456204e merge: 合并 AgentBubble 运行时模型配置
- 8c3752ab7 feat(AgentBubble): 支持运行时模型下拉配置
- 3e191e691 fix(短信): 增强阿里云短信失败诊断
- 0268d3ecb feat(文件上传): 增加源文件下载按钮
- 01b8900dc fix: 补全 sc-datav 示例类型入口
- a4538a6eb fix(文件): 修正预览文件响应扩展名
- a91d79508 merge: 同步 master 到 AgentBubble 运行时修复分支
- 8a44d566b fix(applications): 修复 AgentBubble 运行时接口前缀
- 19effabbf merge: 合并 sc-datav React 页面示例
- 7329fe794 feat: 接入 sc-datav 大屏 React 页面示例
- 9294660c5 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 4277be39d 小报错
- 748a48b1d debug(im): 添加 STOMP 客户端调试日志
- 2cee29d9e Merge branch 'master' into codex/x-mcp-im
- a1c253e83 fix: 补全 AgentBubble 画布预览输入区
- 55a7c9365 fix(im): 添加 IM 消息服务端确认回执
- 524d11d80 fix(preview): 注册文件上传组件预览
- f2c750104 feat(editor-ui): 支持拖拽调整调试结果宽度
- 94629a948 整理代码
- 65b1c4293 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- c231e414b 密码过期重置密码
- 7069a40e0 修改 修改密码认证权限的bug
- 449ea31e1 修改 修改密码认证权限的bug
- 3efada00b refactor(im): 架构纠偏 v3 — Agent 前置到前端浏览器（子系统B 模式）
- ba7dc4fb9 merge: 合并 Figma 页面导入试验
- de0a8a2c5 feat(preview): add figma page import spike
- 847337dfe merge: 合并 AgentBubble 智能聊天组件
- c072014c0 feat: 新增前台 AgentBubble 智能聊天组件
- 17ee46f44 fix: 修复文件上传分类参数
- 0eb88c271 fix(react-page): 修复 iframe 预览组件点选
- 98b0430a0 feat(react-page): 支持画布选中组件并编辑属性
- 0b3913b54 feat(im): 第一阶段 P1 — IM 智能助手 Java 基础设施
- efccb9d10 docs(im): IM 智能助手开发方案与 MCP 能力描述接口设计

## cloud-v0.1.8 - 2026-07-01

- Version: 0.1.8
- Previous tag: cloud-v0.1.7
- Source commit: 3f19fe71a38ad168e5d63620c31aea79361018ef

### Changes

- 3f19fe71a fix(publish): 修复 Cloud 发布前缀
- cbb48802b merge: 同步远端 master
- 53ce514c0 加一个注销账号

## cloud-v0.1.7 - 2026-07-01

- Version: 0.1.7
- Previous tag: cloud-v0.1.5
- Source commit: 2f734b442c7eb0f1e5d6b3207b37caca7091f6d2

### Changes

- 2f734b442 fix(publish): 为 Cloud 发布注入构建内存参数
- f033eb14e build node max
- ccdf1b4ff Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 7ed37faa3 登录后租户默认选择bug
- 876f77ff1 fix(locode-shell): 修复 React Page 画布子路径解析
- f3d1d550c merge: 同步远端 master
- bffdf6406 feat(react-page): 对齐 JSON 画布编辑体验
- 6b71b2684 fix(applications): 统一表格加载提示
- 4ae202f16 暂存
- 907febb0a feat(react-page): 支持代码优先运行时预览
- 8c7abcecb fix(preview): 复用已启动的 web-api 服务
- ce10be5da 暂存
- 4ba2015d3 fix(dev): 修复本地端口占用误判
- a835ff829 chore(gateway): 更新测试 React 版本
- 007f52f36 feat(debug): 接入 DDE 单步调试会话
- 58232e817 chore(applications): 复用已启动的运行时服务
- a945a57dd docs: 补充文件上传组件使用规范
- d643f0b3e feat: 新增文件上传业务组件
- b17142cc1 feat(react-page): 支持 Three.js 受控外部依赖
- aa622e94d Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- e83a0a6d7 个人创建租户
- 8ecb761e1 Merge branch 'codex/mcp-context-relations'
- 1de4ffc28 feat(react-page): 支持受控外部依赖加载
- ddb46d2ca 添加消息类型，和生成式页面存储表 F_ONE_TIME_PAGE
- 09d2cfc85 fix(applications): 修复运行页固定宽度与弹窗交互
- 01ed4ac8b docs(mcp): 细化 P0~P5 执行计划，补充 JSON 转换规范与附录
- 585cd1e6b feat(skills): 新增 Locode React Page TSX skill
- 23e930fb5 feat(locode-mcp): 支持元数据表数据 CRUD
- 5b03e2ed3 feat(mcp): 支持创建 React Page TSX 草稿
- 901497f49 feat(database-er): 支持 AI 创建元数据关联并优化 ER 关系展示
- 395c4b2e3 feat(admin): 修正应用本地数据库创建与解除关联
- d2e97bbd9 feat(租户管理): 支持系统管理员邀请用户直接加入租户
- 41b0bb2a0 feat(database-er): 完善数据库类型品牌图标
- 21ff33940 feat(database-er): 使用数据库品牌图标替换缩写徽标
- 68c8f05c5 fix(database-er): 修正发布后结构差异误判
- 565dc96c8 feat(database-er): 增加 ER 状态颜色图例
- 1ac234b38 fix(database-er): 修复 AI 发布后 ER 状态刷新
- 9ffa08c70 fix(database-er): 减少资源打开重复请求并增加加载提示
- 164a3cfd8 fix(database-er): 修复 ER 布局保存后丢失
- b2f3670d5 fix(database-er): 修复 ER 自动布局和位置持久化
- 5b9090678 fix: 修复 AI 生成 ER 表字段丢失
- 82cd6d397 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 049729499 后端没有把 /ws 握手绑定到当前登录用户的 userCode
- b71024a0c feat(react-page): 补齐代码页面配置面板
- 75ab5a486 feat(docker): 支持前后台一体 Cloud 镜像
- 04ec7500c fix(docker): 保留进入 IDE 的应用 ID 参数
- 0b1326806 feat(docker): 支持 Cloud 镜像代理后台接口
- 1cb4c8c68 feat(docker): 统一 Cloud 前台 publicUrl 为 locode2
- fa005a9ea Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 6b8ed4491 聊天上传文件
- dcd1c2038 fix(deploy): 修复 Cloud 单镜像本地启动失败
- a52afb6b4 feat(deploy): 支持前台 Cloud 单镜像 Harbor 发布
- d727b6fe9 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 4500f224a 完善IM
- fb4d29236 docs(mcp): MCP 服务现状分析与生成能力提升方案
- 723391f62 fix(deploy): 修复 Cloud Docker 干净环境构建
- 750861604 fix(react-page): 修复 TSX 编辑诊断和图标
- a558be93c fix(react-page): 按 TSX 解析裸文件名页面
- f0c2b3f09 docs(locode-api): 补充网关节点端口规范
- eccca3a74 fix: preview:web 自动递增预览端口
- 0850c3829 fix: preview:web 复用已启动服务
- 85e009f08 feat: 新增 React 代码页面 PoC
- 34a2a82d3 feat(deploy): 支持前台 Cloud Docker 一键发布
- 72233b3f3 fix(editor-ui): 统一顶部 Tab 与默认面板联动
- 8ddfff14b feat: 支持文件树 Manifest 差异预览
- 4291670df fix(editor-ui): 修复顶部 Tab 与左侧面板联动
- 345b92981 feat: 增加文件树 Manifest 手动同步
- 1a9af20ac feat(ui): 将项目导入导出迁移到标题栏
- 6006a7494 feat(files): 支持多选复制移动并同步文件上下文
- 1d190cd8c fix(editor-ui): 修复顶部 Tab 切换联动面板
- ec97eefa8 重构IM体系
- 752134efb Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- e9cef5af3 搭建IM架构
- 7607c198e docs(workflow): 添加工作流引擎分析与优化方案文档
- b14d1236e Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- cd111e4a7 整理代码
- 739154562 fix(appshell): workbench 自动同步 effect 用 isNewWorkbenchPanelTarget 短路，避免覆写用户点击 activity bar 后的状态
- 05c5da6dd feat(inspector): 属性面板顶部显示文件ID并支持一键复制
- 709b56581 feat(gateway): 接口配置面板显示文件ID并支持一键复制
- b0eaf7242 chore(dev): web-api 未启动时 preview 代理返回 503，避免启动期 ECONNREFUSED 噪音
- 7fda2f183 fix(artifacts): 替换 node:crypto 为 Web Crypto，修复浏览器构建报错
- 621163d4d 安全增强：新增 CSRF 防护过滤器 + 启用账号登录失败锁定
- d6cf1113d chore: 升级 pnpm 至 11.9.0
- 41bcf696d Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- a920dc554 统一Locode文档ID为12位小写hex：新生成12位，校验器兼容历史8位
- 7569dfe38 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 843d577c5 修复VditorContent bug
- 4ce241fec 代码整理：清理 unused import 及格式调整
- 990060c09 用 Caffeine 重写框架缓存（阶段3收尾-5）：MetaDataCache evict接入/optApiCachedMap/extendedCodeRepo
- 260e4fe30 用 Caffeine 重写框架缓存（阶段3收尾-5）：MetaDataCache evict接入/optApiCachedMap/extendedCodeRepo
- e4e0bdee2 阶段日志
- 2c6ace834 用 Caffeine 重写框架缓存（阶段3收尾-5）：MetaDataCache evict接入/optApiCachedMap/extendedCodeRepo
- 9e02cbdc8 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- ac2dc125e 创建vditor-tools插件
- 001fbd770 用 Caffeine 重写框架缓存（阶段0-3）：CodeRepositoryCache/SecurityMetadata/RouteMetadata/MetaDataCache
- bfbd4b9a2 修改测试用例
- e430a084d 修复框架缓存漏刷导致的数据不一致问题
- 55cee2c5e Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 0e1d3bea1 小bug
- b099e2d34 feat: 增强 Locode MCP 工具能力
- 275dc5521 添加缓存刷新

## cloud-v0.1.6 - 2026-07-01

- Version: 0.1.6
- Previous tag: cloud-v0.1.5
- Source commit: ce10be5da594abdd2057445a521e868302e7e92f

### Changes

- ce10be5da 暂存
- aa622e94d Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- e83a0a6d7 个人创建租户
- 8ecb761e1 Merge branch 'codex/mcp-context-relations'
- 1de4ffc28 feat(react-page): 支持受控外部依赖加载
- ddb46d2ca 添加消息类型，和生成式页面存储表 F_ONE_TIME_PAGE
- 09d2cfc85 fix(applications): 修复运行页固定宽度与弹窗交互
- 01ed4ac8b docs(mcp): 细化 P0~P5 执行计划，补充 JSON 转换规范与附录
- 585cd1e6b feat(skills): 新增 Locode React Page TSX skill
- 23e930fb5 feat(locode-mcp): 支持元数据表数据 CRUD
- 5b03e2ed3 feat(mcp): 支持创建 React Page TSX 草稿
- 901497f49 feat(database-er): 支持 AI 创建元数据关联并优化 ER 关系展示
- 395c4b2e3 feat(admin): 修正应用本地数据库创建与解除关联
- d2e97bbd9 feat(租户管理): 支持系统管理员邀请用户直接加入租户
- 41b0bb2a0 feat(database-er): 完善数据库类型品牌图标
- 21ff33940 feat(database-er): 使用数据库品牌图标替换缩写徽标
- 68c8f05c5 fix(database-er): 修正发布后结构差异误判
- 565dc96c8 feat(database-er): 增加 ER 状态颜色图例
- 1ac234b38 fix(database-er): 修复 AI 发布后 ER 状态刷新
- 9ffa08c70 fix(database-er): 减少资源打开重复请求并增加加载提示
- 164a3cfd8 fix(database-er): 修复 ER 布局保存后丢失
- b2f3670d5 fix(database-er): 修复 ER 自动布局和位置持久化
- 5b9090678 fix: 修复 AI 生成 ER 表字段丢失
- 82cd6d397 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 049729499 后端没有把 /ws 握手绑定到当前登录用户的 userCode
- b71024a0c feat(react-page): 补齐代码页面配置面板
- 75ab5a486 feat(docker): 支持前后台一体 Cloud 镜像
- 04ec7500c fix(docker): 保留进入 IDE 的应用 ID 参数
- 0b1326806 feat(docker): 支持 Cloud 镜像代理后台接口
- 1cb4c8c68 feat(docker): 统一 Cloud 前台 publicUrl 为 locode2
- fa005a9ea Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 6b8ed4491 聊天上传文件
- dcd1c2038 fix(deploy): 修复 Cloud 单镜像本地启动失败
- a52afb6b4 feat(deploy): 支持前台 Cloud 单镜像 Harbor 发布
- d727b6fe9 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 4500f224a 完善IM
- fb4d29236 docs(mcp): MCP 服务现状分析与生成能力提升方案
- 723391f62 fix(deploy): 修复 Cloud Docker 干净环境构建
- 750861604 fix(react-page): 修复 TSX 编辑诊断和图标
- a558be93c fix(react-page): 按 TSX 解析裸文件名页面
- f0c2b3f09 docs(locode-api): 补充网关节点端口规范
- eccca3a74 fix: preview:web 自动递增预览端口
- 0850c3829 fix: preview:web 复用已启动服务
- 85e009f08 feat: 新增 React 代码页面 PoC
- 34a2a82d3 feat(deploy): 支持前台 Cloud Docker 一键发布
- 72233b3f3 fix(editor-ui): 统一顶部 Tab 与默认面板联动
- 8ddfff14b feat: 支持文件树 Manifest 差异预览
- 4291670df fix(editor-ui): 修复顶部 Tab 与左侧面板联动
- 345b92981 feat: 增加文件树 Manifest 手动同步
- 1a9af20ac feat(ui): 将项目导入导出迁移到标题栏
- 6006a7494 feat(files): 支持多选复制移动并同步文件上下文
- 1d190cd8c fix(editor-ui): 修复顶部 Tab 切换联动面板
- ec97eefa8 重构IM体系
- 752134efb Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- e9cef5af3 搭建IM架构
- 7607c198e docs(workflow): 添加工作流引擎分析与优化方案文档
- b14d1236e Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- cd111e4a7 整理代码
- 739154562 fix(appshell): workbench 自动同步 effect 用 isNewWorkbenchPanelTarget 短路，避免覆写用户点击 activity bar 后的状态
- 05c5da6dd feat(inspector): 属性面板顶部显示文件ID并支持一键复制
- 709b56581 feat(gateway): 接口配置面板显示文件ID并支持一键复制
- b0eaf7242 chore(dev): web-api 未启动时 preview 代理返回 503，避免启动期 ECONNREFUSED 噪音
- 7fda2f183 fix(artifacts): 替换 node:crypto 为 Web Crypto，修复浏览器构建报错
- 621163d4d 安全增强：新增 CSRF 防护过滤器 + 启用账号登录失败锁定
- d6cf1113d chore: 升级 pnpm 至 11.9.0
- 41bcf696d Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- a920dc554 统一Locode文档ID为12位小写hex：新生成12位，校验器兼容历史8位
- 7569dfe38 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 843d577c5 修复VditorContent bug
- 4ce241fec 代码整理：清理 unused import 及格式调整
- 990060c09 用 Caffeine 重写框架缓存（阶段3收尾-5）：MetaDataCache evict接入/optApiCachedMap/extendedCodeRepo
- 260e4fe30 用 Caffeine 重写框架缓存（阶段3收尾-5）：MetaDataCache evict接入/optApiCachedMap/extendedCodeRepo
- e4e0bdee2 阶段日志
- 2c6ace834 用 Caffeine 重写框架缓存（阶段3收尾-5）：MetaDataCache evict接入/optApiCachedMap/extendedCodeRepo
- 9e02cbdc8 Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- ac2dc125e 创建vditor-tools插件
- 001fbd770 用 Caffeine 重写框架缓存（阶段0-3）：CodeRepositoryCache/SecurityMetadata/RouteMetadata/MetaDataCache
- bfbd4b9a2 修改测试用例
- e430a084d 修复框架缓存漏刷导致的数据不一致问题
- 55cee2c5e Merge branch 'master' of gitlab.centit.com:ctm/products/locode-platform
- 0e1d3bea1 小bug
- b099e2d34 feat: 增强 Locode MCP 工具能力
- 275dc5521 添加缓存刷新

Cloud release entries are generated by `pnpm publish:cloud` and `pnpm publish:cloud:docker`.
