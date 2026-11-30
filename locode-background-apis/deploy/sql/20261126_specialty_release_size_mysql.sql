-- 升级一期 MySQL 发行表。每次 ALTER 原子替换一条原有检查，并验证已有记录。
ALTER TABLE F_SPECIALTY_RELEASE
    DROP CHECK f_specialty_release_chk_1,
    ADD CONSTRAINT f_specialty_release_chk_1 CHECK (
        ITEM_COUNT >= 1 AND JSON_TYPE(CHANGESET_JSON) = 'ARRAY'
        AND JSON_LENGTH(CHANGESET_JSON) = ITEM_COUNT
    );

ALTER TABLE F_SPECIALTY_ENTRY
    DROP CHECK f_specialty_entry_chk_1,
    ADD CONSTRAINT f_specialty_entry_chk_1 CHECK (PUBLISH_SEQ >= 1 AND PUBLISH_ITEM_NO >= 1);
