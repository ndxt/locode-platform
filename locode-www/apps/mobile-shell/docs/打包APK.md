# Android APK 打包

在 `locode-www` 根目录运行下述命令。Windows 必须使用 PowerShell 7（`pwsh`）。入口首次会执行现有 Expo 56 prebuild，之后复用已接入打包配置的 Android 工程，调用 `:app:assembleRelease`；release 包内嵌 Hermes/JS 和静态资源，启动不依赖 Metro。

## 前置环境

本次构建使用 Windows、Node **24.14.0**、pnpm **11.9.0**、Microsoft OpenJDK **17.0.18**。先运行 `pnpm install --frozen-lockfile`。不需要安装全局 Expo CLI。

Android SDK 需要安装以下组件，并配置 `ANDROID_HOME`（建议同时设置同值的 `ANDROID_SDK_ROOT`）：

- Platform Tools（含 `adb`）；Android SDK Platform **36**。
- Build Tools **36.0.0**；NDK **27.1.12297006**；CMake **3.22.1**。
- `JAVA_HOME` 指向 JDK 17。Gradle Wrapper 使用 **9.3.1**，不需要另装 Gradle。

首次构建需要网络下载 Expo 模板、Gradle/Maven 依赖；两参数模式还需要访问目标网站以读取发布配置。复用工程时无需重新下载模板。修改 `app.json` 的原生图标、启动图、权限、插件等之后，先按 README 执行 Expo prebuild，或在本次打包前设置 `$env:MOBILE_SHELL_PREBUILD = '1'` 强制执行非 clean prebuild，结束后移除该变量。Linux/macOS 可使用 Node 入口，需安装同等 Android/JDK 环境；本次实测平台为 Windows。

## 最小用法

神笔线上环境：

```powershell
pnpm --filter @shenbi/mobile-shell build:apk:windows `
  -Url https://cloud.centit.com/locode/shenbi `
  -ApplicationId com.centit.locode.shenbi
```

直接调用 PowerShell 也可以，入口与当前工作目录无关：

```powershell
pwsh -NoProfile -File apps/mobile-shell/scripts/Build-Apk.ps1 `
  -Url https://cloud.centit.com/locode/shenbi `
  -ApplicationId com.centit.locode.shenbi `
  -AppName 'Locode 神笔' -VersionName 0.1.0 -VersionCode 1
```

另一个**假设环境**（网页应发布 `VITE_LOCODE_API_PREFIX`、`VITE_APPLICATIONS_PUBLIC_BASE`）：

```powershell
pnpm --filter @shenbi/mobile-shell build:apk:windows `
  -Url https://tenant.example.com/locode/ide `
  -ApplicationId com.centit.locode.tenant `
  -AppName 'Locode 租户' -VersionName 1.2.0 -VersionCode 12
```

Node 跨平台入口支持相同参数名（区分大小写，单横线或双横线均可）：

```bash
pnpm --filter @shenbi/mobile-shell build:apk --Url https://cloud.centit.com/locode/shenbi --ApplicationId com.centit.locode.shenbi
```

## 地址和包名的含义

`Url` 是线上 Locode 网页入口，**不是 APK 中直接加载的一个 WebView URL**。壳保留原生登录、菜单和聊天，通过独立的 API/H5 地址工作。脚本读取该网页及同源入口 JS 中声明的发布配置，不执行下载的 JS，不按域名硬编码地址。当前神笔线上实际配置为：

| 用途      | 地址                                              |
| --------- | ------------------------------------------------- |
| 网页入口  | `https://cloud.centit.com/locode/shenbi`          |
| API       | `https://cloud.centit.com/locode/v2/api`          |
| H5 运行页 | `https://cloud.centit.com/locode/v2/applications` |

如果目标网页未声明这些配置，脚本明确报错。此时补充 `-ApiUrl https://目标域名/实际/api -H5Url https://目标域名/实际/applications`；两项都指定时无需读取网页，也适用于部署路径不同或页面需要登录的环境。

`ApplicationId` 是 Android 安装包名，控制安装身份和独立数据空间。工程原有约定是 `net.locode.mobileshell`，脚本省略此项时仍沿用它。神笔交付示例采用 `com.centit.locode.shenbi`，可与原有开发包及其他包名并存。保留原有 `namespace` 和 Kotlin 类路径，不通过改写源码切换包名；各库的 Provider authority 由最终 applicationId 合并生成。

**不要与业务应用 ID 混淆**：`ShellSettings.applicationId` 是 Locode 后端应用 ID，默认仍为已有的 `Pntkpkaw`。若目标环境业务应用不同，使用 `-RuntimeApplicationId`，必要时加 `-EntryPageId`。无默认菜单时，`Pntkpkaw` 保留原有默认入口页；其他业务应用不会借用这个页面 ID。

构建默认配置只作用于首次启动或没有保存配置时；现有安全存储里的服务器配置优先。升级同包名 APK 不会强制覆盖用户配置。不同环境推荐不同包名。

## 参数与环境变量

所有参数都可通过对应环境变量设置；显式参数优先。URL 必须是完整 HTTP(S) 地址，不能包含账号密码、查询参数或片段。包名采用至少两段的小写字母、数字、下划线，每段以字母开头，排除 Java 关键字。

| 参数                    | 环境变量                                       | 默认 / 说明                                                                     |
| ----------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- |
| `-Url`                  | `MOBILE_SHELL_URL`                             | 必填；PowerShell 入口必须显式传入                                               |
| `-ApplicationId`        | `MOBILE_SHELL_APPLICATION_ID`                  | `net.locode.mobileshell`                                                        |
| `-AppName`              | `MOBILE_SHELL_APP_NAME`                        | `Locode`，支持中文和空格，最长 80 字符；拒绝 Android XML 资源特殊字符           |
| `-VersionName`          | `MOBILE_SHELL_VERSION_NAME`                    | mobile-shell `package.json` 的版本，当前 `0.1.0`                                |
| `-VersionCode`          | `MOBILE_SHELL_VERSION_CODE`                    | `1`，整数 1～2100000000；同包升级时递增                                         |
| `-OutputDir`            | `MOBILE_SHELL_OUTPUT_DIR`                      | `apps/mobile-shell/output/apk`；相对路径相对 mobile-shell，支持绝对路径         |
| `-Keystore`             | `MOBILE_SHELL_STORE_FILE`                      | 正式签名文件；相对路径相对调用工作目录                                          |
| `-StorePassword`        | `MOBILE_SHELL_STORE_PASSWORD`                  | keystore 密码                                                                   |
| `-KeyAlias`             | `MOBILE_SHELL_KEY_ALIAS`                       | 密钥别名                                                                        |
| `-KeyPassword`          | `MOBILE_SHELL_KEY_PASSWORD`                    | 密钥密码                                                                        |
| `-ApiUrl` / `-H5Url`    | `MOBILE_SHELL_API_URL` / `MOBILE_SHELL_H5_URL` | 覆盖网页探测出的 API / H5 地址                                                  |
| `-RuntimeApplicationId` | `MOBILE_SHELL_RUNTIME_APPLICATION_ID`          | `Pntkpkaw`，Locode 业务应用 ID                                                  |
| `-EntryPageId`          | `MOBILE_SHELL_ENTRY_PAGE_ID`                   | 可选的无菜单默认页面 ID                                                         |
| `-Architectures`        | `MOBILE_SHELL_ARCHITECTURES`                   | 默认沿用工程全部 ABI：`armeabi-v7a,arm64-v8a,x86,x86_64`；仅模拟器可填 `x86_64` |

显示版本同步注入登录页和「我的」，避免自定义版本后界面仍显示固定版本。

## 签名配置

当前仓库没有 release keystore，生成工程仅有模板 debug keystore，原 release 配置也使用 debug 签名。默认保留此配置，可以直接安装，但不适合作为正式商店发布身份。若现有本机 Android 工程已配置 release 签名，未传入覆盖参数时继续使用现有配置；不要执行 `prebuild --clean` 丢弃本机定制。

正式签名必须同时提供四项，缺项会在构建前报错。推荐通过临时进程环境或 CI 密钥库提供密码，避免落入命令历史：

```powershell
$env:MOBILE_SHELL_STORE_FILE = 'D:\secure\locode-release.jks'
$env:MOBILE_SHELL_KEY_ALIAS = 'locode'
# 密码从用户/CI 的安全来源注入以下两项，不写入脚本或仓库：
# MOBILE_SHELL_STORE_PASSWORD、MOBILE_SHELL_KEY_PASSWORD
pnpm --filter @shenbi/mobile-shell build:apk:windows `
  -Url https://cloud.centit.com/locode/shenbi `
  -ApplicationId com.centit.locode.shenbi
```

脚本通过子进程环境传递密码，不放到 Gradle 命令行、构建报告或源码；PowerShell 包装器结束后恢复它改动的环境变量。保存好正式 keystore，后续同包升级须保持签名一致。签名不匹配时不要直接卸载已有应用，先确认数据处理方式或改包名安装。

## 注入机制与产物

- Expo 配置插件 `scripts/with-android-release.cjs` 在生成工程中接入 `scripts/android-release.gradle`。Android 工程仍被忽略，可从干净检出重新生成；脚本不会临时替换源码后还原。
- Android 包名、显示名和版本经 `ORG_GRADLE_PROJECT_mobileShell*` 注入，也可直接使用对应 Gradle `-PmobileShellApplicationId`、`-PmobileShellAppName`、`-PmobileShellVersionName`、`-PmobileShellVersionCode` 属性。
- API、H5、业务应用与版本由 `EXPO_PUBLIC_MOBILE_SHELL_*` 环境变量在 Metro 打包时内嵌，`src/build-config.ts` 读取。Gradle JS bundle task 跟踪这些环境值，换环境会重新打包。发布入口禁用本机 `.env` 自动加载，以本次调用为准。
- 同一工作目录一次只允许一个打包进程，避免共享 Android 输出相互覆盖。

Windows 还由 `react-native.config.js` 自动建立被忽略的 `.native/a`、`.native/s`、`.native/w` 目录链接，缩短三个 React Native 原生依赖的路径；Gradle 将 CMake staging 放在系统临时目录 `lc-<工作区哈希>/<模块哈希>`，并设置对象路径哈希阈值。链接指向现有依赖，不复制或修改依赖源码，升级依赖后自动更新链接；其他平台保留默认 autolinking。本次主机未启用系统长路径，仍可使用已有 CMake/Ninja 完成构建。超深的其他检出路径仍建议缩短，相关背景见 [Expo Windows 长路径说明](https://docs.expo.dev/troubleshooting/windows-long-paths/)。

统一输出：`apps/mobile-shell/output/apk/<applicationId>-<versionName>-<versionCode>-release.apk`。同目录有 `.apk.json` 构建报告，记录目标地址、版本、大小和 SHA256，不包含签名密码。相同包名和版本再次构建会覆盖对应产物，需留档时指定不同输出目录。

APK、output、keystore 和生成 Android 工程都不提交 Git。构建成功后终端输出绝对 APK 路径、字节数和 SHA256。

## 安装、冷启动和检查

在 Windows 中优先使用 Android SDK 自带 `adb`，避免 PATH 中其他模拟器的 adb 抢占设备：

```powershell
$adb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
& $adb devices -l
& $adb -s emulator-5554 install -r apps/mobile-shell/output/apk/com.centit.locode.shenbi-0.1.0-1-release.apk
& $adb -s emulator-5554 shell am force-stop com.centit.locode.shenbi
& $adb -s emulator-5554 shell am start -W -n com.centit.locode.shenbi/net.locode.mobileshell.MainActivity
```

首次启动应显示原生登录页。「服务器地址」中应显示线上 API/H5；有账号时进一步验证登录、业务页和菜单。当前包无需启动开发服务器或设置 `adb reverse`。

```powershell
pnpm --filter @shenbi/mobile-shell type-check
pnpm --filter @shenbi/mobile-shell test
```

## 常见问题

- **找不到 SDK / Java / NDK / CMake**：核对上述版本和 `JAVA_HOME`、`ANDROID_HOME`；先在 Android Studio SDK Manager 安装组件并接受许可。
- **下载模板、Maven 或 Gradle 超时**：检查网络和代理。使用现有缓存重试，不要删除整个 Android SDK 或 Gradle 缓存。
- **Google Maven TLS 握手失败，依赖已经缓存**：可在本次构建前设置 `$env:MOBILE_SHELL_GRADLE_OFFLINE = '1'`，让 Gradle 使用 `--offline`；结束后 `Remove-Item Env:MOBILE_SHELL_GRADLE_OFFLINE`。这仅影响 Gradle 依赖下载，网页配置探测和 Expo 模板仍可能需要网络；未缓存的依赖必须先通过可用网络下载。
- **需要 Google Maven 镜像**：可通过 `MOBILE_SHELL_GOOGLE_MAVEN_URL` 指定受信任的 HTTPS Maven 镜像或 `file:` 本地 Maven 仓库，优先提供 AndroidX、com.android 依赖，保留原有仓库作为回退。例如 `$env:MOBILE_SHELL_GOOGLE_MAVEN_URL = 'https://maven.aliyun.com/repository/google'`，随后运行同一打包命令，结束后移除变量；默认仍使用工程原有仓库。
- **Ninja 报路径超过 260 字符**：先确认使用本仓库的 `react-native.config.js` 和打包插件；`.native` 必须是指向依赖的目录链接，不要在其中存放自有文件。若仓库路径比本次更深，将检出放到较短路径再安装依赖，或按 Expo 官方说明配置支持长路径的工具链。
- **无法探测 API/H5**：确认传入真正的网页入口；检查是否被网关登录或错误页替换。用 `-ApiUrl`、`-H5Url` 明确指定。
- **登录页打开但接口失败**：先访问 `{ApiUrl}/sys/auth/loginConfig`，检查证书、VPN、DNS 和设备网络。URL 对应网页可访问不代表后端 API 可访问。HTTP 环境保留了现有 Android 明文配置。
- **打包后仍连接旧服务器**：同包升级保留已保存服务器配置；到服务器设置中更新，或用新包名安装。源码修改不需要、也不应该由打包脚本回写。
- **`INSTALL_FAILED_UPDATE_INCOMPATIBLE` / 版本降级**：签名不同或 versionCode 过小。用正确签名及递增版本，或换包名共存；卸载会删除本地数据。
- **只有模拟器能安装**：检查是否设置了 `-Architectures x86_64`。面向手机交付使用默认全部 ABI 或至少 `arm64-v8a`。
- **构建锁残留**：确认没有构建进程后，删除 `apps/mobile-shell/.apk-build.lock`；不要并发运行同一个工程的不同环境构建。
- **Expo 提示缺少 expo-system-ui / Gradle 弃用提示**：当前模板的非阻断提示；以任务退出码和 APK 签名/安装结果为准。

## 2026-11-11 实际打包与验证

最终产物为 `output/apk/com.centit.locode.shenbi-0.1.0-1-release.apk`，大小 **78,541,446 字节（74.90 MiB）**。SHA256：

```text
b1d4c74852edaa5b3ecf55b63ccf26f0cc08a690235911efd55103c5a806a96b
```

显示名 `Locode 神笔`，版本 `0.1.0 (1)`，包含 `arm64-v8a`、`armeabi-v7a`、`x86`、`x86_64`。`apksigner verify --verbose` 通过，使用项目 debug 证书的 APK V2 签名；release 没有开启 debuggable。`zipalign -c -P 16 4` 通过。APK 内含 2.29 MB 的 Hermes bundle，并确认内嵌上述线上 API/H5 地址。

本次先实际读取神笔网页发布配置，确认 API/H5 地址及公开登录配置。随后 Windows 主机访问 npm、Google Maven 以及网页出现间歇 TLS/ECONNRESET，最终构建使用已确认的地址覆盖与本机 Gradle 缓存导出的本地 Maven 仓库。构建没有跳过 release lint、签名检查或原生编译。该机器上的复现命令为：

```powershell
$env:MOBILE_SHELL_GRADLE_OFFLINE = '1'
$env:MOBILE_SHELL_GOOGLE_MAVEN_URL = ([uri](Resolve-Path apps/mobile-shell/output/maven-cache).Path).AbsoluteUri
try {
  pwsh -NoProfile -File apps/mobile-shell/scripts/Build-Apk.ps1 `
    -Url https://cloud.centit.com/locode/shenbi `
    -ApplicationId com.centit.locode.shenbi -AppName 'Locode 神笔' `
    -ApiUrl https://cloud.centit.com/locode/v2/api `
    -H5Url https://cloud.centit.com/locode/v2/applications
} finally {
  Remove-Item Env:MOBILE_SHELL_GRADLE_OFFLINE
  Remove-Item Env:MOBILE_SHELL_GOOGLE_MAVEN_URL
}
```

`output/maven-cache` 是该主机已有依赖的临时 Maven 布局缓存，不属于交付源码，也不保证其他机器具备；网络正常时直接使用上面的两参数示例即可。干净机器仍须下载构建依赖。

已安装到 **emulator-5554 / Android 15 / x86_64**，最终 APK 冷启动 `Status: ok`、`LaunchState: COLD`，耗时 **2150 ms**。登录页正常显示，并实际加载线上接口返回的“先腾LDAP”认证目录；服务器设置确认 API/H5 指向上述线上地址，业务应用 ID 保持 `Pntkpkaw`。模拟器同时保留 `net.locode.mobileshell` 和 `com.centit.locode.shenbi`，未清理原开发包数据。最终进程日志中未发现 JS 错误、SSL 握手错误或崩溃。

- [最终 APK 登录页截图](screenshots/shenbi-login.png)
- [线上服务器配置截图](screenshots/shenbi-server-settings.png)

`type-check` 通过；现有 13 个 Vitest 文件的 71 项测试、新增 4 项 Node 打包参数/地址发现测试全部通过。Windows 和 Node 的 pnpm 入口均验证了参数转发及非法 URL 的非零退出。修改文件的格式检查、相关 TS/JS lint 通过。

验证范围止于线上登录页与公开登录配置加载；未提供线上账号，未验证登录后的业务页、聊天和菜单，也未使用正式发布 keystore 验证商店发布。
