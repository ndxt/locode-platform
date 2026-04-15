package net.locode.platform.im.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImConversation;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

@Repository("imConversationDao")
public class ImConversationDao extends BaseDaoImpl<ImConversation, JSONObject> {

    public ImConversation getConversation(String userCode, String conversationType, String targetId) {
        return super.getObjectById(Map.of("userCode", userCode, "conversationType", conversationType, "targetId", targetId));
    }

    @Transactional
    public void mergeConversation(ImConversation conv) {
        super.mergeObject(conv);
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
}
