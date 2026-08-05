-- 匹配 Demo：主数据候选匹配（项目库，表名可替换）
-- 来源：sqlQuery(source_a/source_b) → recordMatch → map(matched 展平) → sqlWrite(candidate) → 人工确认 → sqlWrite(project_master)

-- 源数据集 A
DROP TABLE IF EXISTS source_a;
CREATE TABLE source_a (
  cust_id   VARCHAR(64)  NOT NULL,
  cust_name VARCHAR(128),
  cert_no   VARCHAR(32)  COMMENT '证件号（阻断+精确匹配）',
  phone     VARCHAR(32)  COMMENT '电话（相似匹配）',
  PRIMARY KEY (cust_id)
);

-- 源数据集 B
DROP TABLE IF EXISTS source_b;
CREATE TABLE source_b (
  cust_id   VARCHAR(64)  NOT NULL,
  cust_name VARCHAR(128),
  cert_no   VARCHAR(32),
  phone     VARCHAR(32),
  PRIMARY KEY (cust_id)
);

-- 匹配候选（recordMatch.matched 展平后写入；交人工确认）
DROP TABLE IF EXISTS match_candidate;
CREATE TABLE match_candidate (
  candidate_id VARCHAR(64)   NOT NULL,
  left_key     VARCHAR(64)   COMMENT '左侧稳定业务键',
  right_key    VARCHAR(64)   COMMENT '右侧稳定业务键',
  total_score  DECIMAL(6,4)  COMMENT '加权总分 [0,1]',
  field_scores TEXT          COMMENT '各字段分（JSON）',
  status       VARCHAR(32)   COMMENT 'pending/confirmed/rejected',
  PRIMARY KEY (candidate_id)
);

-- 主数据（人工确认后合并写入）
DROP TABLE IF EXISTS project_master;
CREATE TABLE project_master (
  master_id    VARCHAR(64)  NOT NULL,
  unified_name VARCHAR(128),
  source_keys  TEXT         COMMENT '合并的源记录键（JSON 数组）',
  PRIMARY KEY (master_id)
);
