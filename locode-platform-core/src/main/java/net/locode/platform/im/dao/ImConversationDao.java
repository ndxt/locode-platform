package net.locode.platform.im.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImConversation;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;

@Repository("imConversationDao")
public class ImConversationDao extends BaseDaoImpl<ImConversation, JSONObject> {
    private static final int TARGET_NAME_LENGTH = 64;

    @Transactional
    public void createConversationIfAbsent(String userCode, String conversationType, String targetId,
                                           String targetName, Date openedAt) {
        String sql = "INSERT INTO f_im_conversation (USER_CODE, CONVERSATION_TYPE, TARGET_ID, TARGET_NAME, LAST_MSG_TIME, UNREAD_COUNT)"
            + " VALUES (?, ?, ?, ?, ?, 0) " + (getDBtype() == DBType.PostgreSql
                ? "ON CONFLICT DO NOTHING" : "ON DUPLICATE KEY UPDATE USER_CODE = USER_CODE");
        DatabaseOptUtils.doExecuteSql(this, sql,
                new Object[]{userCode, conversationType, targetId, fitTargetName(targetName), openedAt});
    }

    @Transactional
    public void recordConversationMessage(String userCode, String conversationType, String targetId,
                                          String targetName, String content, Date sentAt, String contentType,
                                          boolean incrementUnread) {
        String sql = "UPDATE f_im_conversation SET TARGET_NAME = ?, LAST_MSG_CONTENT = ?, LAST_MSG_TIME = ?, LAST_MSG_TYPE = ?,"
            + " UNREAD_COUNT = COALESCE(UNREAD_COUNT, 0) + ? WHERE USER_CODE = ? AND CONVERSATION_TYPE = ? AND TARGET_ID = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{fitTargetName(targetName), content, sentAt, contentType,
            incrementUnread ? 1 : 0, userCode, conversationType, targetId});
    }

    @Transactional
    public void resetUnreadCount(String userCode, String conversationType, String targetId) {
        String sql = "UPDATE f_im_conversation SET UNREAD_COUNT = 0 WHERE USER_CODE = ? AND CONVERSATION_TYPE = ? AND TARGET_ID = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{userCode, conversationType, targetId});
    }

    public JSONArray listConversations(String userCode, PageDesc pageDesc) {
        String sql = "SELECT CONVERSATION_TYPE AS conversationType, TARGET_ID AS targetId, TARGET_NAME AS targetName," +
            " LAST_MSG_CONTENT AS lastMsgContent, LAST_MSG_TIME AS lastMsgTime," +
            " LAST_MSG_TYPE AS lastMsgType, UNREAD_COUNT AS unreadCount" +
            " FROM f_im_conversation WHERE USER_CODE = ? ORDER BY LAST_MSG_TIME DESC";
        String countSql = "SELECT COUNT(*) FROM f_im_conversation WHERE USER_CODE = ?";
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sql, countSql, new Object[]{userCode}, pageDesc);
    }

    public int sumUnreadCount(String userCode) {
        String sql = "SELECT COALESCE(SUM(UNREAD_COUNT), 0) FROM f_im_conversation WHERE USER_CODE = ?";
        Object result = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{userCode});
        return result != null ? ((Number) result).intValue() : 0;
    }

    private String fitTargetName(String targetName) {
        if (targetName == null || targetName.length() <= TARGET_NAME_LENGTH) {
            return targetName;
        }
        int end = TARGET_NAME_LENGTH;
        if (Character.isSurrogatePair(targetName.charAt(end - 1), targetName.charAt(end))) {
            end--;
        }
        return targetName.substring(0, end);
    }
}
