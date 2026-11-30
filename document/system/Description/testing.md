# 系统领域验证

2026-11-07：核对 UserRole、DAO 与鉴权链，确认成员有效期已简化掉，createTime 仅记录创建时间。
清理 admin 三个管理页及 permission 角色成员页的旧日期输入/列/提交字段，组件行为和插件测试分别
20/20、98/98 通过，类型检查通过。没有改动真实授权；详见[本轮修复记录](../../mcp/process/migration-issues-20261107.md)。

此前认证文档整理只核对代码，没有执行真实账号改密或SSO授权。

认证回归检查AuthController登录策略、自助改密真实Session绑定、一次性许可过期/重放/并发消费、当前自动登录凭据撤销及退出异常。许可跟随会话 Redis/H2 后端，独立于缓存开关；H2 回归还检查共享撤销与消费独立提交。Redis测试使用本机隔离实例，不能把Mock或H2通过当作真实Redis或远端IdP验收。

SSO验收需实际IdP的成功/取消/重复回调、过期state、issuer、密钥轮换及代理回调；M2M核验开关、密钥、资源前缀和租户/应用/角色边界。认证重构的历史构建失败与现行Maven中ByteBuddy agent配置分开判断，不沿用旧失败作为当前阻塞。

2026-10-12云端认证发布曾验证后台30项认证、13项会话/Redis及前端相关范围；生产浏览器只检查匿名登录页面和策略接口，没有提交生产用户改密。该历史验收不等于本轮重验或所有环境已部署。

## SYS-08 扫码登录有效期

2026-11-12 使用 JDK 17 和隔离 H2 内存库，从扫码状态查询和完成登录的服务入口核验。到期未清理、缺少失效时间两例均返回 `EXPIRED`，实际记录保持 `C`，会话写入和登录流水调用均为零。并发例让两个请求在原浏览器会话校验通过后同时发起条件更新，只有一个返回用户，记录变成 `U`，会话和流水各写一次。数据库使用实际 DAO；会话管理和登录流水以替身计数。[扫码有效期测试](../../../locode-platform-core/src/test/java/net/locode/platform/system/service/impl/QrCodeLoginExpiryTest.java)

运行 `mvn -pl locode-platform-core -am test '-DskipTests=false' '-Dtest=QrCodeLoginExpiryTest,ThirdAuthCleanupTaskImplTest,LoginSessionHelperTest' '-Dsurefire.failIfNoSpecifiedTests=false' -B`，新测试 3 例、清理任务 2 例和登录收尾 2 例全部通过，无跳过。验收范围为服务和持久化逻辑，真实设备与第三方厂商联调归 SYS-07。[系统待办](../backlog.md)

## System 维护组件（2026-11-02）

`SystemMaintenanceH2Test` 使用隔离内存 H2、真实 DAO 和事务，覆盖用户省略排序不覆盖、显式排序更新、null 跳过、未知属性不触发整实体更新；机构改父与全部后代路径、显式 null 改根、错误父机构及写入中途失败回滚；用户角色创建信息与重复撤销；既有用户机构增改删及最后关系保护。10 项通过，`userUnitM` 生产实现未改。

字典组件的参数分派、真实写入、事务和前后端契约验证见 [增强方案实施记录](../process/system-component-enhancement-plan.md#实施记录2026-11-02)。相关 `RolePowerManagerImplTest` 中一项锁定角色与应用目录断言失败，在实施前提交 `d6bfe9a04` 的独立源码副本中复现，不能将整组回归记为全通过。

## 8890 系统管理应用（2026-11-13）

系统管理应用在 8890 提供机构管理、人员管理、数据字典、只读企业日历和日志查询；人员详情的“用户角色”负责本应用角色的添加与移除，无独立授权入口。应用没有业务表。字典目录只从现有关联中选择，条目写入由服务端校验当前应用的 W 关联；角色维护按应用及成员所属租户校验。[字典与人员角色组件](../../dde/Description/system-nodes.md) · [角色目录接口](contracts.md#用户角色关系)

人员与字典页使用宿主的 `app.applicationId` 构造查询，角色候选按同一 ID 过滤。8890 本机正式页回读时，两类列表请求均为 HTTP 200，角色候选含“系统维护员”，字典返回 7 个关联目录；此次浏览器检查没有更改真实角色或条目。对两个应用 ID 和缺少应用上下文的页面动作也作了独立验证。[运行时上下文](../../platform/Description/application-runtime-storage.md)

提交前的定向回归：后端 7 个测试类共 45 项通过，覆盖字典目录读取、条目写入、角色范围和研发接口的独立权限规则；前端引擎 367 项、应用页面宿主 14 项通过，DDE 组件契约对齐检查通过。研发权限矩阵允许本租户通用角色，人员管理的应用角色候选排除该类角色，两个入口分别测试。

原生应用工件在系统管理应用 Git 的 [development 提交 1f440741](http://gitlab.centit.com/gitlab/ctm/centit/system-admin/-/commit/1f4407414d620d920f3927c5ffbbaf2247e1f677)。该开发快照收录后台已保存的定义，远端已核验；没有生成新的发布标签。快照不备份实际人员或个人角色分配。[应用归档范围](../../application/Description/workspace-exchange.md)
