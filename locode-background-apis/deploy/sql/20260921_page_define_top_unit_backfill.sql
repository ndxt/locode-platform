-- f_page_define.TOP_UNIT 存量回填：代码修复已在 e8817f385（2026-09-17）落地，
-- 此前 PageDefine.copyForm(PageDraft) 不复制 topUnit，导致发布时 TOP_UNIT 写入 NULL；
-- 草稿侧由 workspace 同步/导入统一回填，故 f_page_draft.TOP_UNIT 始终有值。
-- 只回填 NULL 行，不覆盖已有租户；执行前备份 f_page_define（至少留存 page_id + TOP_UNIT）。
START TRANSACTION;

-- 主路径：同 page_id 的草稿租户直接回填（2026-09-21 开发库核验：1143/1143 行可覆盖，
-- 且草稿租户与应用租户零冲突）。
UPDATE f_page_define d
JOIN f_page_draft t ON t.page_id = d.page_id
SET d.TOP_UNIT = t.TOP_UNIT
WHERE d.TOP_UNIT IS NULL AND t.TOP_UNIT IS NOT NULL;

-- 兜底：草稿已不存在的行（如回收站清空删除 draft 后残留 define），从应用归属租户回填。
UPDATE f_page_define d
JOIN F_APPLICATION_INFO a ON a.APPLICATION_ID = d.APPLICATION_ID
SET d.TOP_UNIT = a.TOP_UNIT
WHERE d.TOP_UNIT IS NULL AND a.TOP_UNIT IS NOT NULL;

-- 校验：修复后不应再有 NULL（若仍有，说明存在无草稿且无应用的孤儿行，需人工核对）。
SELECT COUNT(*) AS remaining_null FROM f_page_define WHERE TOP_UNIT IS NULL;

COMMIT;
