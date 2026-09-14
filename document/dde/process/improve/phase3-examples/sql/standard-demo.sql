-- 标准 Demo：码值标准化（项目库，表名可替换）
-- 来源：query(project_code_table) + sqlQuery(源系统数据) → map(normalize) → join(code map) → check(未匹配) → sqlWrite

-- 标准码表：源码 → 标准码映射
DROP TABLE IF EXISTS project_code_table;
CREATE TABLE project_code_table (
  std_code   VARCHAR(64) NOT NULL COMMENT '标准码',
  std_name   VARCHAR(128) COMMENT '标准名称',
  src_code   VARCHAR(64)  COMMENT '源系统码值',
  src_system VARCHAR(64)  COMMENT '源系统标识',
  PRIMARY KEY (std_code)
);

-- 源系统数据（示例：不同系统的性别/状态码值不一致）
DROP TABLE IF EXISTS source_gender;
CREATE TABLE source_gender (
  rec_id      VARCHAR(64) NOT NULL,
  src_system  VARCHAR(64),
  raw_code    VARCHAR(32) COMMENT '原始码值，如 M/男/1',
  person_name VARCHAR(64),
  PRIMARY KEY (rec_id)
);

-- 标准化结果
DROP TABLE IF EXISTS standard_result;
CREATE TABLE standard_result (
  rec_id   VARCHAR(64)  NOT NULL,
  std_code VARCHAR(64)  COMMENT '标准化后的码值（未匹配为空）',
  std_name VARCHAR(128),
  matched  TINYINT      COMMENT '1=匹配到标准码，0=未匹配',
  PRIMARY KEY (rec_id)
);
