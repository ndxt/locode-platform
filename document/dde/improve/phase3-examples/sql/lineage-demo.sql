-- 血缘 Demo：SQL 定义 → 血缘边（项目库，表名可替换）
-- 来源：query(project_sql_definition) → cycle{sqlAnalyze → map(展平 source/target 为边)} → sqlWrite(project_lineage)

-- SQL 定义清单（每条一段 SQL 文本，逐条分析）
DROP TABLE IF EXISTS project_sql_definition;
CREATE TABLE project_sql_definition (
  def_id   VARCHAR(64)  NOT NULL,
  api_name VARCHAR(128) COMMENT '接口/查询名',
  sql_text TEXT         COMMENT '待做血缘分析的 SQL 文本',
  db_id    VARCHAR(64)  COMMENT '所属数据库资源',
  PRIMARY KEY (def_id)
);

-- 血缘边：source_obj → target_obj
DROP TABLE IF EXISTS project_lineage;
CREATE TABLE project_lineage (
  edge_id    VARCHAR(64)  NOT NULL,
  source_obj VARCHAR(128) COMMENT '源表（select from / 子查询 / merge using 等）',
  target_obj VARCHAR(128) COMMENT '目标表（insert into / update / delete from / merge into）',
  def_id     VARCHAR(64)  COMMENT '来自哪条 SQL 定义',
  edge_type  VARCHAR(32)  COMMENT 'INPUT（源）/OUTPUT（目标）',
  PRIMARY KEY (edge_id)
);
