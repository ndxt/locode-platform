# 文件上传、静态引用与 ZIP 管理合同

所属领域：file。范围：文件服务、现有设计器上传入口与控制台文件资源。更新：2026-10-29。
实现与验证过程见[重构方案](../process/upload-reference-management-refactor.md)。此合同不扩展纯图片 URL、图标库、CSS 或 React 资源入口。

## 上传路径与引用

- `FileLibraryManager.getFileFolderPath(FileFolderInfo)` 从父目录关系反查库内路径，虚拟根返回空串，不将 `root` 加入路径。
- `/file/upload/whole`、完成的 `/range`、`/secondpass` 在返回的文件信息 `data` 中增加 `path`，例如 `static/templates/模板.xlsx`。路径来自最终目录 ID 和最终文件名，包括服务端处理后的改名。
- 未完成分片、断点检查不声明文件路径已可用；fileId 等现有文件信息继续返回。
- 现有设计器 file setter 默认保存 `{__type__:'filePath',value:上传返回path}`。选择已有文件也默认使用库内相对路径，开发人员可显式选择 fileId 或 variable。
- `OptNodeParamUtil.fetchFileDataSet` 以当前 applicationId 作为默认库解析 typed filePath；显式 `库ID:路径` 是现有指定库语法。裸字符串在该函数中仍按 fileId 处理。
- 设计器上传以当前项目 static 为根，保留原有 accept、defaultFolderPath、标签、提示及其他配置。defaultFolderPath 是 static 内的相对子目录，例如 templates 对应 static/templates。
- 前端文件路径预览/下载通过 `/file/browse/{libraryId}/{path}` 获取最新内容，逐段编码并重新验证缓存。Figma 现有上传回调保存持久 browse URL，不能把临时 Blob URL 写进页面正文。
- 同目录同名的“最新”按 createTime 倒序、fileId 升序确定；按路径读取和 ZIP latest 使用同一规则。同时间的 ID 次序用于确定性，不推断真实先后。

改名、移动后的引用由开发人员维护。文件属性和移动确认对话框提示路径变化风险，不自动改写草稿、已发布工件或源码。

## 实现职责

- `FileUploadManager` 统一普通上传、秒传和 ZIP 批量上传的内容处理与持久化；ZIP 暂存、预检、建目录及整批写入作为同一实现的内部步骤，不单设 ZIP 上传服务。普通库去重、独立库新身份及存储引用计数集中在此服务。
- `UploadDownloadUtils` 负责 HTTP 上传/下载协议、响应包装、缓存验证和共用的下载输出。已存储文件使用准确长度（允许空文件），DDE 等动态流继续支持未知长度读取至结束；二者共用输出实现。
- `FileLibraryPaths` 校验文件库内的逻辑名称和路径；`SystemTempFileUtils` 提供统一物理临时根目录，二者不是同一种路径。
- `DirectoryZipArchive` 负责目录授权清单、同名版本选择、ZIP 层级和缓存成品；不承担上传服务或 HTTP 输出的职责。

## 目录 ZIP 下载

`GET /file/download/folder/{folderId}?latestOnly=true|false`：默认 true，每个目录的精确同名仅导出最新记录；false 导出全部记录并分配不冲突的 entry 名称。

ZIP 根直接包含所选目录的内容，递归保留子目录和空目录，不再额外套一层目录名。不同目录同名互不影响，名称按大小写敏感比较。
每次请求重验目录/文件访问权限；无权或内容缺失时整体失败。按授权清单摘要缓存成品，模式或内容变化生成新包，使用 ETag、重新验证缓存和 Range/If-Range 避免拼接旧内容。

控制台“打包下载”及目录右键下载显式使用 latest，并保留 `.zip` 文件名。

## ZIP 批量上传

`POST /file/upload/zip`：multipart 字段 file，必传 folderId 指定已有目标目录。可选 libraryId/applicationId/topUnit 必须与服务端反查的目录归属一致。

成功响应沿用 code/message/data，data 包含 folderId、importedFileCount、createdFolderCount、files；每个文件含 fileId、fileName、path 等上传信息。

- ZIP 本身不入文件库，各文件保存到目标目录内的相对路径；不存在的子目录自动创建并继承父目录读写权限，创建者为当前用户。
- 原有目录 ACL 保留；目录写权限、独立库建目录的管理权限与普通上传一致。
- 不导入归档内的权限、所有者或文件身份；同名不同内容保留既有文件记录，路径访问取最新。相同内容沿用普通应用库去重策略，独立库保持新身份策略。
- 完整预检路径、重复条目、最终改名冲突、CRC 和条目结构后再提交。非法条目、权限失败或保存失败使本批目录/文件元数据回滚，临时区清理。
- 物理存储不属于数据库事务；共享 MD5 内容不能为回滚而删除。新写内容在元数据回滚后可能留作待对账对象，代码记录明确诊断。
- 仅支持可读取的 UTF-8 ZIP；拒绝越级、绝对路径、加密、软链接与特殊条目。嵌套 ZIP 作为普通文件保存。

## 现有大小配置

按用户最新要求，上传和下载不增加额外文件大小设置或业务层大小阈值代码。保留[后台 application.yaml](../../../locode-background-apis/src/main/resources/application.yaml)和[济拓覆盖配置](../../../locode-www/docker/jituo/config/application-jituo.yaml)中现有的 `spring.servlet.multipart.max-file-size: 100MB` 与 `max-request-size: 1000MB`，交由 Spring multipart 层处理，不修改配置值。

这些配置只约束 multipart 上传，不约束普通下载，也不在业务代码中扩展为分片最终文件、秒传或 ZIP 成品/展开总量的统一上限。
Content-Range 长度一致性、实际文件长度与元数据一致性、ZIP CRC 和结构校验仍保留，它们用于保证内容完整，而非额外文件大小限额。租户原有 fileSpaceLimit 总空间配额不变。
