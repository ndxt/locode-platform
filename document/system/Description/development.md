# 系统领域开发入口

先确认认证主体：浏览器Session、开发PAT、API Client或定时任务。修改权限须同时检查Filter、CertificateFilterAspect、SecurityMetadata及领域断言，不从Prompt推断授权。

企业SSO新增协议在 `system/sso` 实现独立适配器；校验一次性state、issuer/audience、回调来源、HTTPS与nonce。厂商私有签名或token协议不混入通用OIDC适配器。普通账号、LDAP与第三方绑定复用LoginSessionHelper。

认证配置真源是 `config/AuthProperties.java` 与后台 `src/main/resources/application.yaml`。部署参数和环境注入见 [运维](../../operations/README.md)。错误使用双语i18n，日志不记录密码、token、目录secret或回调凭证。

## System 维护组件

组件参数和示例见 [系统功能节点](../../dde/Description/system-nodes.md)。`userManager` 更新按原始输入提供的非 null 字段保存，避免实体 getter 默认值覆盖未提交的排序；`unitManager` 在原 update 中调整父机构及整棵子树路径，明确 null 父机构可改为顶层；`userRoleM` 重复保存保留创建信息，重复撤销允许无操作。`userUnitM` 及既有密码处理方式保持。

字典维护统一使用 `dictManager`，以 `optObject=item|catalog` 与 `optType=create|update|delete` 组合，默认 item。Operation 只解析参数并调用资源领域 `DictionaryManager`，单条删除、增量更新和目录级联由该 Manager 处理；不新增表、角色定义维护、脱敏或通用控制框架。
