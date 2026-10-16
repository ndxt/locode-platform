# Locode 移动端壳

手机 App 壳。登录、底部菜单、标题和返回是原生界面；业务页在 WebView 中打开 `apps/applications` 已经画好的 H5 移动页。

这不是 `apps/mobile-agent`。那个应用只负责扫码和 AI 对话。

## 启动

在 `locode-www` 目录：

```bash
pnpm --filter @shenbi/mobile-shell start
```

没有保存过服务器时，直接使用本机模拟器的默认值并进入登录：

- API 地址 `http://10.0.2.2:8080/apis`（模拟器虚拟网卡访问本机）
- H5 地址 `http://10.0.2.2:8890/applications`
- 应用 ID `TestOnt02`

真机把这两项改成电脑的局域网 IP。Android 允许明文 HTTP，iOS 允许任意 HTTP 加载，这样开发服务器可以直接打开。

## 第一版行为

登录调用 `/sys/auth/login`，并带 `autoLogin: true`。验证码开启时用 `/sys/auth/beginSlide`：滑到右端后提交加密时间，把返回的随机串当作 `checkCode`。会话号存在安全存储里。另存 `userCode` 和 `accessToken`，下次启动先试当前会话，失效后再调 `/sys/auth/autoLogin`，成功后换上新的会话号。退出调用 `/sys/auth/logout` 并清掉这两份存储。

底部导航来自 `/app/runtime/{applicationId}/menus` 的可见一级菜单，最多五个。超过五个时，前四个是菜单，第五个是「更多」。菜单自己有页面时直接打开；只是目录时先显示原生子页面列表。一级菜单自己带页面时，它下面的子页面要由 H5 页面自己跳转。没有可见菜单时，直接打开默认入口页 `8fc902b78d630ad07ab90569170495f2`。

WebView 打开 `{H5地址}/#/page/{页面ID}?applicationId={应用ID}&__locodePreview=draft`，和编辑器预览同一份设计稿，地址中不放令牌。打开前先把令牌写进页面来源的 `locodeShell` cookie，运行页在业务脚本前把它转入 `locode2_store.accessToken` 并清掉 cookie。H5 轮换令牌或登录失效时通知壳。返回优先走 WebView 历史。

退出登录会清掉安全存储，并清掉 WebView 里的令牌。

## 检查

```bash
pnpm --filter @shenbi/mobile-shell test
pnpm --filter @shenbi/mobile-shell type-check
```

模拟器或真机上的登录、菜单切换和页内返回需要本地 Expo 确认。
