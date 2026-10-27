# 济拓 Web 交付源码及更新入口

本目录保存已经交付的定向 Web 修复所用源码、参数和历史更新脚本。安装包、镜像、私密配置及运行数据仍保存在被忽略的 release/，不进入 Git。

## 普通构建开关

`docker/web/Dockerfile` 的 `VITE_SHOW_BRAND_FOOTER` 默认 true。普通完整打包可显式传 `node scripts/package-jituo-offline.mjs ... --hide-brand-footer`，该选项进入构建指纹和 Docker 参数；不指定时仍显示。完整打包器的 host-packages 参数属于其原有 Ubuntu24 完整运行时流程，不把它当作 Ubuntu22 已有 Docker 交付的命令。Ubuntu22 的已验证部署资料见 document/operations/deliveries/jituo-0.1.67-20261026。

## 重建 20261026 定向 Web 源码

先创建独立 worktree，不能覆盖日常开发目录。以下命令在 locode-www 执行，路径替换成实际新目录：

```bash
git worktree add --detach /work/jituo-source 4bf723a5e54ff71ebbd327f8f237808d7511b2bb
node scripts/jituo-delivery/20261026/prepare-source.mjs --workspace /work/jituo-source
node scripts/jituo-delivery/20261026/build-web.mjs --source-root /work/jituo-source/locode-www --baseline-release /archive/20261021/release.json --output /work/jituo-rebuild-evidence --tag 0.1.67-jituo-rebuild-UNIQUE
```

prepare-source 要求干净的精确基线，应用 frontend.patch 并恢复测试源码的原始字节，再核对原始源码指纹。基线清单可取 Git 中的 document/operations/deliveries/jituo-0.1.67-20261021/release.json，内容必须与原清单 SHA256 一致。build-web 使用原清单固定的 Node/Nginx 摘要，只构建 Web；必须使用新的镜像 tag，不覆盖已经交付的标签。重建后的镜像散列和安装包需重新记录、验收，不继承历史通过结论。准备与构建脚本不会推送镜像、部署服务或改动客户数据。

## 历史已有环境更新脚本

- 20261023/update-web.sh：从20261021原交付更新至改密修复版。
- 20261026/update-web.sh：从20261021或20261023原交付更新至隐藏品牌栏版。

这两个脚本是交付版本的原始字节归档，绑定精确发布清单与镜像，并非可套用到任意版本的通用升级器。脚本必须从对应的完整离线包内运行，不能直接在此源码目录执行；新源码重建也不能直接使用这些旧脚本升级。操作步骤、备份及回退见各次正式安装手册。
