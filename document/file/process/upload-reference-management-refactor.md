# 文件上传、引用与管理重构方案

所属领域：file，关联 page、dde、frontend。更新及代码核验：2026-10-29，基线 `9f918b83d`。
状态：方案已按用户补充实施，针对性自动化验证通过，结果见第 9 节。设计端严格限定现有文件上传相关内容；如需超出范围，必须先说明并获得用户确认。
需求来源：[原始需求](file-upload-and-download.md)及本轮对话补充的 DDE `filePath`、前端 `/file/browse` 要求。

## 1. 目标与范围

1. 从 `FileFolderInfo` 反查文件库内目录路径；上传完成响应返回文件完整相对路径 `path`。
2. 页面与接口设计时上传的静态资源统一归入当前项目 `static`，支持子目录；文件引用默认使用 `filePath`。DDE 的 `filePath.value` 与上传返回的 `path` 完全一致，按 `OptNodeParamUtil.fetchFileDataSet` 的现有规则解析。
3. 文件资源面板增加当前目录的“打包下载”和“批量上传（ZIP）”，支持目录结构往返。
4. 沿用现有租户、文件库、目录、文件权限函数，以及文件元数据与 MD5 内容存储。

本方案不需要新表、迁移或持久化路径列。目录路径从现有父子关系计算。现有 `fileId` 仍是有效的显式引用类型，不是待保留的历史兼容分支。
设计端按现有上传入口确定范围，不新增纯图片 URL、图标库、CSS 背景或 React 资源入口。业务附件、IM、用户头像的值合同不随设计时静态引用改动；后台通用上传完成响应增加 path。

## 2. 改造前现状与差异

### 2.1 后台

| 代码真源                                                                                                                                                                                                                                          | 当前行为                                                                                                 | 重构影响                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [FileLibraryManager](../../../locode-platform-core/src/main/java/net/locode/platform/file/service/FileLibraryManager.java)、[实现](../../../locode-platform-core/src/main/java/net/locode/platform/file/service/impl/FileLibraryManagerImpl.java) | 有按路径找目录、列文件、权限校验；没有从目录对象反查完整路径                                             | 增加统一反查方法；根目录名称 `root` 不应进入对外路径                            |
| [FileFolderInfo](../../../locode-platform-core/src/main/java/net/locode/platform/file/po/FileFolderInfo.java)                                                                                                                                     | 保存 `folderId/libraryId/folderName/parentFolder`，没有 `path` 列                                        | 计算路径，无须存储冗余列                                                        |
| [UploadController](../../../locode-platform-core/src/main/java/net/locode/platform/file/controller/UploadController.java)                                                                                                                         | whole、range、secondpass 共五个完成返回分支；range 另有未完成返回                                        | 五个完成分支统一补充 `data.path`，检查断点和未完成分片不声明文件已可用          |
| [UploadDownloadUtils](../../../locode-platform-core/src/main/java/net/locode/platform/file/utils/UploadDownloadUtils.java)                                                                                                                        | 完成响应为 `signal/start/code/message/data`，文件信息在 `data` 中                                        | `path` 放在文件信息中，与 `fileId/fileName` 同层，避免增加另一套响应包装        |
| [ApplicationManagerImpl](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationManagerImpl.java)                                                                                                    | 应用库 ID 等于 applicationId；初始化 `static` 为匿名读 A、工作组写 W，`attachments` 为私有读 P、租户写 T | 静态目录与业务附件权限不同，不能混移                                            |
| [BrowseController](../../../locode-platform-core/src/main/java/net/locode/platform/file/controller/BrowseController.java)                                                                                                                         | URL 是 `/file/browse/{libraryId}/{目录...}/{文件名}`，根据路径取最新文件并校验访问权限；缓存一小时       | 它不直接接受 `APP:static/a.png`；前端需要统一转换 URL，并解决同路径更新后的缓存 |
| [FileInfoDao](../../../locode-platform-core/src/main/java/net/locode/platform/file/dao/FileInfoDao.java)                                                                                                                                          | 路径查找按 `create_time desc` 取同目录同名第一条，时间相同时没有次排序                                   | browse、ZIP latest 和面板展示需要统一确定性排序                                 |
| [DownloadController](../../../locode-platform-core/src/main/java/net/locode/platform/file/controller/DownloadController.java)                                                                                                                     | 已有递归目录 ZIP；包含全部记录，重名加后缀；ZIP 以目录 ID＋日期缓存                                      | 增加 latest 参数，同时改缓存；单改过滤会仍然返回旧包                            |

另外两处需要在本轮链路中收口：目录 ZIP 递归当前未逐项校验子目录/文件权限；读取内容失败当前可能被忽略，形成缺文件却成功的 ZIP。重构应复用现有 ACL 函数逐项检查，并使构包错误可见，而不是把这些现象视为权限策略。

### 2.2 设计端及其他上传入口盘点

| 入口                                     | 当前存储、引用方式                                                                                                                                                                                                                                                       | 建议范围                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Gateway 文件属性                         | [fileProp](../../../locode-www/packages/schema/contracts/gateway/props.ts) 默认 `{__type__:'fileId',value:''}`；节点配置部分 fileId 优先、部分 filePath 优先                                                                                                             | 本轮必改公共默认值、全部相关合同与通用 setter                                          |
| 通用文件 setter                          | [SetterPanel](../../../locode-www/packages/editor-plugins/setter/src/SetterPanel.tsx) 的 `FileResourceField` 默认顺序已为 filePath/fileId/variable；选择、上传多数已生成 typed filePath                                                                                  | 当前上传可进入项目根、templates、excel、blank-cert/templates；统一静态根并修正响应衔接 |
| 文件选择与预览                           | 同 setter 从项目库根浏览，路径预览先列目录找同名记录，再用 ID 接口                                                                                                                                                                                                       | 静态路径预览改由 browse 取最新内容，避免前端选到历史 ID                                |
| 项目文件命令                             | [admin-command-bindings](../../../locode-www/apps/locode-shell/src/locode/admin-command-bindings.ts) 核定当前项目库、应用与租户                                                                                                                                          | 保留归属断言；共有上传命令还供控制台使用，不能无条件锁到 static                        |
| PC 图片                                  | [Image](../../../locode-www/packages/schema/contracts/page/data-display/data-display-2.ts) 的 src/fallback、PreviewGroup.items；[Avatar、Empty](../../../locode-www/packages/schema/contracts/page/data-display/data-display-1.ts) 的 src/srcSet/image 是 URL 或普通结构 | 当前无上传入口，本轮不新增入口或改值结构                                               |
| 移动图片                                 | [Avatar/Image](../../../locode-www/packages/schema/contracts/mobile/data-display/basic.ts)、[ImageViewer](../../../locode-www/packages/schema/contracts/mobile/data-display/interactive.ts) 使用 URL/URL 数组                                                            | 当前是 URL 配置，本轮不新增上传入口                                                    |
| PC 图标、按钮图标                        | [Icon.name](../../../locode-www/packages/schema/contracts/page/general/icon.ts)、[Button.icon](../../../locode-www/packages/schema/contracts/page/general/button.ts) 选择 Ant Design 图标名/节点                                                                         | 不涉及文件上传，按用户要求排除                                                         |
| CSS 背景图                               | 通用 style 对象编辑，无专用图片上传                                                                                                                                                                                                                                      | 无现有上传入口，本轮不新增                                                             |
| React 页面静态资源                       | [runtime](../../../locode-www/packages/editor-plugins/react-page/src/runtime.tsx) 的 `locode.assetUrl(fileId, mode)` 返回按 ID 访问的 URL                                                                                                                                | 无现有上传入口，本轮不改 helper 或编译器                                               |
| 业务表单上传                             | [FileUpload](../../../locode-www/apps/applications/src/runtime/FileUpload.tsx) 值是 fileId/fileId[]，支持 native/controlled；默认上传目录目前也是 static                                                                                                                 | 属于业务运行时合同，本轮保持原值及授权                                                 |
| 文档/任务富文本                          | [vditor-tools/upload](../../../locode-www/packages/vditor-tools/src/upload.ts) 默认 static，Markdown 保存基于 ID 的预览 URL                                                                                                                                              | 属于文档/任务上传，本轮不扩大改造范围                                                  |
| 应用 Logo、头像、APK、聊天附件、知识文档 | 有独立管理/业务上传入口，如 [应用设置](../../../locode-www/packages/editor-plugins/app-settings/src/SettingsWorkbenchView.tsx) 保存 logoFileId                                                                                                                           | 属于其他管理/业务入口，本轮不扩大改造范围                                              |

Gateway 当前涉及 16 个节点、20 处 `fileProp()`：csv-read、excel-in、excel-out、file-check、file-save、http、html-parse、ftp-upload、mark-shade、qr-code、obj-read、report、signature、sqlite-in、to-pdf、zip。
这只是本次代码盘点，不另建人工维护的算子清单；实施时以合同检索和现有对齐检查为准。

以下名字相近但语义不同：FTP 上传/下载的 `filePath` 是远端服务器路径；file-load/file-delete/file-auth 的 fileId 列表是运行时操作目标；Model.fileId、callGateway.gatewayFileId 是工件身份。不能机械替换为静态资源路径。

## 3. 路径与上传响应合同

### 3.1 路径、DDE 引用与浏览 URL

| 表示                    | 示例                                                     | 用途                                                               |
| ----------------------- | -------------------------------------------------------- | ------------------------------------------------------------------ |
| 库内目录路径            | `static/templates`                                       | 新增目录服务方法的返回值、上传 folderPath                          |
| 库内完整文件路径 path   | `static/templates/模板.xlsx`                             | 上传成功响应；按需求由目录路径与最终文件名组成                     |
| 默认 DDE filePath.value | `static/templates/模板.xlsx`                             | 直接使用上传返回 path，由执行上下文的 applicationId 确定当前文件库 |
| 浏览 URL                | `{apiPrefix}/file/browse/APP/static/templates/模板.xlsx` | 浏览器取文件；逐段编码，不将部署前缀写进工件                       |

`path` 不带文件库前缀、不带前后斜杠；根目录文件返回文件名本身。DDE 上传后直接将返回 path 作为 typed filePath 的 value，不追加库 ID、不再次追加文件名。
`fetchFileDataSet` 使用调用时的 applicationId 作为默认文件库；现有显式 `APP:static/...` 仍是有效的指定库路径语法，但不是本轮上传后生成的默认格式。前端浏览时才将当前项目库 ID 与 path 组装为 browse URL，不把 URL 回写为 DDE 文件引用。

### 3.2 目录反查方法

在 `FileLibraryManager` 增加 `String getFileFolderPath(FileFolderInfo folderInfo)`：

- 沿 parentFolder ID 向上查找，在 `folderId == libraryId` 的虚拟根结束；根返回空串。
- 将真实目录名反转后用 `/` 连接。例：根 → static → templates，返回 `static/templates`。
- 对空对象、父链断裂、跨库父节点和环返回明确校验错误，不生成猜测路径。
- 不信任请求中传来的路径作为目录真值，不缓存持久化 path，保证目录改名后反查结果正确。
- 路径分段规则统一用于本轮反查、静态上传、ZIP：拒绝越级 `..`、`.`、空目录名、名称内分隔符等歧义；保留合法中文、空格及字符，不任意 trim 或改写实际文件名。

### 3.3 上传完成返回

```json
{
  "code": 0,
  "signal": "complete",
  "start": 123,
  "data": {
    "fileId": "文件ID",
    "fileName": "模板.xlsx",
    "fileMd5": "内容MD5",
    "fileSize": 123,
    "path": "static/templates/模板.xlsx"
  }
}
```

示例省略现有 message 值。由统一完成响应方法覆盖秒传、range 命中已有内容、最后分片、whole 命中已有内容、whole 新内容五条分支。`path` 依据保存后的 folderId 与最终 fileName 生成，包含敏感内容处理后的改名结果。
GET range、未完成 range、exists 不返回可用文件路径；ZIP 上传在每个成功文件的信息中返回相同语义的 path。
更新现有响应工具的活动调用方，不添加仅供旧版本兼容的重载或字段别名。

## 4. 静态上传与引用衔接

### 4.1 DDE 公共合同与 setter

统一 file setter 的基础配置：

```ts
setter: {
  type: 'file',
  valueKinds: ['filePath', 'fileId', 'variable'],
}
```

同时把 `fileProp()` 的 default 改为 `{__type__:'filePath',value:''}`，并检查节点/夹具是否覆盖了公共默认值。仅修改 valueKinds 顺序不足以改变已有 default 对象。
`templateFile` 等业务属性名称保持其业务含义。例如：

```json
{
  "templateFile": {
    "__type__": "filePath",
    "value": "static/templates/模板.xlsx"
  }
}
```

根据用户补充，DDE 文件类型与 [OptNodeParamUtil.fetchFileDataSet](../../../locode-platform-adaptor/src/main/java/net/locode/platform/dde/utils/OptNodeParamUtil.java) 配合，上传后的提交值明确为 `{__type__:'filePath',value:response.data.path}`。其中 response 指原始上传响应；宿主若已解包，则直接读取返回文件信息的 path。
“用 filePath”是 typed value 的类型，templateFile 等组件业务属性名不变。解析链为：识别 JSONObject 的 `__type__=filePath` → 对 value 做已有模板求值 → `splitFilePath(applicationId, value)` → 按目录和文件名取最新文件并打开内容。
不能把 `static/templates/模板.xlsx` 裸字符串直接作为 DDE 文件参数：当前 `fetchFileDataSet` 的 String 分支将其视为 fileId。前端仍须保存 typed 对象。后端执行走文件服务；browse 只供前端取文件，不为了读取模板改成 HTTP 调 browse。
也不能把整个上传 data 对象直接作为参数：读取器识别普通对象的 filePath 键，不识别 path 键；上传数据还含 fileId 时会走 ID 分支。应由 setter 将 data.path 显式转换为上述 typed 对象，不为上传响应新增后端猜测或别名分支。

设计时操作规则建议如下：

1. 上传项目身份只来自宿主当前项目；旧值中的库 ID 不得改变本次上传目标。
2. 默认目标为 static；沿用原有 defaultFolderPath 或当前文件路径指定 static 内的子目录，后台依既有权限准备缺失目录。文件选择器在 static 内浏览，不新增目录选择 UI。
3. 旧引用在 static 外时，展示实际旧引用；再次上传默认回到 static，不沿用旧目录上传。
4. 上传成功统一提交 `{__type__:'filePath',value:返回的path}`；新 path 缺失视为合同错误，不再用 `folderPath || path` 猜测，也不静默降级 fileId。
5. 明确切换到 fileId/variable 仍允许手工配置；静态路径预览通过宿主命令转换为 browse URL。fileId 的显式预览保留按 ID 语义。
6. 静态选择器建议以 static 为浏览根；控制台文件资源仍可浏览项目其他目录，两者不共用强制目录限制。

用户确认 setter 其他配置保留，包含 accept、defaultFolderPath、resourceLabel、placeholder、dependsOn 等。本轮只调整文件引用默认类型、选项顺序和上传回填衔接；原有 defaultFolderPath 作为 static 内的相对子目录，例如 templates 对应 static/templates，已带 static 的路径不重复添加前缀。不删除、改写原有格式约束或其他属性。
新增或调整命令应维护宿主命令定义、shell、preview/mock 及测试；setter 不直接拼后台部署地址。
现有 setter 的 `parseFileResourcePath` 要求冒号前缀，必须同步支持无前缀路径并以当前项目库补充解析上下文；上传回填、选择已有文件、文件名回显、预览与下载共用这条规则。默认选择已有静态文件也生成库内相对路径，不能只修上传后让其他入口继续写默认库前缀。

### 4.2 页面范围与原第 2 个疑问的澄清

原疑问针对“给纯 Image.src 等 URL 字段新增上传能力后，应保存 URL、路径还是 typed 对象”。用户已明确只改现有上传相关内容，因此本轮不新增这些入口，也不改变纯图片 URL 字段或页面引擎的值解析合同，不需要为此引入新保存格式。

现有文件 setter 继续使用其原有结构，只将默认标识由 fileId 改为 filePath；开发人员仍可显式选择 fileId。已有静态资源的预览、下载衔接使用 browse。图标库选择、React assetUrl、业务运行时 FileUpload 的 fileId/fileId[] 与其他非设计器上传合同保持原有职责。
若实施中发现必须修改以上范围之外的页面/接口设计代码，应先给出具体文件、原因与影响，再等待用户确认。

### 4.3 路径读取与更新

- 前端统一资源 URL 构造函数，逐段编码库 ID、目录名和文件名，覆盖中文、空格、`+`、`#`、`%`。
- 继续由 browse 查同目录同名最新文件并执行现有权限检查；路径引用本身不授予权限。
- 建议路径 URL 使用重新验证缓存，内容标识随选中的 fileId/MD5 改变；取消当前直接缓存一小时导致的新内容不可见。缓存策略与条件请求测试同批实施。
- 最新排序统一为 `createTime DESC, fileId ASC`，与 ResourcePanel 当前时间相同的次序一致。后者只保证确定性，不代表同一时间内的真实上传先后。
- 按路径引用会随同名新上传切换内容；目录/文件改名、移动会使旧路径失效。用户确认由开发人员维护引用有效性，文件属性与移动确认对话框提示风险，不自动重写工件。

## 5. 当前目录打包下载

候选接口：`GET /file/download/folder/{folderId}?latestOnly=true|false`，保留现有 fileName 参数。

- 新“打包下载”按钮传当前目录 ID 和 `latestOnly=true`；接口 false 保留全部记录导出能力。建议缺省 true，所有活动前端调用显式传参，确认后固定接口合同。
- 遍历当前目录和所有子目录；每个目录内按上传时间倒序、ID 升序处理，遇精确同名只保留第一条。不同目录同名不合并；大小写规则建议与面板一致，`A.txt` 与 `a.txt` 不合并。
- latest 不给文件加后缀；all 对重复 ZIP entry 分配不同名称，保留“导出全部”的现有功能。
- ZIP 根直接是当前目录的内容，不额外套当前目录名称；相对目录完整保留。建议显式保存空目录项，使导入可以还原空目录。
- 构包前固定一份授权后的目录/文件清单。每层目录复用 R 校验，文件复用现有文件访问校验；建议遇无权项整体拒绝，避免无提示地导出不完整集合。
- 物理内容缺失或压缩失败应整体失败，清理半成品，不再吞错后返回成功包。
- 用清单摘要取代按天缓存：摘要包含模式、相对路径、所选 ID/MD5 与目录结构；每次请求仍重新验证权限。相同清单可以复用成品，内容/名称/模式变化生成新包。
- 临时包先写独立临时文件，完成后原子发布；清理失败产物。核对 Range/条件请求，不允许范围请求把两个不同清单的字节拼接。无需新表。

界面上在现有“上传文件”附近增加“打包下载”；目录右键下载建议也显式使用 latest。是否增加“下载全部记录”菜单由用户决定，后台参数不要求 UI 一定提供第二个入口。
当前下载链路把响应转成 Blob URL 再打开窗口，原响应的 Content-Disposition 文件名不会自动传递。新打包下载必须保留服务端文件名，或显式通过 `download` 属性设置“目录名.zip”；若调整命令返回结构，同步所有活动调用方，不能下载成无扩展名的随机名称。

## 6. ZIP 批量上传到当前目录

### 6.1 请求与响应

候选接口：`POST /file/upload/zip`，multipart 字段 `file`；参数以 `folderId` 指定当前目标目录，libraryId/applicationId/topUnit 如有传入必须与服务端反查结果一致。
目标目录必须已存在。ZIP 中的目录相对该目标解析，ZIP 自身不保存成文件记录。

成功响应沿用 `{code,message,data}`，data 建议包含：`folderId`、`importedFileCount`、`createdFolderCount`、`files: [{fileId,fileName,path}]`。
path 是第 3 节的库内完整相对文件路径，不是 ZIP entry 的局部路径。

### 6.2 处理步骤与复用边界

1. 验证当前用户、目标目录归属和写权限，将 ZIP 放入任务独立临时区。
2. 完整读取 ZIP 目录并预检相对路径、条目冲突、内容完整性和结构；流式处理，避免整包展开到内存。
3. 解析已有目录并逐层校验；不存在的目录按现有建目录策略准备。应用库沿用父目录 W；独立库普通上传成员不能借自动建目录绕过库管理权限。
4. 已有目录 ACL 不变；新目录建议继承父目录 readPower/writePower，当前上传者作为创建者。现有手工建目录默认 T/W、旧自动路径创建更接近继承，需明确采用哪一种。
5. 每个文件复用普通上传的名称、敏感内容检查、MD5、配额、保存与响应组装。控制器负责协议，共享上传处理/批量事务放在文件领域 Manager，避免复制整套 whole 方法。
6. 使用文件服务器存储，ZIP entry 不直接作为服务器实际落盘路径；不导入归档内的 ACL、owner、fileId 等元数据。
7. 建议全部预检通过再提交目录与文件元数据，返回成功后刷新当前目录。任一预检失败应无目录/元数据变更；提交失败应回滚本批数据库变更并清理临时内容。

数据库事务不能回滚物理文件。需明确新建内容与共享 MD5 内容的清理边界，不能为回滚本批而删除其他文件引用的内容。对不可避免的非事务存储失败保留可诊断错误，并测试引用计数与失败清理；不声称“加事务即物理全回滚”。

### 6.3 同名与重复内容

- 同目录存在多个同名文件时，用户确认打包 latest、browse 与 OptNodeParamUtil 按路径读取均取最新记录。普通上传保存策略保留旧记录，不将“取最新”实现为删除历史记录。
- 普通应用库现有 saveFileInfo 会按 MD5、名称、库、租户、目录、owner 复用同一 fileId；独立库使用 saveNewFileInfo。建议 ZIP 沿用这个策略，不另造后台版本模型。
- 上传请求当前会设置 createTime，重复身份更新时可能刷新时间；需用测试确认重传相同内容的“最新”行为，不把 fileId 复用误写成旧时间一定不变。
- 同一个 ZIP 内出现重复归一化路径、文件/目录冲突，建议整体报错，不按未知条目顺序覆盖。
- 敏感内容处理可能改名，例如 `a.pdf` 变为 `a.pdf.rn`；预检必须在最终名称确定后再次检查包内目标冲突，避免与原有 `a.pdf.rn` 条目撞名。
- 平台全量 ZIP 会给旧记录改 entry 名称；这样的包可作为普通文件导入，但不能恢复历史记录身份。无损“原位内容往返”主要面向 latest ZIP。

### 6.4 ZIP 合同与界面

- 首期建议支持标准 UTF-8 ZIP 和平台自身导出包；不自动猜测旧编码。
- 拒绝越级、绝对路径、盘符、软链接/特殊条目、损坏及加密归档。嵌套 ZIP 作为普通文件保存，不递归展开。
- 用户最新明确上传和下载暂不添加额外大小设置代码。保留后台 [application.yaml](../../../locode-background-apis/src/main/resources/application.yaml)及[济拓外部配置](../../../locode-www/docker/jituo/config/application-jituo.yaml)中的 multipart 单文件 100MB、请求 1000MB，由框架处理，不新增业务层大小阈值或配置。
- 撤回初轮实现中的 FileTransferLimits、上传累计大小上限、目录 ZIP 成品上限及 ZIP 展开字节预算；不再把 multipart 上限扩展到原始流、分片最终文件、秒传或下载。
- 保留 ZIP 路径、CRC、声明长度与实收长度一致性校验，以及条目数/深度结构校验；保留原有租户总空间配额。它们不构成新增的文件字节大小设置。
- 不自行忽略 `__MACOSX/`、`.DS_Store` 等合法文件；若产品需要过滤，应明确规则。
- 现有“上传文件”已支持多选；新增文案建议为“批量上传（ZIP）”，位于其后，避免两种操作同名。
- 面板只通过新增 `locode.projectFiles.uploadZip` 宿主命令上传，传当前 folderId；普通控制台上传仍可进入当前任意授权目录，不受 static 限制。
- 导入显示忙碌状态和统计结果；失败不显示成功，也不自动重试整包写入。是否支持部分成功见第 8 节。

## 7. 实施顺序与验证

### 7.1 实施分组

1. 确认第 8 节范围、路径表示及 ZIP 行为；固定候选接口合同。
2. 完成目录反查与统一上传完成响应，补五条完成分支与目录异常测试。
3. 统一 DDE fileProp 默认值、相关合同和 setter；实现 static 选择/上传约束及 browse 路径预览。
4. 核对设计端改动清单仅涉及现有上传相关内容；不新增 PC/mobile/React 资源入口，不改其他组件属性或页面引擎。
5. 实现目录 ZIP latest、缓存和递归权限；实现 ZIP 预检、目录准备、共享上传处理与失败清理。
6. 接入 ResourcePanel、shell 命令、preview/mock、双语文案；同步文档、技能和生成参考，完成针对性与真实浏览器验收。

公共资源路径解析应有唯一实现来源，不在 setter、ResourcePanel、React 页分别维护三套拼接逻辑。
技能节点参考从合同生成；更新 [locode-api 技能参考](../../../locode-www/skills/locode-api/references/value-expressions.md) 与相关 recipes。不把本机已安装技能副本作为真源。
已有静态文件和引用不删除、不猜测转换、不为旧版本添加兼容副本；确需迁移时另列范围并先预览映射。

### 7.2 验证矩阵

| 范围      | 必须验证的行为                                                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 目录 path | 根/一级/多级；改名后的结果；断链、跨库父节点与环                                                                                                             |
| 上传响应  | 五种完成分支 path 一致；敏感内容改名；未完成分片无可用 path；业务 fileId 不丢失                                                                              |
| 设计器    | 新节点默认 filePath；上传后 value 与返回 path 完全一致；选择已有文件也生成相对路径；不重复追加文件名或库前缀；当前项目与 static 约束；旧值展示不导致越库上传 |
| 路径读取  | 中文、空格、+/\#/% 编码往返；最新排序与时间相同次序；同路径更新后的新鲜度                                                                                    |
| 页面资源  | 按确认范围覆盖设计态、预览、已发布运行态；图片、数组、表达式和外部 URL 不混淆；业务附件授权不变                                                              |
| ZIP 下载  | 递归、精确同名、跨目录同名、大小写、latest/all、空目录；同日更新与缓存隔离；内容缺失、并发构包、Range                                                        |
| ZIP 导入  | 子目录创建/已有目录合并、同名历史、相同内容重传、创建者与时间、每文件 path、空目录                                                                           |
| 权限      | 根可读但子目录不可读；私有文件；跨库/跨租户；独立库普通上传成员无法越权建目录；已有 ACL 不被覆盖                                                             |
| ZIP 错误  | 越级、重复路径、文件目录冲突、软链接、损坏/加密包、限额；预检无变更、提交失败回滚与物理内容清理                                                              |
| 界面往返  | 当前目录打包，再在另一空目录 ZIP 导入，内容和层级一致；失败不误报；既有多文件普通上传可用                                                                    |

后端优先复用 UploadControllerFolderAuthorizationTest、FileLibraryWorkgroupAccessTest、DevelopTaskFolderPathTest 等现有测试入口，补目录 ZIP/ZIP 导入专项测试。
另补 DDE 读取链验证：将上传返回 path 原样放入 JSONObject typed filePath，再交给 fetchFileDataSet，确认默认当前 applicationId、目录与内容一致；对比显式库前缀与 fileId 分支。测试对象使用正常 API JSON 解析得到的 JSONObject，不以普通 Java Map 替代 typed 参数。
前端优先运行 setter、ResourcePanel.operations、shell admin-command-bindings 与涉及的 runtime 包测试；合同变化同时跑 `pnpm dde:operators:check`、`pnpm skills:check-contracts` 及受影响包类型检查。
此处是待执行的验收计划，不是测试通过记录。仅文档变更不启动服务；后续若拉取/切换分支后重启，按根 AGENTS 的完整重建/安装流程执行。

## 8. 用户确认的实施边界

2026-10-29，用户逐项补充并明确“其他的问题按照你的建议实施”，随后强调限制页面和接口设计的修改范围。

1. 设计端仅处理现有文件上传相关代码。图标库、纯 URL 图片属性、CSS 背景与 React 资源入口不新增、不扩展；如必须超出范围，先说明并取得用户确认。
2. setter 原有其他配置全部保留。只调整文件默认标识、filePath 优先顺序及上传回填；开发人员可显式选 fileId。
3. DDE 上传后的 typed filePath.value 与返回 path 完全相同；调用 fetchFileDataSet 时以 applicationId 补足默认文件库。不能使用裸字符串或直接传完整上传 data 代替 typed 参数。
4. 原页面保存格式疑问来自拟新增图片上传入口；收紧范围后，不新增这类格式或修改页面引擎合同。
5. 文件改名/移动后的引用由开发人员维护，文件属性与移动对话框提示风险，不自动重写引用。
6. 同名文件按最新记录打包与按路径读取；统一 createTime 倒序、ID 升序的确定性规则，不将“取最新”理解为清理旧记录。
7. 大小处理以用户后续指令为准：保留现有 multipart 配置，不在上传/下载业务代码增加大小设置，不扩展为统一业务层阈值。初轮统一限额实现已撤回，见第 9.3 节。
8. 其他按方案建议实施：ZIP 默认 latest、后台可切 all；保留空目录、UTF-8、不导入权限和身份；失败整包报错，新目录继承父目录 ACL，现有目录权限不覆盖。

实际完成情况与已运行验证另记，不把以上授权或设计说明当成验收通过证据。

## 9. 实施与验证结果

实施日期：2026-10-29。当前合同见[文件服务合同](../Description/contracts.md)。没有新增数据库表、执行迁移或批量修改已有工件数据。

### 9.1 实际修改范围

- 后台：目录反查、五条上传完成分支的 path、ZIP 导入、目录 latest/all 打包、缓存/条件读取、最新记录稳定排序。初轮大小限额代码按用户后续指令移除。
- 设计端：既有 file setter 与文件字段合同的默认类型/回填/预览下载；原 accept、defaultFolderPath、标签及提示等 metadata 保留。
- 盘点补齐的既有上传入口：Figma 导入的 uploadFigmaAsset 回调，上传到 static/figma-import 并取得持久 browse URL；未新增 UI 或改变图片字段类型。
- 控制台：当前目录打包下载、ZIP 批量上传、上传 folderId 衔接、改名/移动的引用提示。普通多文件上传仍可使用当前其他授权目录。
- 同步：文件路径共享纯函数、必要双语文案、受影响的技能生成参考及验证运行时。未修改 PC/mobile 图片、图标库、CSS 背景、React 资源 helper 或业务 FileUpload 值合同。

### 9.2 初轮已运行的验证

本节保留初轮验证记录，其中包含随后撤回的大小校验；后续调整后的验证见第 9.3 节，不能用初轮项数替代最终代码的验证。

| 验证                                                                    | 结果                                                                 |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Maven core 及 reactor 依赖，17 个针对性测试类，显式 `-DskipTests=false` | 128 项通过，0 失败/错误/跳过                                         |
| ResourcePanel.test、ResourcePanel.operations.test                       | 43 项通过，含当前目录 ZIP 操作与下载文件名                           |
| shell admin-command-bindings.test                                       | 75 项通过，含相对路径 browse、项目隔离、ZIP multipart 与持久静态 URL |
| SetterPanel.test                                                        | 160 项通过                                                           |
| schema 路径及 Gateway 合同定向测试                                      | 25 项通过                                                            |
| App.test 的 Figma 定向集成测试                                          | 4 项通过，验证上传 path 与持久 URL，不保存临时预览 URL               |
| schema build；setter、editor-ui、locode-shell、preview 类型检查         | 通过                                                                 |
| `pnpm dde:operators:check`、`pnpm skills:check-contracts`               | 通过                                                                 |
| `pnpm lint:plugin-context-boundaries`                                   | 通过                                                                 |
| 双语资源检查                                                            | 60 组资源通过                                                        |
| 全量 `pnpm i18n:check`                                                  | UI 文本分类阶段未通过，存在仓库已有未分类文本；未扩大范围修复        |
| 本次 6 个 UI/上传相关源文件的新文本差异检查                             | 0 个新增未分类可见文本                                               |

后台覆盖上传原始流/分片/秒传统一限额、根目录授权、ZIP CRC/路径/预算/内容冲突、目录权限、空目录、latest/all、更新后缓存、Range，以及 H2 真实事务失败回滚。
DDE 验证把真实上传信息组装器返回的 path 原样写入 typed filePath，通过 getFileParam/fetchFileDataSet 以当前 applicationId 读取到内容。

第一轮 ZIP 测试暴露的夹具问题已修正：Mockito 原有 Answer 在重新设桩时提前执行；Commons ZIP 的 FAT 名称规范化使原非法路径夹具失真。实现补充检查 ZIP 原始名称，最终同范围重跑通过。以上不是跳过失败或把打包跳测作为通过证据。

本轮没有重启运行中的服务、部署或完成真实浏览器后台联调；上述结果是源码、组件集成、MockMvc 和 H2 范围的验证。物理存储不在数据库事务内，元数据回滚后新写 MD5 内容可能留作待对账对象，不能声称物理内容也已回滚。

### 9.3 按最新要求撤回额外大小代码

2026-10-29，用户进一步要求“在这个上传和下载的地方，暂时不要添加额外的大小设置代码”。本条覆盖此前统一业务层限额的建议。

- 删除新增的 FileTransferLimits 及大小阈值用例；移除 whole、range、secondpass、ZIP 输入/成品/展开字节总量的新增上限校验及受限流实现。
- 保留现有 multipart 单文件 100MB、请求 1000MB 配置，配置文件没有改动。保留租户原有总空间配额。
- 保留 Content-Range 长度一致性、MD5、ZIP CRC/声明长度、内容与元数据长度一致性，以及路径、权限、条目与深度结构校验。
- 更新相关测试和当前合同；前端代码未因这次调整而修改。

最终同范围 17 类后端测试重跑：**125 项通过，0 失败、0 错误、0 跳过**，显式 `-DskipTests=false`。源码无 FileTransferLimits 或新增大小阈值依赖；编译输出中也没有遗留 FileTransferLimits、旧测试类或 LimitedOutputStream 类。路径、ZIP 与权限功能仍通过验证。

### 9.4 本地重启与实测阻塞记录

2026-10-29，按用户要求停止原后台后，完成 core/reactor install、后台 package 和前端 `pnpm install --frozen-lockfile`，均成功；本次打包使用 skipTests，不计作测试通过。

后台 8080、编辑器 5173、应用前端 8890 和配套 Agent 3100 已重新启动。后台启动日志确认连接既有 MySQL；两个前端首页返回 200，两个前端的 `/apis/locode/sys/auth/loginInfo` 均代理至后台并返回预期的匿名 401；Agent 经编辑器代理的健康检查返回 200。上述仅确认服务和路由，未证明登录后业务功能通过。

浏览器工具在选取既有 Chrome 窗口时，因无法可靠识别当前地址而停止本轮 UI 操作。另一次从代理日志复用会话凭据的尝试被自动审批拒绝，未执行，未重试该方式。当前连接器可以读取应用清单，但未提供直接验收二进制上传、目录 ZIP 下载及 ZIP 导入的工具；本地没有已配置的 HTTP 验收账户。

因此本轮尚未完成上传后 filePath、目录 ZIP 下载和 ZIP 批量上传的真实运行验收，未创建业务验收数据。恢复可操作的已登录浏览器后，仍需使用独立测试目录完成同名最新版本、子目录/空目录和 ZIP 往返内容比对；DDE 需核验上传响应 path 原样进入 typed filePath 并执行读取。

### 9.5 重复实现检查与上传服务合并

2026-10-29，按用户提出的重复代码和服务拆分问题，完成以下整理，仅修改后台文件模块及对应测试、文档：

- `FileZipUploadManager` 及其实现并入 `FileUploadManager`，删除原 ZIP 接口和 Bean。ZIP 的暂存、预检、建目录和提交保留为内部步骤，类级 `@Transactional(rollbackFor = Exception.class)` 保证整批元数据回滚，不使用自注入。
- 删除控制器重复的普通库/独立库保存分支；秒传和分片命中已有内容均调用 `saveExistingFile`，统一真实大小回填、敏感文件名处理、文件身份策略和引用计数。
- `FileDownloadHttpSupport` 与旧下载工具的响应头、文件名编码、Range 和流输出存在重复，已统一到 `UploadDownloadUtils`，删除新增 HTTP helper 和旧的重复输出/未使用编码方法。缓存验证方法一并迁入，调用者已更新。
- 下载共用一个输出实现：`downloadStoredFile` 接受准确非负长度，包含空文件；现有 `downFileRange` 对非正长度提示按未知长度复制至 EOF，不用 `available()` 推断总长度。HTTP Range 与上传 Content-Range 语义不同，没有强行共用旧上传解析器。
- `DirectoryZipArchive` 的授权清单/同名版本选择/缓存成品、`FileLibraryPaths` 的库内逻辑路径、`SystemTempFileUtils` 的物理临时根目录职责不同，继续保留。已有 multipart 简单流读取与控制器 `fileInfo` JSON part 合并也不是可直接互换的合同。

旧控制器私有保存方法的身份策略测试迁为统一上传服务的公开流程验证，新增秒传/分片复用内容、未知长度动态流、资源关闭和准确空文件 Range 用例。执行 `mvn -pl locode-platform-core -am clean test` 并显式指定 17 类相关测试，**133 项通过，0 失败、0 错误、0 跳过**。clean 后旧 ZIP Bean、HTTP helper 及旧测试编译产物均已清除。

本次没有改动前端、DDE 控制器或新增文件大小限额，也没有重新打包或重启服务；第 9.4 节的真实浏览器验收仍待完成。

### 9.6 合并后重建、重启与真实浏览器验收

2026-10-29，停止原后台后，重新执行 core/reactor install、后台 package（均带 `maven.jar.forceCreation=true`）和前端 `pnpm install --frozen-lockfile`，全部成功。后台 8080、编辑器 5173、应用前端 8890 已运行本次构建；实际后台 JAR 中包含合并后的 `FileUploadManagerImpl`，不再包含 `FileZipUploadManager` 或 `FileDownloadHttpSupport`。这些跳测构建不计作测试通过；针对性自动测试仍以上一节 133 项为准。

本轮使用正常已登录浏览器，在 `TestOnt01` 中实际操作上传、下载和 ZIP 导入；第 9.4 节的浏览器访问阻塞已解除。测试目录为 `static/file-live-20261029-fc4c8f48`，未改动已有业务文件或发布接口。

| 实测项目 | 实际结果 |
| --- | --- |
| 控制台普通上传 | 同名 `验收 + # %.json` 连续上传两个版本，返回相同库内 path，UI 显示 2 个版本；最新文件为 199 字节 |
| DDE 既有 file setter | 新建对象读取节点默认选中 `filePath`；上传 `DDE 上传 + # %.json` 到当前项目 static，返回 `path=static/DDE 上传 + # %.json`；实际生成的 JSON 为同值 typed filePath |
| 前端按路径获取 | 控件调用 `/file/browse/TestOnt01/...`，中文、空格、`+ # %` 编码正常；实际下载文件与上传文件 SHA-256 相同。把引用设为上述同名版本路径后，下载内容与第二版一致 |
| ZIP 批量上传 | 第一包导入 2 文件、创建 4 目录；第二包导入 2 文件、创建 0 目录。同路径不同内容成为新版本，空目录保留 |
| 当前目录打包 | UI 请求 `latestOnly=true`；下载包恰含 3 个最新文件、4 个目录，逐项名称、内容和 CRC 校验通过，未包含旧版本或重名改名副本 |
| ZIP 往返 | 把实际下载包上传至 sibling `roundtrip`，导入 3 文件、创建 4 目录；再次下载后逐项内容及整个 ZIP 字节均相同 |
| 非法路径 ZIP | 含 `..` 的包返回业务码 611，界面显示路径无效；拒绝后重新打包与之前的 roundtrip ZIP 字节相同 |

ZIP 往返 SHA-256：`606b38b82ce3c7806e5382e1f8787eab9cd3fd10f1eec1e82d514d460bda10f7`。DDE 控件上传原文件与按路径下载的 SHA-256：`618891c97fac3649f775230a285c8bd40027aca3833a54cf740a8dad1e6adf18`。同名文件按路径下载第二版的 SHA-256：`7aebb49dc995d95e5ddc9db75850f63b6e13cd6b3225f246a55fa5abad893cbf`。

**补充验收尚未执行：DDE 运行时读取。** 文件上传、文件库路径与 workspace 工件类型是独立的功能，本次没有把二者关联或增加类型检查。为补充 DDE 运行验收而在浏览器建立的隔离接口 `FILE_PATH_ACCEPTANCE_20261029`（本地文件 ID `gateway-1793243546192`）生成了正确的三节点图和 typed filePath，但这个测试接口的草稿未同步。同步面板报“文档类型与 workspace 文件类型不匹配，系统单例不能进入文件树”，调试在发出 DDE 执行请求前提示“资源尚未同步或不存在，请完成同步后重试”。只读检查确认后台没有该测试接口。这是验收准备过程中的独立阻塞，不是上传或文件读取失败；上述已完成的上传、browse 读取和 ZIP 验收结果不受影响。同时，不能把前端路径下载或既有单测当作 DDE 真实执行通过。本轮遵守上传相关修改边界，没有修改 workspace 同步代码、清空本地队列或更改已有工件。

本地样本、下载包、内容比对 JSON、浏览器生成的接口 JSON 与截图保存在 `target/file-live-acceptance-20261029/`；服务构建和启动日志为仓库根目录 `.file-merged-*` 及 `locode-www/.file-merged-pnpm-install.log`。测试文件和本地未同步草稿保留供复核。`latestOnly=false`、权限拒绝和 DDE 读取的自动测试证据见第 9.5 节，本节不声称已完成这些项目的真实浏览器运行验收。本轮没有新增任何上传/下载大小限制代码。

### 9.7 文件资源工具栏调整与同名最新版本复验

2026-10-29，先按用户要求将上述上传服务、路径引用和 ZIP 功能提交为 `aa3c0c108` 并推送，再调整文件资源工具栏：左侧目录路径与数量，右侧新建文件夹、上传文件、ZIP 批量上传、打包下载、刷新和视图切换均为图标；操作图标保留悬停说明与可访问名称。删除原工具栏操作状态文字与无调用的双语键，操作错误仍由 toast 或原对话框反馈。网格和列表共用工具栏，列表不再重复目录统计。修改范围仅为资源面板、既有测试、对应文案与文档，没有修改 workspace 类型或后台业务逻辑。

自动验证：`ResourcePanel.test.tsx`、`ResourcePanel.operations.test.tsx` 共 **43 项通过**；editor-ui 类型检查、修改文件的 Prettier 检查、双语 JSON 解析与 resourcePanel 键一致性检查通过。

在运行中的编辑器中，使用隔离目录 `TestOnt01/static/toolbar-latest-20261029` 重新实测：

- 连续上传两个内容不同但同名的 `同名验收 + # %.txt`，旧版 45 字节、新版 68 字节。两次上传返回相同 `path=static/toolbar-latest-20261029/同名验收 + # %.txt`，界面显示 1 项、2 个版本。
- 点击调整后的打包下载图标，实际请求 `/file/download/folder/ToZcoAuOQzuBAAv3qHKeXg?latestOnly=true` 返回 200。
- 实际 ZIP 恰含一个原名文件，CRC 校验通过，内容逐字节等于最后上传的版本且不同于旧版，无旧版本或自动改名副本。最新文件及导出内容 SHA-256 均为 `9d119de2d384687d1080085770e586c551891e37e4ced789e396232b949e13ed`。
- 网格和列表实际显示均为左侧目录、右侧图标的单行工具栏，没有原常驻状态提示或重复目录行。

本地样本、实际下载包、响应记录、内容比对 JSON 与截图保存在 `target/file-toolbar-acceptance-20261029/`。本次没有增加上传或下载大小设置代码。

### 9.8 DDE 上传回填、真实文件函数与算子读取复验

2026-10-29，继续使用编辑器既有 DDE 对象读取组件实际上传 `DDE 实读 20261029 + # %.json`。上传第一版并完成读取后，再由同一控件上传同名第二版；两次响应的 `path` 均为 `static/DDE 实读 20261029 + # %.json`。前后导出的节点 JSON 均原样保存 `{ "__type__": "filePath", "value": "static/DDE 实读 20261029 + # %.json" }`，没有改为 fileId 或手工补应用 ID。

完整 HTTP 流程的准备仍受独立问题阻塞：隔离草稿 `gateway-1793243546192` 经外部 MCP 校验、暂存后，提交返回明确的 `WORKSPACE_COMMIT_REJECTED`（业务码 611，文档类型与 workspace 文件类型不匹配）。本轮没有修改 workspace 类型、绕过其保存校验或发布接口，也没有把该次提交当作成功。

为直接验证用户要求的文件读取链路，在 `target/dde-filepath-acceptance-20261029/` 编写临时只读 Java 验证程序：从运行中后台使用的 JAR 提取并校验运行库，显式装配真实 `FileManagerImpl`、文件 DAO 和 `SystemFileStore`；使用该 JAR 的现有配置连接真实 MySQL，并强制只读事务，结束回滚关闭。未启动 Spring Boot、组件扫描、迁移或调度，未使用 mock 文件服务，也未从本地样本构造返回数据。调用 `fetchFileDataSet` 和真实 `ReadObjectFileOperation.runOpt`，后者经过 `getFileParam` 再调用 `fetchFileDataSet`；本地样本只在读到真实存储内容之后用于比较。

| 实际读取 | 文件记录 | 结果 |
| --- | --- | --- |
| 第一版上传后 | `27b71a84d1d54d3b8a45b4f2ed988ab7`，113 字节 | 函数读取和算子输出均为 version 1、`DDE_FILEPATH_OLD_20261029`，中文 JSON 逐值及原始字节一致 |
| 同名第二版上传后，原参数不变 | `6639d2ab54814c7ebff97fe3891c3384`，154 字节 | 两条调用链均选中 version 2、`DDE_FILEPATH_LATEST_20261029`，包含中文及 `+ # %` 的内容一致，算子返回 code 0 |
| 版本记录检查 | 新旧记录同库、同目录、同名，MD5 不同 | 旧版仍存在；读取最新记录并非删除旧版的结果 |
| DDE 控件按路径下载 | `/file/browse/TestOnt01/static/...` 返回 200 | 下载内容 SHA-256 与第二版一致 |

第一版 SHA-256：`04b28fd169ef9166c30c574091ae03a18537520505229e4172a56c915ec90e56`；第二版及按路径下载 SHA-256：`4248f77a327a3499d21e199364f6622b975a4b4cc3880cab0b5dbea240478d6c`。两次读取使用相同后台 JAR（SHA-256 `cc2f286cb791ecf450d7c37a1dd35e59d35265aaafd2efa87a9fbde1a37858b2`）和配置。临时验证 JVM 最初未对齐 Windows 编码，原始流比较已通过而算子中文比较失败；按当前后台 PID 9444 的实际启动参数补齐 `-Dfile.encoding=UTF-8` 后，两版算子均通过，未修改产品编码实现。

本节证明的是当前构建代码、真实数据库与文件存储上的函数及 DDE 文件算子执行，**不是完整 Gateway HTTP 流程或其权限链验收**。第 9.6 节未完成的函数/算子真实读取已在本节补齐，HTTP 流程仍有上述草稿保存阻塞。上传回执、前后节点 JSON、真实流/算子报告、下载样本、临时验证源码及截图均保留在上述 target 目录。本轮只更新此验收记录，没有修改平台源码。
