# 文件上传、引用与管理

所属领域：file。更新及代码核验：2026-10-29。

本领域维护文件库、目录、文件上传与读取、静态资源引用，以及文件资源面板的管理能力。workspace 设计工件的目录和身份仍归 [application](../application/README.md)，页面属性与运行适配关联 [page](../page/README.md)、[frontend](../frontend/README.md)，DDE 文件引用关联 [dde](../dde/README.md)。

- [当前合同](Description/contracts.md)：上传 path、DDE filePath、静态设计资源、目录 ZIP 与现有配置边界。
- [文件上传、引用与管理重构方案](process/upload-reference-management-refactor.md)：改造前现状、已确认边界、实施与验证记录。
- [原始需求](process/file-upload-and-download.md)：用户提供的需求材料，后续补充与解释见方案。

代码入口：[文件服务与控制器](../../locode-platform-core/src/main/java/net/locode/platform/file)、[共享文件适配合同](../../locode-platform-adaptor/src/main/java/net/locode/platform/file)、[通用属性 setter](../../locode-www/packages/editor-plugins/setter/src/SetterPanel.tsx)、[控制台文件资源](../../locode-www/packages/editor-ui/src/ui/ResourcePanel.tsx)、[业务 FileUpload](../../locode-www/apps/applications/src/runtime/FileUpload.tsx)。
