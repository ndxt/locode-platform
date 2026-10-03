-- Run only on local MySQL 127.0.0.1:3306 with an existing administrator.
-- This is test preparation, not an Agent-generated business table.
CREATE DATABASE `shenbi_check_1003_6fb2`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
  ON `shenbi_check_1003_6fb2`.* TO 'locode'@'%';
