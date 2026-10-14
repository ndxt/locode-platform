# 系统领域开发入口

先确认认证主体：浏览器Session、开发PAT、API Client或定时任务。修改权限须同时检查Filter、CertificateFilterAspect、SecurityMetadata及领域断言，不从Prompt推断授权。

企业SSO新增协议在 `system/sso` 实现独立适配器；校验一次性state、issuer/audience、回调来源、HTTPS与nonce。厂商私有签名或token协议不混入通用OIDC适配器。普通账号、LDAP与第三方绑定复用LoginSessionHelper。

认证配置真源是 `config/AuthProperties.java` 与后台 `src/main/resources/application.yaml`。部署参数和环境注入见 [运维](../../operations/README.md)。错误使用双语i18n，日志不记录密码、token、目录secret或回调凭证。

租户基础数据迁移的定义和测试资产归 `core/src/test/resources/migration/workbench`；业务运行时读取的是正式Gateway和平台存储，修改仓库夹具不会改变已发布数据。
