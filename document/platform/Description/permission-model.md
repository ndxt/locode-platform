# 通用权限分层与Agent授权

当前分层：认证主体 → 租户成员/系统角色 → 应用开发/管理角色 → 应用资源R/W → API操作授权A/菜单授权M → 数据范围 → 服务最终归属/状态断言。控制器Filter/CertificateFilter和服务断言协同，不因前端可见或工具描述存在而省略真实鉴权。

身份规则见 [system](../../system/Description/contracts.md)，workspace和A/M授权见 [application](../../application/Description/contracts.md)，资源/表达式见 [resource](../../resource/Description/contracts.md)，数据范围/strict SQL见 [DDE](../../dde/Description/contracts.md)，实例与办理见 [workflow](../../workflow/Description/contracts.md)。

## 授权场景

| 场景 | 必须核对 |
| --- | --- |
| 开发读/校验 | 真实主体、租户/应用、工件所属、读取/编辑权限，读取失败不能当为空 |
| 暂存/保存 | 真实目标和完整正文、scope、来源版本/CAS、所选变更、现行工具确认语义 |
| 发布/DDL/导入恢复 | 发布权限、冻结计划/摘要、当前generation/依赖、明确意图与真实执行回执 |
| 业务查询/办理 | 当前业务用户/应用/任务参数、行级数据范围、Java最终执行授权；开发PAT不代替普通角色 |
| 定时/API Client | 可信服务端主体与租户应用绑定；没有浏览器LoginInfo不伪造Session/审计IP |

DDE数据范围按需启用：目标未配置则按既有操作授权处理；配置无效fail-close；元数据query/update自动注入，参数SQL用strict锚点且核覆盖。匿名/API Client/定时场景各有主体规则，不把用户表中没有账号等同无权限上下文。

工具治理需要请求与操作身份、来源版本、选择/确认、错误/回执和审计相互关联，真实写入与只读观察区分。未来统一授权登记/审计归集不能绕过当前Filter和领域服务，也不把Prompt里的授权语句视为服务端许可。
