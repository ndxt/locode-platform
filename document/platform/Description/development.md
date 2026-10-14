# 平台工程开发约定

源码目录README维护包/模块接口，根AGENTS与locode-www/AGENTS维护代理工作规则；document维护跨域说明。改动前从 [文档中心](../../README.md) 到所属领域README/合同，再读代码和测试，必要事项查唯一backlog。

Java17、Spring Boot3.5、Maven；现代前端React/TypeScript/Vite、pnpm工作区。活动实现位于apps/*、packages/*和editor-plugins/*，不恢复Vue/admin/独立IM宿主。前端类型/schema真源和唯一PluginContext协议不在各插件重复定义。

后端采用PO/DAO/Manager/Controller分层，@Controller+@WrapUpResponseBody、手动校验、ObjectException与双语i18n；Fastjson2为领域JSON，日期/字符串沿现有工具。新错误不硬编码中文，日志使用SLF4J参数化占位。

数据库/资源、事务、权限与版本修改先明确领域所有者。运行Schema/配置/模板、部署SQL、自动化fixture与校验工具放代码；document只链接。旧合同替换时同时更新所有活动调用方、Skills、文档、测试，删除无现行用途的兼容别名和副本。

构建/测试/部署分开。先跑有意义的最小现有测试，路径资产迁移验证原字节和加载；跳过测试的package/install不是测试通过。拉取/同步/切分支后启服务按 [运维流程](../../operations/Description/operations.md) 与根AGENTS核停后台、core安装、API打包、前端frozen install和登录/代理/模块验证。

文档新增、过程收编、backlog与渐进检索规则见 [documentation-structure](documentation-structure.md)。
