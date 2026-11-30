# 平台工程开发约定

源码目录README维护包/模块接口，根AGENTS与locode-www/AGENTS维护代理工作规则；document维护跨域说明。改动前从 [文档中心](../../README.md) 到所属领域README/合同，再读代码和测试，必要事项查唯一backlog。

平台使用 Java 17、Spring Boot 3.5 和 Maven。前端使用 React、TypeScript、Vite 和 pnpm 工作区。宿主位于 `locode-www/apps/`，共享组件和编辑器插件位于 `locode-www/packages/`。编辑器插件共用前端 schema 和 PluginContext 协议。旧 Vue、admin 和独立 IM 宿主已移除。

文档中心、模板中心、研发中心和领域中心由现有 5173 Web 宿主提供入口，业务接口随 8080 Java 主服务部署。领域中心采用独立工作区包 `locode-www/specialty/`，复用门户样式、品牌资源及平台 API 客户端。后端领域代码集中在 `locode-platform-core/src/main/java/net/locode/platform/specialty/`。需要研发智能体时，宿主按现有配置调用独立的 3100 ShenBi 引擎。[四大基础模块与统一入口](architecture.md#四大基础模块与统一入口)

后端采用PO/DAO/Manager/Controller分层，@Controller+@WrapUpResponseBody、手动校验、ObjectException与双语i18n；Fastjson2为领域JSON，日期/字符串沿现有工具。新错误不硬编码中文，日志使用SLF4J参数化占位。

数据库/资源、事务、权限与版本修改先明确领域所有者。运行Schema/配置/模板、部署SQL、自动化fixture与校验工具放代码；document只链接。旧合同替换时同时更新所有活动调用方、Skills、文档、测试，删除无现行用途的兼容别名和副本。

构建/测试/部署分开。先跑有意义的最小现有测试，路径资产迁移验证原字节和加载；跳过测试的package/install不是测试通过。拉取/同步/切分支后启服务按 [运维流程](../../operations/Description/operations.md) 与根AGENTS核停后台、core安装、API打包、前端frozen install和登录/代理/模块验证。

文档新增、过程收编、backlog与渐进检索规则见 [documentation-structure](documentation-structure.md)。
