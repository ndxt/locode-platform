# LoCode 一键部署

整个工程一个 docker-compose，包含前端（web + agent）、后端（locode-background-apis）、MySQL、Redis、Elasticsearch（可选）。

## 服务拓扑

```
浏览器 → web(nginx:80)
           ├── /locode2/           静态（preview + applications）
           ├── /locode2/api/    →  backend:8080/apis
           └── /locode2/agents/ →  agent:3100/api/agent
backend → mysql:3306, redis:6379, es:9200(可选)
```

## 快速开始

### 1. 构建后端 jar（必须先完成）

根 pom 未聚合 `locode-background-apis`，需先构建依赖模块：

```bash
# 平台根目录
mvn clean install -DskipTests          # 构建 adaptor + core
cd locode-background-apis
mvn clean package -DskipTests          # 产出 target/*.jar
```

### 2. 配置环境

```bash
cd deploy
cp .env.example .env   # 按需修改密码、端口、AI 密钥
```

### 3. 启动

```bash
docker compose up -d --build
# 需要 ES 时：
docker compose --profile es up -d --build
```

### 4. 初始化管理员数据（首次启动后）

表结构由后端自动创建。导入初始数据：

```bash
docker exec -i locode-mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD" locodetest < ../document/initData.sql
```

- 归档 SQL 不提供可用的默认登录口令。实际安装请通过安装流程生成初始管理员凭据。

### 5. 访问

- 前端：http://localhost:8080/locode2/
- 后端 API：http://localhost:8080/locode2/api/（经 nginx 反代）
- Swagger：http://localhost:8080/locode2/api/swagger-ui.html

## 常用命令

```bash
docker compose ps                 # 查看状态
docker compose logs -f backend    # 跟踪日志
docker compose down               # 停止
docker compose down -v            # 停止并清除数据卷
docker compose build web agent    # 仅重建前端
```

## 镜像说明

| 镜像 | 构建上下文 | Dockerfile | 说明 |
|------|-----------|------------|------|
| locode-web | locode-www/ | `locode-www/docker/web/Dockerfile` | 前端静态 + nginx 反代 |
| locode-agent | locode-www/ | `locode-www/docker/agent/Dockerfile` | AI Agent API（自包含） |
| locode-backend | locode-background-apis/ | 模块自带 `Dockerfile` | Java 后端（需先 mvn package） |

## 单独构建

```bash
# 前端（在 locode-www 目录）
cd locode-www
docker build -f docker/web/Dockerfile -t locode-web:dev .
docker build -f docker/agent/Dockerfile -t locode-agent:dev .

# 后端（在 locode-background-apis 目录）
cd locode-background-apis
docker build -t locode-backend:dev .
```

## 故障排查

- **backend 起不来**：确认 jar 已构建（`locode-background-apis/target/*.jar`），查日志 `docker compose logs backend`
- **web 502**：backend/agent 未就绪，`docker compose ps` 看状态
- **MySQL 连接失败**：确认 healthcheck 通过，`docker compose logs mysql`
- **数据重置**：`docker compose down -v && docker compose up -d --build`，重新导入初始数据
