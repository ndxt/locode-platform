-- 质量 Demo：规则、运行批次、问题台账（项目库，表名可替换）
-- 来源：query(rules) + sqlQuery(业务数据) → check → filter → stat → sqlWrite(project_run/project_issue)

-- 质量规则定义（也可由平台 check 平台规则库读取，这里用项目表示范）
DROP TABLE IF EXISTS project_rules;
CREATE TABLE project_rules (
  rule_id       VARCHAR(64)  NOT NULL,
  rule_name     VARCHAR(128),
  check_field   VARCHAR(64)  COMMENT '被校验字段',
  rule_formula  VARCHAR(512) COMMENT 'checkValue 表达式，如 checkValue >= 0',
  fault_message VARCHAR(255),
  PRIMARY KEY (rule_id)
);

-- 运行批次
DROP TABLE IF EXISTS project_run;
CREATE TABLE project_run (
  run_id      VARCHAR(64) NOT NULL,
  rule_count  INT COMMENT '本次运行的规则数',
  issue_count INT COMMENT '本次运行产生的问题数',
  begin_time  DATETIME,
  end_time    DATETIME,
  PRIMARY KEY (run_id)
);

-- 问题台账（check 失败明细经 map 装配后写入）
DROP TABLE IF EXISTS project_issue;
CREATE TABLE project_issue (
  issue_id      VARCHAR(64)  NOT NULL,
  rule_id       VARCHAR(64)  COMMENT '违反的规则',
  biz_key       VARCHAR(128) COMMENT '业务键/行定位（来自被校验记录的主键或索引）',
  fault_message VARCHAR(255),
  PRIMARY KEY (issue_id)
);
