-- Insert missing inbox summaries for current members of existing ordinary IM groups.
-- Existing summaries, unread counts, and messages are preserved.
INSERT INTO f_im_conversation
    (USER_CODE, CONVERSATION_TYPE, TARGET_ID, TARGET_NAME, LAST_MSG_TIME, UNREAD_COUNT)
SELECT gm.USER_CODE, 'G', g.GROUP_ID, LEFT(g.GROUP_NAME, 64),
       COALESCE(gm.JOIN_TIME, g.CREATE_TIME, CURRENT_TIMESTAMP), 0
FROM f_im_group_member gm
JOIN f_im_group g ON g.GROUP_ID = gm.GROUP_ID
WHERE g.GROUP_TYPE = 'G' AND g.IS_DELETED = 'F'
  AND NOT EXISTS (
      SELECT 1 FROM f_im_conversation existing
      WHERE existing.USER_CODE = gm.USER_CODE
        AND existing.CONVERSATION_TYPE = 'G' AND existing.TARGET_ID = g.GROUP_ID
  )
ON DUPLICATE KEY UPDATE USER_CODE = f_im_conversation.USER_CODE;
