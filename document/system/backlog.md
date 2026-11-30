# 系统领域遗留工作

原认证专题核对日期为 2026-10-14。SYS-08 于 2026-11-12 完成扫码有效期修复和隔离回归。其余事项按各自的场景和环境验收。

| ID | 类型/状态 | 当前事实和未完成原因 | 重开条件、下一步与验收 |
| --- | --- | --- | --- |
| SYS-01 | 条件型待验收 | CAS/OIDC已有协议实现，真实客户IdP及证书轮换需按客户环境联调 | 客户给定IdP/issuer/回调配置后，用隔离目录验证成功、重复/过期回调、nonce、密钥轮换、代理与JIT归属 |
| SYS-02 | 暂缓建设 | SAML2只预留目录类型，无适配器 | 真实需求确认后实现独立适配器与签名/时钟/重放/属性映射测试；不得宣称已支持 |
| SYS-03 | 暂缓建设 | 生物识别和代表用户授权服务器不属于现行M2M | 明确凭证/密钥生命周期及授权方式后分别设计，不能自动加refresh_token或伪用户 |
| SYS-04 | 条件型建设 | 企业微信/钉钉私有企业协议不一定符合标准OIDC | 取得厂商实际协议后判断是否需要专用适配器，验证签名/token/userinfo与异常响应 |
| SYS-05 | 环境部署核对 | DDL、M2M/USBKey开关及安全默认值需逐环境确认 | 目标部署前核查数据库约束、Redis、密钥注入、Cookie/代理/CSRF/限流；源码有配置不证明远端启用 |
| SYS-07 | 环境联调：消费级第三方登录 | 代码已有WX/DD/QQ/FS适配，客户app注册/回调/审核与真实授权仍需实际环境 | 由应用所有者提供合法client配置，验证取消、过期state、绑定冲突、扫码一次性与回调白名单，不把模拟回归当厂商现场通过 |
| SYS-08 | 有效期修复已完成，隔离 H2 回归通过 | 浏览器完成扫码登录时，消费 SQL 同时判断扫码类型、已确认状态和现有失效时间，并以更新行数决定能否继续登录。[完成登录](../../locode-platform-core/src/main/java/net/locode/platform/system/service/impl/ThirdAuthManagerImpl.java) · [条件更新](../../locode-platform-core/src/main/java/net/locode/platform/system/dao/ThirdAuthStateDao.java) | 已验过期未清理和缺失失效时间时，轮询均显示过期，完成动作保持未消费且未写登录态。两次并发完成同一有效记录只成功一次。[隔离回归及适用范围](Description/testing.md#sys-08-扫码登录有效期) |

早期认证专题的历史来源为 Git `b9177d40d` 下原 `document/system/process/auth-refactor`；SYS-08 的依据为本表链接的现行代码。
