# 济拓已安装环境更新说明

交付日期：2026-10-26。适用Ubuntu 22.04、amd64，Docker 28.3.2、Compose v2.24.7。支持20261021原交付版和20261023改密修复版；脚本发现版本或镜像不同会拒绝，不擅自覆盖。

## 1. 校验与解压

在服务器上将新归档与同名.sha256放在同一目录，先核对：

```bash
ARCHIVE=jituo-offline-0.1.67-ubuntu22.04-amd64-existing-docker-20261026-nobrand-r3.tar.gz
sha256sum --check "${ARCHIVE}.sha256"
tar -xzf "$ARCHIVE"
cd "${ARCHIVE%.tar.gz}"
```

## 2. 更新已有安装

先保存所有未保存的网页内容，安排短暂维护窗口。确认原安装目录；以下/opt/jituo-locode必须替换成实际路径。新包目录与原安装目录必须分开，不能将新包解压覆盖旧目录。

```bash
bash bin/update-web.sh /opt/jituo-locode
```

脚本校验完整包和原版本、离线导入镜像，调用原安装的backup备份数据库、文件和配置，然后复制公共交付文件，只更新.env中的WEB_IMAGE并重建Web容器。本次品牌栏关闭为构建选项，普通构建默认仍显示。config/、compose.yml、certs/、模型地址和密钥、其他.env项、state和业务data全部保留。备份过程会短暂停止本安装的业务服务及Redis，完成后恢复；不停止全局Docker或其他安装。全新包不携带客户口令。

成功标记为WEB_UPDATE_OK。额外空间至少5GiB并另计数据库和文件备份的实际大小；备份包含私密配置，留在服务器本地。修改过的现场config及Compose会保留，安装目录SHA256SUMS按现场实际文件重新生成；本次分发包的SHA256SUMS及归档校验值保持不变。

## 3. 网页验证

关闭旧标签页并强制刷新，按客户当前HTTP或HTTPS地址打开/locode2/。用原admin密码登录，进入个人设置，修改密码并手工填写验证码。成功后应回到登录页，使用新密码重新登录；再对jituo-admin执行同样操作。错误旧密码、错误验证码、两次新密码不一致都必须被拒绝，不得改密或自动重复请求。

建议新密码至少12位，包含大小写字母、数字和特殊字符。页面的实际规则为至少8位且包含上述四类。state/credentials.json仅记录最初生成的密码，后续改密不会回写该文件，不能用它判断当前密码。

## 4. 回退Web

如更新后无法使用，保留错误记录。在原安装目录执行以下命令，将BACKUP换成脚本输出的Original runtime files路径。此处只恢复Web镜像和发布元数据，数据库及现场业务数据没有被升级脚本修改。

```bash
BACKUP=/opt/jituo-locode/state/web-update-20261026-实际后缀
for name in .env release.json release.env images.tsv image-descriptors.tsv; do
  cp -p "$BACKUP/$name" "./$name"
done
cp -p "$BACKUP/all.tar" images/all.tar
while read -r digest file; do
  sha256sum -- "$file"
done < "$BACKUP/SHA256SUMS" > SHA256SUMS
docker compose --env-file .env -f compose.yml up -d --no-deps --pull never web
bash bin/locode.sh check
```

保留更新前对应版本（20261021或20261023）的归档及完整备份。现场已修改的密码不会因Web回退而恢复为旧密码。后续恢复整库需按原备份恢复文档单独操作。

## 本次品牌栏选项

此包Web构建时关闭底部品牌栏，默认构建仍显示。只作用于这次镜像；现场.env不提供运行时开关。更新后需强制刷新页面，确认编辑器底部品牌栏消失且工作区无空白占位。环境仍为Compose v2.24.7。
