# 系统与认证

覆盖平台登录、租户/机构/用户/角色、企业目录、机器身份和基础数据迁移。认证完成后再选择租户/应用并核验权限，未加入租户的普通平台账号也可以登录。

| 阅读任务 | 文档 |
| --- | --- |
| 认证链路与身份边界 | [架构](Description/architecture.md)、[登录与改密](Description/authentication.md) |
| 协议与配置 | [合同](Description/contracts.md)、[M2M](Description/m2m-token.md)、[企业目录](Description/user-directories.md)、[第三方登录](Description/third-party-login.md) |
| 租户基础数据迁移 | [迁移说明](Description/basic-data-migration.md) |
| 修改与验证 | [开发](Description/development.md)、[测试](Description/testing.md) |
| 条件型待建设与覆盖限制 | [遗留工作](backlog.md) |

源码位于 `locode-platform-core/src/main/java/net/locode/platform/system` 及 framework/certification、framework/filter。应用授权见 [application](../application/README.md)，数据权限见 [dde](../dde/README.md)。
