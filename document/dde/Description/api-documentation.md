# 动态 API 文档与 Postman 导出

已发布的业务 API 通过 `/dde/meta` 取得运行路径、参数、请求体、响应、示例和诊断。应用门户的动态 Swagger 页面读取这些数据，供开发者查阅。平台 Java 控制器由 springdoc 生成自己的接口说明。业务 API 的字段格式见[请求返回元数据](api-metadata.md)。

## 当前端点与权限

以下路径相对于后端 API 服务。展示和导出要求登录用户与文档同租户，或者应用允许公开接口文档。原生执行和写入各自检查权限。写接口要求目标应用管理员或开发者身份。[ApiMetaController](../../../locode-platform-core/src/main/java/net/locode/platform/dde/controller/ApiMetaController.java)

| 方法与路径 | 返回或作用 |
| --- | --- |
| `GET /dde/meta/{optApiId}` | 一份正式接口的 `ApiDocView`，包含实际路由、HTTP 方法、参数、正文、响应、桩数据和校验警告。 |
| `GET /dde/meta/applications/{applicationId}/doc` | 应用内的接口目录，后端按模块分组。 |
| `GET /dde/meta/modules/{moduleId}/doc` | 指定模块的接口目录。 |
| `GET /dde/meta/{optApiId}/postman` | 从单个接口生成 Postman Collection v2.1。[导出实现](../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/PostmanCollectionExporter.java) |
| `PUT /dde/meta/{optApiId}` | 保存 `extProps` 和 `fakeData`，更新正式接口和对应草稿、失效缓存，并返回校验警告。[元数据服务](../../../locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/ApiMetaDataServiceImpl.java) |

## 页面怎样显示接口

门户从应用目录取得接口 ID，按 ID 读正式文档。能对应工作区文件时按文件夹组织；对应不到时使用模块名或未分类分组。页面筛除定时、消息和子模块接口，单项失败显示警告，刷新会重新读取正式元数据。[加载与分组](../../../locode-www/apps/applications/src/swagger/application-swagger.ts) · [页面](../../../locode-www/apps/applications/src/swagger/ApplicationSwaggerPage.tsx)

- `G/P/U/D` 分别显示 GET、POST、PUT、DELETE。设有 `routeUrl` 时使用后端返回的完整 `gatewayUrl`；否则显示 `/dde/run/{optApiId}`。应用 ID 按一个路径段编码，保留完整业务路由。[文档组装](../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/ApiDocAssembler.java)
- 页面展示参数位置、约束、请求体和响应。声明示例与运行桩数据分别展示。草稿的调试结果有独立来源。JSON 请求和返回结构见[字段合同](api-metadata.md)。
- 授权工具目录按用户业务权限筛选可发现的 API，访问规则与展示文档各自独立。调用业务 API 时仍由后端检查当前发布状态与业务权限。[工具发现](tool-discovery.md)

## 下载单接口 Postman 集合

在应用的 Swagger 页展开需要联调的正式接口，点击“下载 Postman 集合”。浏览器通过 `GET /dde/meta/{optApiId}/postman` 读取集合，保存为 `api-<接口ID>.postman_collection.json`。在 Postman 中导入文件即可查看请求的方法、路径及已声明的参数。请求路径相对于后台 API 服务，实际调试时再选择目标环境和业务身份。

下载使用当前登录身份。后台按该接口记录确定所属应用和租户，每次下载都检查文档可见权限。权限被撤销时，页面在当前接口内显示失败原因。下载操作只读取正式元数据。门户内直接试调、独立 OpenAPI JSON 和按应用批量导出仍在 [DDE-08](../backlog.md#dde-08--动态文档的试调和导出候选)。
