# Locode 移动端壳

手机 App 壳。登录、底部菜单、标题和返回是原生界面；业务页在 WebView 中打开 `apps/applications` 已经画好的 H5 移动页。

这不是 `apps/mobile-agent`。那个应用只负责扫码和 AI 对话。

## Android APK 打包

支持用线上地址和 Android 包名构建独立安装的 release APK，详见 [打包 APK](docs/打包APK.md)。

```powershell
pnpm --filter @shenbi/mobile-shell build:apk:windows -Url https://cloud.centit.com/locode/shenbi -ApplicationId com.centit.locode.shenbi
```

## 启动

在 `locode-www` 目录：

```bash
pnpm --filter @shenbi/mobile-shell start
```

没有保存过服务器时，使用 APK 内嵌的服务器配置并进入登录；没有传入打包配置的开发构建使用以下模拟器默认值：

- API 地址 `http://10.0.2.2:8080/apis`（模拟器虚拟网卡访问本机）
- H5 地址 `http://10.0.2.2:8890/applications`
- 应用 ID `Pntkpkaw`

真机把这两项改成电脑的局域网 IP。Android 允许明文 HTTP，iOS 允许任意 HTTP 加载，这样开发服务器可以直接打开。

## 第一版行为

登录支持「企业登录」与「普通登录」切换：只有 `/sys/user-directory/listCanLogin/LDAP` 返回可用目录时才显示切换栏，并默认选中企业登录，不受上次普通登录选择影响；没有可用目录时隐藏切换栏，仅保留普通登录。目录读取失败时显示错误和重试入口，不当作“未配置”静默处理。普通登录调用 `/sys/auth/login`，企业登录调用 `/sys/ldap/login`（携带 `directoryId` 和 `autoLogin: true`）。验证码开启时用 `/sys/auth/beginSlide`：填写账号和密码后，滑到右端并松手会提交加密时间，把返回的随机串作为 `checkCode` 自动登录。验证或登录失败后滑块复位，保留已填内容。验证码关闭时显示普通登录按钮。会话号存在安全存储里。另存 `userCode` 和 `accessToken`，下次启动先试当前会话，失效后再调 `/sys/auth/autoLogin`，成功后换上新的会话号。退出调用 `/sys/auth/logout` 并清掉这两份存储。

底部导航来自 `/app/runtime/{applicationId}/menus` 的可见一级菜单，「聊天」固定在最左侧、「我的」固定在最右侧，总共最多五项。业务入口超过三个时，展示「聊天」、前两个菜单、「更多」「我的」。菜单自己有页面时直接打开；只是目录时先显示原生子页面列表。一级菜单自己带页面时，它下面的子页面要由 H5 页面自己跳转。没有可见菜单时，底栏从左到右展示「聊天」「首页」「我的」，首页打开默认入口页 `b47297c03c5fccc96f7f39babff17790`。默认进入和底栏返回目标仍为首页（有业务菜单时为第一个业务入口），不随聊天入口移到首位而改变。

WebView 和 IDE 独立预览移动页时打开相同的地址 `{H5地址}/{应用ID}/page/{页面ID}?view=standalone&__locodePreview=draft`。手机壳先把令牌写进页面来源的 `locodeShell` cookie，运行页在业务脚本前把它转入 `locode2_store.accessToken` 并清掉 cookie。H5 轮换令牌或登录失效时通知壳。返回优先走 WebView 历史。

「我的」展示当前用户、认证目录、应用名称、服务器地址和版本。服务器地址可进入配置，退出登录需要确认。壳界面使用蓝银浅色主题，业务内容仍由 H5 页面提供。

退出登录会清掉安全存储中的令牌和用户资料，并清掉 WebView 里的令牌。

WebView 使用持久化资源缓存，Android 采用 `LOAD_DEFAULT`，按服务器的 `Cache-Control` / ETag 复用或校验更新，不使用无痕模式。退出登录清理登录存储、会话存储和引导 cookie，保留静态资源缓存。开发服务器的源码通常要求每次校验，正式环境应使用构建产物，并为带内容哈希的静态资源配置长期缓存，HTML 保持更新校验；不对业务接口强制使用过期缓存。

## 原生聊天

线上出现“连接已断开”时，先按[WebSocket 代理排查说明](docs/websocket-proxy.md)检查实际握手；REST 会话正常不代表实时连接可用。聊天首页右上连接状态可点击重连，握手失败会显示错误与重试入口。

底栏使用 24 pt 比例的线条／实心图标和独立文字标签，底部保留安全区。导航仅订阅未读总数，消息／目录／连接状态的变化不会触发整个 Tab 树重绘。首屏绘制后的空闲阶段预热聊天和我的页面，业务 WebView 仍按需加载；非活动页冻结渲染，WebView 来源对象保持稳定。启动、连接成功和页面聚焦的重叠会话请求合并。

`src/im` 提供消息／联系人、私聊、群聊、资料和群管理页面，复用 `@shenbi/im/api`、`types`、`message-utils` 和 `stomp-client`，不加载网页聊天组件。聊天入口登录后始终显示，不受网页 IM 按钮位置配置影响。

`NativeImProvider` 在 Tab 外维护一次登录的连接和状态。原生 WebSocket 使用 API 地址下的 `/ws/websocket`，握手头携带 `x-auth-token`；Android 使用二进制 STOMP 帧，避免文本帧末尾 NUL 被截断。进入后台断开，回到前台重连、刷新会话及当前聊天，令牌轮换时重建连接。账号退出或服务器配置变化时取消请求并清空消息、草稿、目录和提醒。会话／未读沿用账号范围，通讯录、G/W/U 群目录及上传使用当前应用的 `topUnit`。

历史每页 50 条，与推送、回执按消息 ID／客户端 ID 合并。只有前台可见的会话在历史加载成功后标记已读；其他会话更新角标和可点击提醒。发送等待 8 秒后先查询历史，仍未确认才显示手动重试，不自动补发。阅读旧消息时保留位置并显示新消息入口。消息及草稿仅在当前登录期间保留，不提供跨重启聊天缓存或离线发送。

文字限制为 4,000 个 Unicode 字符，单附件限制 100 MB。相册、文件选择、下载分享依赖 Expo 56 配套的 `expo-image-picker`、`expo-document-picker`、`expo-file-system` 和 `expo-sharing`，添加或升级模块后需要重新生成、构建原生安装包。上传使用原生 `File` multipart；图片沿用 URL，文件沿用 JSON 消息格式，下载链接按当前服务器解析，同源请求附带鉴权。系统选择器返回后等待前台连接恢复再发送。图片可全屏预览，文件下载后进入系统打开／分享界面。

普通群按后台角色显示邀请、名称／公告编辑、移除、退群、解散。工作组和组织群仅显示聊天、成员信息。建群成功而邀请失败时保留群 ID，只重试尚未加入的成员。第一版不含系统推送及音视频通话。

本轮 Android 模拟器使用隔离的内存服务及受控用户验证了双向私聊／群聊、历史分页、旧消息位置、提醒跳转、图片预览、文件上传下载分享、建群／修改／邀请／移除／退群／解散及断线重连。未向真实联系人发送测试消息。iOS 保持跨平台代码，尚未实机验证。

## 检查

导航依赖固定为配套版本：`@react-navigation/native` 7.5.1、`bottom-tabs` 7.21.0、`native-stack` 7.18.8。升级时同步核对 peerDependencies 并验证 Tab 切换；旧版底栏使用的对象形式 `navigate(route)` 会触发新版导航内核的弃用警告，不通过屏蔽 LogBox 处理。

应用图标、原生启动页和品牌动画统一使用蓝色 Locode L 标识。图形源文件为 `assets/locode-mark.svg`，应用图标和启动图分别由 `app.json` 中的 icon、adaptiveIcon 和 expo-splash-screen 配置引用。

修改原生图标或启动图后需要重新构建安装。生成 Android 工程时使用与当前 Expo 56 一致的模板，生成目录不纳入版本管理；`scripts/with-android-release.cjs` 会接入可复用的 Gradle 配置：

```bash
pnpm --filter @shenbi/mobile-shell exec expo prebuild --platform android --no-install --template expo-template-bare-minimum@sdk-56
pnpm --filter @shenbi/mobile-shell android
```

```bash
pnpm --filter @shenbi/mobile-shell test
pnpm --filter @shenbi/mobile-shell type-check
```

模拟器或真机上的登录、菜单切换和页内返回需要本地 Expo 确认。
