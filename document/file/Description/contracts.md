# 文件上传、静态引用与 ZIP 管理合同

所属领域：file。范围：文件服务、现有设计器上传入口与控制台文件资源。更新：2026-11-18。
实现与验证过程见[重构方案](../process/upload-reference-management-refactor.md)。此合同不扩展纯图片 URL、图标库、CSS 或 React 资源入口。
四类文件库拆分、接口切换、文件服务器页面及商务厅附件归并的实测范围见[本轮验证记录](../process/file-library-refactor-20261116.md)。

## 设计时静态资源上传与引用

`/file/upload/whole`、分片完成的 `/file/upload/range`、`/file/upload/secondpass` 返回文件信息 `data.path`，例如 `static/templates/模板.xlsx`。服务端根据最终目录 ID 和保存后的文件名生成库内相对路径，已发生的改名也体现在路径中。`FileFolderManager.getFileFolderPath` 计算相对路径时省略虚拟根名 `root`。未完成分片返回续传信息。

| 入口 | 保存目录与引用 |
| --- | --- |
| DDE 算子带 `file` 属性的设计时上传 | Word、Excel 模板、图片和二维码标志等通过共享 file setter 上传到执行接口所属项目的 `static` 或其子目录。例如 `defaultFolderPath=templates` 对应 `static/templates`。默认把后台 `path` 原样存为 `{__type__:'filePath',value:'static/templates/模板.xlsx'}`，也支持显式选择 `fileId` 或变量。 |
| 页面设计器的 Figma 导入 | 本地资产成功上传到 `static/figma-import` 后，从后台 `path` 生成持久的 `/file/browse/{libraryId}/{path}` 地址，并将地址写入页面属性，例如图片的 `src`。地址中包含来源库 ID。 |
| 普通页面组件属性 | `Image.src`、`Avatar.src` 接收 URL 或表达式，`Icon.name` 选择 Ant Design 图标名称。当前没有覆盖图片、音频、视频、文档和图标的通用组件属性上传入口。可先通过「文件资源」上传到项目 `static`，再将 browse 地址填入支持资源 URL 的属性。 |

DDE 运行时的 `OptNodeParamUtil.fetchFileDataSet` 用当前执行应用作为 `filePath` 的默认库，也支持显式的 `库ID:路径`。裸字符串按 `fileId` 处理。

页面静态资源使用 `/file/browse/{libraryId}/{文件路径}`，项目文件库的 `libraryId = applicationId`。例如应用 `demo` 的 `static/images/logo.png` 使用 `/file/browse/demo/static/images/logo.png`。前端按部署配置拼接 API 前缀，并对库 ID 和路径的各段分别编码。同一路径会重新验证缓存并读取最近上传的同名版本。按 `fileId` 读取则使用对应记录。[同名文件更新](#同名文件更新)

实现见 [DDE 共享 file setter](../../../locode-www/packages/editor-plugins/setter/src/SetterPanel.tsx)、[Figma 上传回调](../../../locode-www/apps/preview/src/App.tsx)、[browse URL 生成](../../../locode-www/apps/locode-shell/src/locode/admin-command-bindings.ts)和 [DDE 运行时文件参数解析](../../../locode-platform-adaptor/src/main/java/net/locode/platform/dde/utils/OptNodeParamUtil.java)。

改名、移动后的引用由开发人员维护。文件属性和移动确认对话框提示路径变化风险，不自动改写草稿、已发布工件或源码。

## 运行时文件保存

PC 和移动业务页面的 `FileUpload` 绑定到带 `name` 的 `Form.Item` 时，上传成功后表单字段取得 `fileId`，多文件模式取得 `fileId[]`。它默认使用所属应用的文件库，未配置 `folderPath` 时上传到 `static`。

DDE 的 `fileSave`（`SaveFileOperation`）在接口运行时保存文件内容。它从执行接口取得实际应用与租户，在该项目文件库中查找 `fileInfo.folderPath`。字段缺失、为空或只含空白时使用 `attachments`。显式目录路径需指向库内已有目录。保存记录写入实际的 `folderId`，节点结果同时提供 `fileId` 和库内 `folderPath`。显式传入 `fileId` 更新时，文件须属于同一应用文件库和租户。[业务表单上传客户端](../../../locode-www/apps/applications/src/runtime/file-upload-api.ts) · [DDE 文件保存算子](../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/SaveFileOperation.java)

## 同名文件更新

个人、机构、项目和工作组文件库中的资源上传共用同一规则，覆盖整体上传、分片上传完成、秒传和 ZIP 导入。在同一租户、文件库和目标目录内，按最终保存的文件名和内容 MD5 查找已有资源。文件名区分大小写，内容和文件名以服务端处理结果为准。有目标目录写权限的上传者可以复用其他上传者已保存的同名同内容资源。

- 同名且 MD5 相同，更新已有文件的最近更新人 `lastUpdator`、最近更新时间 `lastUpdateTime`、大小、状态和本次提交的描述、分类、类型，返回原 `fileId`。所有者、所属机构、下载次数、预览信息和存储引用数沿用原记录。
- 没有匹配记录时，创建文件记录并分配新 `fileId`。相同内容上传到不同目录，或在同一目录使用不同文件名，各有自己的 `fileId`，可以共享底层的 MD5 内容。同名的不同内容各有一条记录，原先已存在的重复记录保留原 ID。
- 文件资源面板预览、按路径读取和默认的目录 ZIP 下载按 `lastUpdateTime` 倒序选择同名文件。缺少更新时间的文件排在有时间的文件之后，排序时间相同则按 `fileId` 升序。ZIP 下载使用 `latestOnly=false` 时包含各版本。

例如，在空目录依次上传 `模板.xlsx` 的 A、B、A、B 四次，A 和 B 的 MD5 不同。两条记录创建后，当前版本随最近一次成功上传切换。

| 上传内容 | 返回的 `fileId` | 同名文件记录数 | 当前版本 |
| --- | --- | --- | --- |
| A | 首次分配 A 的 ID | 1 | A |
| B | 首次分配 B 的 ID | 2 | B |
| A | 复用 A 的 ID | 2 | A |
| B | 复用 B 的 ID | 2 | B |

ZIP 导入对每个文件条目的最终目标目录应用上述规则。重复上传 ZIP，或交替使用普通上传和 ZIP 导入，都可以复用已有的同名同内容记录。

项目 Git 保存、版本发布和内容导出将项目文件库的最新静态文件保存到归档的 `.locode/static/`。模块导入将这些文件合并到目标项目 `static`，并应用同样的文件版本规则。[项目静态文件交换](../../application/Description/workspace-exchange.md#跨应用迁移-static-文件资源)

应用运行时通过 [`uploadLocodeFile`](../../../locode-www/apps/applications/src/runtime/file-upload-api.ts) 上传时，客户端自动携带 `fileCatalog=C`。调用方包括业务页面的 `FileUpload`、应用内问题反馈和业务助手的附件上传。这些 HTTP 请求的新上传各自分配 `fileId`，供调用方保存或传递附件引用。资源上传在资源记录中查找可复用的版本。请求显式指定 `fileId` 时，服务端先检查该记录的更新权限。

文件信息只记录最近更新人和最近更新时间，接口字段为 `lastUpdator` 和 `lastUpdateTime`。更新时间以毫秒时间戳返回，便于区分同一秒内保存的版本。旧库一次性将 `creator` 和 `create_time` 重命名为 `last_updator` 和 `last_update_time`，已有记录以原创建人和创建时间作为初始更新信息。新库直接使用重命名后的列。[MySQL 升级脚本](../../../locode-background-apis/deploy/sql/20261118_file_update_metadata_mysql.sql) · [Vastbase 升级脚本](../../../locode-background-apis/deploy/sql/20261118_file_update_metadata_vastbase.sql)

实现见 [UploadController](../../../locode-platform-core/src/main/java/net/locode/platform/file/controller/UploadController.java)、[FileUploadManagerImpl](../../../locode-platform-core/src/main/java/net/locode/platform/file/service/impl/FileUploadManagerImpl.java) 和 [DirectoryZipArchive](../../../locode-platform-core/src/main/java/net/locode/platform/file/utils/DirectoryZipArchive.java)。

## 实现职责

- `FileLibraryController` 统一文件库的 `/file/library` 查询、详情、首次初始化、G库维护和统计入口；`FileLibraryManagerImpl` 统一库生命周期及访问策略，不再拆分工作组文件库管理服务。
- `FileFolderManagerImpl` 负责目录CRUD、路径解析和目录权限，与库生命周期分离。`FileController` 的 `/file/info` 只维护目录、文件及目录统计，分别委托目录和文件服务。
- `FileUploadManager` 统一普通上传、秒传和 ZIP 批量上传的内容处理、版本匹配和存储引用维护。ZIP 暂存、预检、建目录及整批写入由同一服务负责。
- `UploadDownloadUtils` 负责 HTTP 上传/下载协议、响应包装、缓存验证和共用的下载输出。已存储文件使用准确长度（允许空文件），DDE 等动态流继续支持未知长度读取至结束；二者共用输出实现。
- 项目归档通过 `UploadDownloadUtils.downloadZip` 下载完整 ZIP。控制器提供文件名，工具类负责附件名编码，并通过 `X-Archive-SHA256` 提供整包校验值。
- `FileLibraryPaths` 校验文件库内的逻辑名称和路径；`SystemTempFileUtils` 提供统一物理临时根目录，二者不是同一种路径。
- `DirectoryZipArchive` 负责目录授权清单、同名版本选择、ZIP 层级和缓存成品；不承担上传服务或 HTTP 输出的职责。

## 文件库身份与生命周期

| 类型 | 固定库ID及根目录ID | 成员来源 | 生命周期 |
| --- | --- | --- | --- |
| `P` 个人 | 当前真实用户的 `userCode`，全局唯一 | 当前本人，不建工作组 | 个人主体维护；首次进入可ensure |
| `U` 机构 | 真实机构的 `unitCode` | 同租户有效直接任职，不建工作组 | 机构主体维护；首次进入可ensure |
| `I` 项目 | `applicationId` | 与项目共用 `groupId=applicationId` 的工作组 | 应用创建、修改及删除时维护 |
| `G` 自建工作组 | 服务端生成的 `libraryId` | 独立 `groupId=libraryId` 工作组 | 通过文件库HTTP接口显式创建、改名、删除 |

P/U/I不通过通用HTTP创建、改名或删除；改主体名称及删除主体时由对应生命周期维护文件库。固定ID不设旧库ID兼容或自动重命名；已有错属、重复或非固定ID数据应单独整理，不在读取或ensure时猜选。

| 文件库接口 | 行为 |
| --- | --- |
| `GET /file/library?applicationId=...&libraryType=...` | 按实际调用用户列举可访问的既有库，`libraryType`可省略；返回`FileLibraryInfo[]`，不初始化 |
| `GET /file/library/{libraryId}?applicationId=...` | 返回`libraryInfo/rootFolder/currentRole/canAddMember/canRemoveMember/canDeleteLibrary/members`，按实际库类型核验访问 |
| `POST /file/library?applicationId=...`，`{libraryName}` | 只创建G库，库、同ID根及创建人manager记录同事务提交 |
| `PUT /file/library/{libraryId}?applicationId=...`，`{libraryName}` | 仅本组manager改G库名称，不接收owner、租户或类型变更 |
| `DELETE /file/library/{libraryId}?applicationId=...` | 仅本组manager删除G库及本组成员，不删除其他组或项目 |
| `GET /file/library/{libraryId}/stat?applicationId=...` | 按该库实际访问权限读取文件数量与总大小 |
| `GET /file/library/application/{applicationId}/stat` | 项目文件数量与总大小，响应保留`fileCount/totalSize` |

所有文件库调用使用目标应用ID作为上下文，服务端从应用及实际库记录确定访问范围；调用方不能提交任意租户获得授权。详情、创建和改名的`libraryInfo`与`rootFolder`需分别读取，不能把整个详情对象当作库记录。P库跨应用复用同一用户ID，返回的`libraryInfo.topUnit`保留首次创建时的真实归属，不覆盖为当前应用租户；当前应用及用户资格仍由服务端检查。

## 项目初始化目录

项目创建时以 `applicationId` 初始化项目文件库，库 ID 和虚拟根目录 ID 均等于 `applicationId`。根目录下自动创建三个直属目录。[项目初始化实现](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationManagerImpl.java)

| 目录 | 默认读权限 | 默认写权限 | 用途 |
| --- | --- | --- | --- |
| `static` | `A`，允许匿名读取 | `W`，项目工作组写入 | 页面和 DDE 设计时使用的静态资源 |
| `attachments` | `P`，私有读取 | `T`，租户用户写入 | 业务附件，DDE `fileSave` 的默认目录 |
| `项目文档` | `W`，项目工作组读取 | `W`，项目工作组写入 | 项目文档 |

## 项目业务附件的权限边界

`attachments` 承载应用系统的业务附件。查看权限由应用系统按业务规则管理，需要显式授权。

项目经理（`manager`）与开发成员（`member`）均不能仅凭项目研发角色查看该目录及其附件。能够维护项目、打开库详情或上传附件，不代表获得附件查看权限。在控制台文件资源面板中，未获授权时双击 `attachments` 提示“没有权限”属于预期行为，不应按资源加载故障处理或因此放宽目录权限。

应用系统对特定文件或子目录的显式授权只在其授权范围内生效，例如[Issue反馈目录](../../application/Description/issues.md)的专门授权不扩展为整个 `attachments` 目录可见。

## 个人文件库首次打开

- `POST /file/library/personal/ensure?applicationId={applicationId}` 使用真实登录会话，无人员路径参数或建库请求体；响应为原生包装下的 `{libraryInfo,rootFolder,created}`。有效应用提供调用上下文，不采纳客户端的owner、topUnit或角色。无需租户管理员或机构任职，个人入口仍只展示本人库。
- 列举GET保持只读。首次访问在事务内锁定既有用户行，确认当前数据库用户有效，再按全局 `libraryId=userCode` 与 `libraryType=P/ownUser=userCode` 当前读；跨应用复用同一本人库。非固定ID、重复、仅有已删除库或错属/缺失根目录不猜选、不重置。
- 缺库直接以真实 `user_code` 作为新 `library_id` 及根目录ID，同一事务创建。按当前需求不检查库/目录/应用/租户之间的ID占用；意外主键重复由数据库约束报错并回滚，不覆盖、换ID或捕获成虚假成功。同一用户并发首次访问由用户行锁串行化，后续请求复用已创建库。
- 新根为 `O/O`，使用原生所有者读写语义，不套工作组W或机构D权限，不创建成员或机构关系。已有库及根的手工配置不改；初始化成功不改变通用文件/目录管理接口既有权限，实际操作仍逐次鉴权。
- 固定ID的P库本人跨应用、跨租户复用时，不以首次创建租户的任职关系限制自己的W/T目录；文件读取仍核对文件与实际库的ID、租户一致。此本人规则不授予其他用户、其他库或已删除库权限，也不修改已保存ACL。
- 已有真实H2/DAO、Spring事务代理及控制器会话边界的隔离测试；不将它们当作真实公司库初始化、存储写入或真实MySQL并发验收。

## 机构文件库首次打开

`POST /file/library/organization/{unitCode}/ensure?applicationId={applicationId}` 使用真实登录身份，返回
`{code,message,data:{libraryInfo,rootFolder,created}}`。普通库列举仍为只读，不调用此接口。

- 服务端读取有效应用的所属租户；机构必须在该租户中生效，当前有效用户必须有同租户、同 `unitCode` 的直接任职关系。机构层级、其他租户任职和租户管理员身份均不能替代直接任职。
- 在事务内锁定既有机构行及直接任职关系，按 `libraryId=unitCode`、实际租户、U类型、`ownUnit=unitCode` 对库做当前读。非固定ID、多条有效库、仅有已删除库或缺失/错属根目录均返回冲突，不另建以绕过异常或权限。
- 缺库才以 `unitCode` 为候选库及根目录ID，先检查库、目录、应用和租户ID占用，库与根同事务创建。并发同机构调用收敛到一个库一个根；不建立控制表、不批量添加工作组成员、不将首次访问者设为库的私人所有者。
- 新根使用 `readPower=D/writePower=D`。D是U库的有效直接任职成员权限，查询当前人员/机构状态和真实同租户关系；不含机构层级、管理员、库owner、文件owner或临时下载授权捷径。D文件还必须与目录库及租户精确一致。
- 通过普通建目录接口在D父目录下创建子目录时，对应读/写维度强制继承D，防止请求对象的默认T/W将子目录无意放宽；非D维度保留现有规则。后续显式修改权限仍走原管理权限。
- 既有库、根权限和成员不变。ensure返回既有根不代表目录或文件获得新的R/W/管理权；目录管理仍执行原管理规则，后续原生文件请求继续各自鉴权。

## 工作组文件库及成员

G库使用独立 `groupId=libraryId`，I库直接复用项目组，P/U不创建组。有效租户成员可通过 `POST /file/library` 创建G库；新根W/W，不设置私人ownUser。G库创建前检查库、根、应用、租户和已有组ID占用，不新增控制表或DDL。

成员维护仅使用 `/sys/group`，由`WorkGroupManager`统一执行。`GET /sys/group/{groupId}`查看，`POST /sys/group`邀请固定member；`PUT /sys/group`调整已有角色，`DELETE /sys/group/{groupId}/{userCode}`移除，`POST /sys/group/handover`移交。查看和邀请要求本组manager/member，其余要求本组manager；最后manager不可移除或降级。重复邀请复用原记录，不将manager降级。请求使用真实组ID及该组实际租户，完整字段见[身份合同](../../system/Description/contracts.md#工作组成员维护)。

owner、项目组角色或租户管理员身份均不能替代独立G库的本组角色；项目组和G库按各自groupId独立授权。成员变更及删库在既有资源行锁内执行，授权缓存在提交后失效。文件和目录读写继续按原生权限逐次鉴权，库详情或成员关系本身不扩大文件读写范围。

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
- ZIP 条目提供路径和文件内容。文件身份由目标目录和[同名文件更新规则](#同名文件更新)确定。新增文件的所有者是当前用户，复用已有文件时保留原所有者。
- 完整预检路径、重复条目、最终改名冲突、CRC 和条目结构后再提交。非法条目、权限失败或保存失败使本批目录/文件元数据回滚，临时区清理。
- 物理存储不属于数据库事务；共享 MD5 内容不能为回滚而删除。新写内容在元数据回滚后可能留作待对账对象，代码记录明确诊断。
- 仅支持可读取的 UTF-8 ZIP；拒绝越级、绝对路径、加密、软链接与特殊条目。嵌套 ZIP 作为普通文件保存。

## 现有大小配置

按用户最新要求，上传和下载不增加额外文件大小设置或业务层大小阈值代码。保留[后台 application.yaml](../../../locode-background-apis/src/main/resources/application.yaml)和[济拓覆盖配置](../../../locode-www/docker/jituo/config/application-jituo.yaml)中现有的 `spring.servlet.multipart.max-file-size: 100MB` 与 `max-request-size: 1000MB`，交由 Spring multipart 层处理，不修改配置值。

这些配置只约束 multipart 上传，不约束普通下载，也不在业务代码中扩展为分片最终文件、秒传或 ZIP 成品/展开总量的统一上限。
Content-Range 长度一致性、实际文件长度与元数据一致性、ZIP CRC 和结构校验仍保留，它们用于保证内容完整，而非额外文件大小限额。租户原有 fileSpaceLimit 总空间配额不变。
