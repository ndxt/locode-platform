-- Existing channel names include inner/email, longer than the original VARCHAR(2).
-- Apply to the platform database after checking INFORMATION_SCHEMA.COLUMNS.
-- This widening preserves existing channel values and notification rows.
ALTER TABLE f_system_notice MODIFY COLUMN SEND_TYPE VARCHAR(32) NULL COMMENT '发送类别';

-- Business references continue to use the existing opt_tag column; no duplicate rel_opt_tag is added.
