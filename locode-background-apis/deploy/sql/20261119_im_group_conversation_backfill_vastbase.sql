-- Insert missing inbox summaries for current members of existing ordinary IM groups.
-- Existing summaries, unread counts, and messages are preserved.
INSERT INTO f_im_conversation
    (user_code, conversation_type, target_id, target_name, last_msg_time, unread_count)
SELECT gm.user_code, 'G', g.group_id, LEFT(g.group_name, 64),
       COALESCE(gm.join_time, g.create_time, CURRENT_TIMESTAMP), 0
FROM f_im_group_member gm
JOIN f_im_group g ON g.group_id = gm.group_id
WHERE g.group_type = 'G' AND g.is_deleted = 'F'
  AND NOT EXISTS (
      SELECT 1 FROM f_im_conversation existing
      WHERE existing.user_code = gm.user_code
        AND existing.conversation_type = 'G' AND existing.target_id = g.group_id
  )
ON CONFLICT DO NOTHING;
