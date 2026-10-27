# 济拓离线安装环境切换 HTTPS

适用：已安装的 Ubuntu 22.04 / amd64 离线环境，Docker 28.3.2、Compose v2.24.7。

本文继续使用 **8088 端口**，以 `192.168.110.132` 为例；实际地址不同时请替换。复用现有 Web 镜像，不需要联网下载软件。以下命令均在**离线包解压后的安装目录**执行。

当前安装包默认只有 HTTP，需要完成下面四步。切换前先保存网页中未保存的内容。

## 1. 放置证书

在安装目录新增 `certs` 目录，放入客户的网站证书和对应私钥：

```text
安装目录/
├── compose.yml
├── .env
├── certs/
│   ├── server.crt       # 网站证书及中间证书链，PEM 格式
│   └── server.key       # 对应私钥
└── config/
    └── nginx-https.conf.template   # 下一步生成
```

证书必须匹配实际访问地址：使用 IP 访问时，证书的 SAN 必须包含该 IP；使用域名证书时，应通过对应域名访问。证书可由客户内网 CA 签发，完全断网也能使用。

限制私钥权限：

```bash
chmod 600 certs/server.key
```

网站私钥在现场放置，不放入通用交付包；CA 私钥不放到本服务器。

## 2. 增加 Nginx HTTPS 配置

从已安装的 Web 容器复制原配置模板：

```bash
docker compose --env-file .env -f compose.yml cp \
  web:/etc/nginx/templates/default.conf.template \
  config/nginx-https.conf.template
```

编辑 `config/nginx-https.conf.template`，在已有的 `server { ... }` 中，保留 `listen 80;`，在其后加入：

```nginx
listen 443 ssl;
ssl_certificate     /etc/nginx/tls/server.crt;
ssl_certificate_key /etc/nginx/tls/server.key;
ssl_protocols TLSv1.2 TLSv1.3;
```

保留原来的页面、后台和 Agent 代理配置。内部 80 端口用于现有健康检查，不对外发布。

## 3. 修改 Compose 和站点设置

编辑 `compose.yml`，在 `web` 服务下，**替换原来的 `ports` 配置**，并新增 `volumes`。其他配置保留：

```yaml
    ports:
      - '${LOCODE_BIND_ADDRESS:-0.0.0.0}:${LOCODE_HTTP_PORT:-8088}:443'
    volumes:
      - ./certs:/etc/nginx/tls:ro
      - ./config/nginx-https.conf.template:/etc/nginx/templates/default.conf.template:ro
```

编辑安装目录中的 `.env`，修改对应项，其他内容保留：

```dotenv
LOCODE_HTTP_PORT=8088
LOCODE_PUBLIC_ORIGIN=https://192.168.110.132:8088
LOCODE_COOKIE_SECURE=true
```

`LOCODE_PUBLIC_ORIGIN` 不带 `/locode2/`。

先检查配置：

```bash
docker compose --env-file .env -f compose.yml config --quiet
docker compose --env-file .env -f compose.yml run --rm --no-deps -T --interactive=false web nginx -t </dev/null
```

检查成功后，重新创建相关容器使配置生效：

```bash
docker compose --env-file .env -f compose.yml up -d --pull never backend web
```

## 4. Firefox 信任证书并验证

如果使用客户内网 CA，且 Firefox 尚未信任该 CA，在使用者的浏览器中操作：

**设置 → 隐私与安全 → 证书 → 查看证书 → 证书颁发机构 → 导入**

导入该 CA 的**根证书**，并允许其验证网站身份。导入的是公共证书，不是 `server.key`。

重新打开并登录：

```text
https://192.168.110.132:8088/locode2/
```

页面应无证书警告。按 F12 打开控制台，分别执行：

```js
window.isSecureContext        // 应为 true
typeof navigator.locks        // 应为 "object"
```

再发送一条内置 Agent 消息，确认不再出现 `Web Locks unavailable`。如果出现其他模型错误，需要按新错误另行排查。

## 简要说明

- 切换后，原来的 `http://服务器IP:8088` 不再提供 HTTP，也不会自动跳转；使用上面的 HTTPS 地址。
- 原安装脚本的成功提示仍可能显示 HTTP；以实际 HTTPS 地址为准。
- 修改 `compose.yml` 后，原包校验清单会出现差异。保留原始交付压缩包，不要把现场修改后的目录当作原始未修改包重新校验、安装。
- 当前内置备份不包含 `certs/` 和 `compose.yml`，请将这两项另行私密备份。
- 本文是配置说明，尚未在客户现场完成 HTTPS 实测。

参考：[Nginx HTTPS 配置](https://nginx.org/en/docs/http/configuring_https_servers.html)、[Firefox 根证书导入](https://wiki.mozilla.org/CA/Changing_Trust_Settings)。
