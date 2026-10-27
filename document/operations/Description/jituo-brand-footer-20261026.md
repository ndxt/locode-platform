# 济拓本次隐藏底部品牌栏交付

日期：2026-10-26。

## 已确认环境与范围

客户确认仍为Ubuntu22.04/amd64、Docker28.3.2 build578ccf6、Compose v2.24.7。关于Compose v1的前述要求已撤回，本轮不交付v1适配。

沿用20261021客户发行基线，保留20261023修改密码修复，只重建Web。后台、Agent、MySQL和Redis身份及数据库初始化基线保持。未合入主工作区其他功能。

## 品牌栏开关

共享editor-ui的StatusBar读取Web构建变量VITE_SHOW_BRAND_FOOTER；仅精确字符串false时不渲染整个页脚。默认和true保持显示。本次镜像构建传false，不修改默认.env或云端构建配置。底部22px占位同时移除；顶部品牌、favicon不在范围内。

Dockerfile提供ARG，构建参数示例：

```text
--build-arg VITE_SHOW_BRAND_FOOTER=false
```

项目的Vite配置使用envPrefix=[]；该开关通过apps/locode-public-config.ts的显式白名单投影给三个应用。新增配置测试覆盖开发、生产两个模式，同时保留私密字段不可见约束。

已经构建后的镜像不响应容器运行时的该环境变量。

## 已安装环境

独立解压新包，按docs/upgrade.md运行bin/update-web.sh并指定旧安装目录。支持20261021原版和20261023改密版精确清单身份；其他版本拒绝自动覆盖。更新前备份，只替换Web及公共发布文件；保留现场Compose、后台配置、证书、账号、租户、项目、密码及内网模型配置。不重新初始化。

验证和最终归档身份以交付包verification/README.zh-CN.md、summary.json、release.json及归档.sha256为准。隔离Ubuntu用户态和本地浏览器不等于客户实机、真实模型或宿主重启验收。
