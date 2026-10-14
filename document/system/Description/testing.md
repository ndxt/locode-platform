# 系统领域验证

本轮文档整理只核对代码和迁移测试输入，没有执行真实账号改密、SSO授权或数据迁移。

认证回归检查AuthController登录策略、自助改密真实Session绑定、一次性Redis许可过期/重放/并发消费、当前自动登录凭据撤销及退出异常。Redis测试使用本机隔离实例，不能把Mock通过当作真实Redis或远端IdP验收。

SSO验收需实际IdP的成功/取消/重复回调、过期state、issuer、密钥轮换及代理回调；M2M核验开关、密钥、资源前缀和租户/应用/角色边界。认证重构的历史构建失败与现行Maven中ByteBuddy agent配置分开判断，不沿用旧失败作为当前阻塞。

基础数据迁移覆盖Migration*Test的H2/JDBC事务、主键与账号关系、快照过期、幂等、回滚、暂停/停止、安全范围。工作台五组Node检查位于 `locode-platform-core/src/test/resources/migration/workbench/tests`；本轮五组通过，未运行真实迁移任务。

2026-10-12云端认证发布曾验证后台30项认证、13项会话/Redis及前端相关范围；生产浏览器只检查匿名登录页面和策略接口，没有提交生产用户改密。该历史验收不等于本轮重验或所有环境已部署。
