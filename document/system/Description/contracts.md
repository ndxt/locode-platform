# 身份与授权合同入口

所属领域：system。状态：当前契约。更新：2026-11-16。

| 合同                                                          | 权威说明                                                                                           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 验证码、loginConfig、自助改密、会话 Redis/H2 一次性许可和退出 | [authentication](authentication.md)                                                                |
| JWT有效期、client_credentials、换发与无refresh_token          | [m2m-token](m2m-token.md)                                                                          |
| LDAP/CAS/OIDC参数、HTTPS、敏感字段及SAML2预留                 | [user-directories](user-directories.md)                                                            |
| WX/DD/QQ/FS绑定、回调和扫码                                   | [third-party-login](third-party-login.md)                                                          |
| 应用/模块、菜单M授权与接口A授权                               | [应用workspace合同](../../application/Description/contracts.md)                                    |
| 资源、机构表达式与行级范围                                    | [资源合同](../../resource/Description/contracts.md)、[DDE合同](../../dde/Description/contracts.md) |

所有租户、应用、角色和数据资源的归属在服务端核验；目录可见、菜单隐藏、合法token、前端按钮禁用均不能代替接口鉴权。企业目录配置不回传secret，未提交的敏感字段保持现有更新语义。

## 工作组成员维护

项目组与G类文件库组的成员角色统一为 `manager/member`。I类项目文件库直接复用项目组，P类个人及U类机构库不建组。成员维护仅通过 `/sys/group`，`GroupController`处理会话、响应包装和操作日志；成员授权、真实归属租户、有效人员校验、组锁和提交后的权限缓存失效由 `WorkGroupManager` 统一执行，不依赖文件库管理服务鉴权。

| 接口 | 当前规则 |
| --- | --- |
| `GET /sys/group/{groupId}` | 本组manager/member可查看成员 |
| `POST /sys/group` | 本组成员邀请同租户有效人员，固定新增member；重复邀请复用原记录 |
| `PUT /sys/group` | 仅本组manager可调整已有成员角色，不能降级最后一位manager |
| `DELETE /sys/group/{groupId}/{userCode}` | 仅本组manager可移除成员，不能移除最后一位manager |
| `POST /sys/group/handover` | 本组manager将管理权交给本组有效member，原manager变member；移交给本人保持原样 |

上述规则适用于项目和文件库组；`groupId=topUnit`的租户工作组保留独立的租户角色和管理员/所有者授权规则。项目研发能力、文件读写及数据库切换见[平台权限合同](../../platform/Description/permission-model.md#项目与工作组角色)，本轮源码、隔离测试和公司开发库迁移范围见[验证记录](../process/workgroup-roles-20261116.md)。

## 用户角色关系

`GET /sys/power/appRole/{applicationId}` 供应用人员授权和 IDE 菜单管理选择角色。服务端从启用应用解析租户，验证登录用户是该租户成员。成功响应的 `data` 是角色数组，包含 `roleCode`、`roleName`、`roleType`、`applicationId` 和 `topUnit` 等原生字段。候选只含当前应用、当前租户的 `S` 类业务角色，并排除保留角色代码。角色删除后立即退出目录。研发权限矩阵及其 PAT 工具使用 `GET /sys/power/application/{applicationId}/roles`，按原有研发权限读取含租户通用和公共角色的目录。

`UserRole` / `F_USER_ROLE` 只维护用户与角色的关联、租户归属、说明和创建审计。当前产品不提供成员有效期：没有 `obtainDate/secedeDate`，`createTime` / `CREATE_TIME` 仅是创建时间，不参与角色加载或鉴权。撤销关系通过原生删除入口完成。

角色管理、用户管理、机构用户管理及应用权限插件的角色成员页不显示有效期列或日期输入，也不提交这些旧字段。迁移旧系统的时间条件不等于当前产品缺少必需字段；源授权的迁移取舍由应用迁移任务明确处理，不能将创建时间解释为生效时间。
