# 领域中心安装与验证

工具使用 Python 3.9+、Git 和 MySQL 8.0.16+。

## 从零安装领域中心

全新实例先把[正式五表 DDL](../../../src/main/resources/db/bootstrap/specialty-mysql.sql)应用到目标平台库。为该实例分配一个小写 UUID，随部署参数保存，以供中断后重试。资料目录和裸仓的父目录须已存在。远端模式另准备空的专用内容仓、专用发行分支的快进写权限。

```sh
python3 initialize_empty.py --platform-schema "$PLATFORM_DATABASE" --defaults-file "$MYSQL_OPTIONS" \
  --archive "$SPECIALTY_ARCHIVE" --git-dir "$SPECIALTY_BARE" --archive-id "$SPECIALTY_ARCHIVE_ID"
```

命令只在五表为空时使用事务插入一条 `catalog` 控制记录。归档标识与 SQL 一致，构建本地空裸仓，初始确认序为 0。设 `--branch` 可指定发行分支，默认 `main`。用同一 UUID 和原路径重跑会核对原结果。已有业务行、Git 引用或对象、受限材料、错配的归档身份均会终止操作。工具不会连接内容远端。MySQL 凭据文件由当前账号单独读取。

启动主 API 时启用 `locode.specialty.enabled=true`，将 `locode.specialty.archive-dir` 与 `locode.specialty.catalog-repo-dir` 指向上述目录。公司 `default` profile 已启用领域中心，其他 profile 可设置 `LOCODE_SPECIALTY_ENABLED=true`。索引部署命令也使用启用领域中心的主 API。[领域服务配置](../../../../document/domain-knowledge/Description/operations.md#配置知识卷内容仓库和具名权限)

按 [ES 部署命令](../../../../document/domain-knowledge/Description/elasticsearch-index.md)建立首代 `locode-specialty-v001`。索引工作者确认空基线后，使用 `--specialty-index-command=activate --specialty-index=locode-specialty-v001 --specialty-verified-seq=0` 启用查询别名。第一次公开查询应返回零条，首次直接发布后核对索引水位和实际检索结果。

空库初始化的隔离测试可在本目录运行。

```sh
python3 -m unittest discover -s . -p 'test_*.py'
```

## 运行十万条跨存储走查

以下命令从测试发行包启动 Unix 本机独立 MySQL 和 Elasticsearch 7.17 节点。选择尚未存在的目录。程序自己建立私有数据目录、仅本机监听的随机端口、专用数据库账号和空数据库，并在结束时停止它启动的服务。使用普通操作系统测试用户执行。MySQL 的数据目录和 Git 均不复用已有服务。

```sh
python3 run_scale.py --mysql-home "$MYSQL_TEST_HOME" --es-home "$ELASTICSEARCH_TEST_HOME" \
  --work-dir "$NEW_FIXTURE_PATH" --count 100000
```

| 检查 | 对账方法 |
| --- | --- |
| 合成建库 | 每批 1,000 个稳定 ID，使用 Java 公开 Git 投影、按预期父提交快进分支、稳定路径和私有对象写入。MySQL 事务装入独立候选、创建/发行回执、当前头和批清单。每批核对接收仓分支头与目标提交。 |
| 跨存储全量复核 | 正式 Java 索引工作者从 SQL 的确认提交和 Git 分桶目录重建 Elasticsearch。通过 Java 领域服务每页取 200 项，一直用服务返回的游标翻到末页，每个 ref/hash 与 SQL 头逐一比对，检查完整精确计数和分类。每 100 条按稳定 ID 回读一次当前公开正文和来源，并核对版本与摘要。 |
| 日常维护样例 | 基线核验后，以具名 MCP 渠道身份通过 Java 服务正常创建候选、发布和按原号重试，再用网页身份撤回，检查旧详情立即停止供应，索引追平后再次查重。 |
| 指标 | `corpus/metrics.ndjson` 记录每批确认、Git 合包、索引就绪、游标全遍历、详情样本数及 P95。`capacity.json` 记录全程结束时五表逐表精确行数、InnoDB 数据与二级索引字节数、ES 主分片大小及 Lucene 文档数、Git 两端和受限卷等目录的磁盘占用。专属接收仓集中在装载结束后合包，记录前后磁盘占用和耗时，并核验合包前后的发行分支引用。 |

合成批用 JDBC 批写作为建库夹具。其速率不能替代实际用户逐项调用 MCP 的吞吐成绩。该矩阵是单节点全量比对，百万档的并行搜索、真实网络推送/恢复、人工标注查重质量和千万档容量，按[规模整改计划](../../../../document/domain-knowledge/process/catalog-scale-plan-20261125.md)独立验收。
