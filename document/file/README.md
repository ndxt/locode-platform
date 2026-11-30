# 文件上传、引用与管理

所属领域：file。更新：2026-11-18。

本领域维护文件库、目录、文件上传与读取、静态资源引用，以及文件资源面板的管理能力。workspace 设计工件的目录和身份仍归 [application](../application/README.md)，页面属性与运行适配关联 [page](../page/README.md)、[frontend](../frontend/README.md)，DDE 文件引用关联 [dde](../dde/README.md)。

- [当前合同](Description/contracts.md)：统一 `/file/library` 接口、P/U/I/G固定身份与生命周期、个人/机构首次初始化、`/sys/group`成员维护，以及上传path、DDE filePath、目录ZIP和配置边界。
- [同名文件更新](Description/contracts.md#同名文件更新)说明普通上传和 ZIP 导入怎样复用 `fileId`，以及资源预览和目录打包下载怎样选取最新版本。
- [四类文件库重构及附件归并验证](process/file-library-refactor-20261116.md)：服务拆分、资源面板接口切换、文件服务器页面及公司开发库定向迁移。
- [文件上传、引用与管理重构方案](process/upload-reference-management-refactor.md)：改造前现状、已确认边界、实施与验证记录。
- [原始需求](process/file-upload-and-download.md)：用户提供的需求材料，后续补充与解释见方案。

验证记录按阶段阅读。真实浏览器已核对上传路径、同名最新版本、目录 ZIP 下载和回传；随后在真实数据库与文件存储上验证文件函数及 DDE 算子读取。完整 Gateway HTTP 与鉴权链仍待独立验收。下一步应先准备可保存并可调试的测试接口，再使用上传响应中的路径执行该接口，核对业务身份、内容与权限结果。[上传与 ZIP](process/upload-reference-management-refactor.md#96-合并后重建重启与真实浏览器验收) · [DDE 实读与剩余范围](process/upload-reference-management-refactor.md#98-dde-上传回填真实文件函数与算子读取复验)

代码入口：[文件服务与控制器](../../locode-platform-core/src/main/java/net/locode/platform/file)、[共享文件适配合同](../../locode-platform-adaptor/src/main/java/net/locode/platform/file)、[通用属性 setter](../../locode-www/packages/editor-plugins/setter/src/SetterPanel.tsx)、[控制台文件资源](../../locode-www/packages/editor-ui/src/ui/ResourcePanel.tsx)、[业务 FileUpload](../../locode-www/apps/applications/src/runtime/FileUpload.tsx)。
