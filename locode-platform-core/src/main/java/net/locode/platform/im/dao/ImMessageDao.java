package net.locode.platform.im.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImMessage;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("imMessageDao")
public class ImMessageDao extends BaseDaoImpl<ImMessage, String> {

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("receiver", "RECEIVER = :receiver");
        filterField.put("sender", "SENDER = :sender");
        filterField.put("msgType", "MSG_TYPE = :msgType");
        filterField.put("groupId", "GROUP_ID = :groupId");
        filterField.put("msgState", "MSG_STATE = :msgState");
        filterField.put("contentType", "CONTENT_TYPE = :contentType");
        return filterField;
    }

    @Transactional
    public void saveMessage(ImMessage message) {
        super.saveNewObject(message);
    }

    @Transactional
    public void updateMessageState(String msgId, String msgState) {
        String sql = "UPDATE f_im_message SET MSG_STATE = ? WHERE MSG_ID = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{msgState, msgId});
    }

    @Transactional
    public void markMessagesAsRead(String receiver, String sender, Date readTime) {
        String sql = "UPDATE f_im_message SET MSG_STATE = 'R', READ_TIME = ? WHERE RECEIVER = ? AND SENDER = ? AND MSG_STATE = 'U'";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{readTime, receiver, sender});
    }

    @Transactional
    public void markGroupMessagesAsRead(String groupId, String receiver, Date readTime) {
        String sql = "UPDATE f_im_message SET MSG_STATE = 'R', READ_TIME = ? WHERE GROUP_ID = ? AND RECEIVER = ? AND MSG_STATE = 'U'";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{readTime, groupId, receiver});
    }

    public JSONArray listChatMessages(String sender, String receiver, PageDesc pageDesc) {
        String condition = " WHERE ((SENDER = ? AND RECEIVER = ?) OR (SENDER = ? AND RECEIVER = ?)) AND MSG_TYPE = 'C' ORDER BY SEND_TIME DESC";
        return this.listObjectsByFilterAsJson(condition,
            new Object[]{sender, receiver, receiver, sender}, pageDesc);
    }

    public List<ImMessage> listGroupMessages(String groupId, String receiver, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap(
            "groupId", groupId,
            "receiver", receiver,
            "msgType", "G"
        );
        return super.listObjectsByProperties(filterMap, pageDesc);
    }

    public List<ImMessage> listUnreadMessages(String receiver) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap(
            "receiver", receiver,
            "msgState", "U"
        );
        return super.listObjectsByProperties(filterMap);
    }

    public int countUnreadMessages(String receiver, String sender) {
        String sql = "SELECT COUNT(*) FROM f_im_message WHERE RECEIVER = ? AND SENDER = ? AND MSG_STATE = 'U'";
        Object count = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{receiver, sender});
        return count != null ? ((Number) count).intValue() : 0;
    }

    public int countUnreadGroupMessages(String groupId, String receiver) {
        String sql = "SELECT COUNT(*) FROM f_im_message WHERE GROUP_ID = ? AND RECEIVER = ? AND MSG_STATE = 'U'";
        Object count = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{groupId, receiver});
        return count != null ? ((Number) count).intValue() : 0;
    }

    public Object getLastMessage(String sender, String receiver) {
        String condition = " WHERE ((SENDER = ? AND RECEIVER = ?) OR (SENDER = ? AND RECEIVER = ?)) AND MSG_TYPE = 'C' ORDER BY SEND_TIME DESC";
        JSONArray messages = this.listObjectsByFilterAsJson(condition,
            new Object[]{sender, receiver, receiver, sender}, new PageDesc(0, 1));
        return messages.isEmpty() ? null : messages.get(0);
    }

    public ImMessage getLastGroupMessage(String groupId, String receiver) {
        Map<String, Object> filters = CollectionsOpt.createHashMap(
                "groupId", groupId, "receiver", receiver, "msgType", "G",
                GeneralJsonObjectDao.SELF_ORDER_BY, "sendTime desc, msgId desc");
        List<ImMessage> messages = super.listObjectsByProperties(filters, new PageDesc(0, 1));
        return messages.isEmpty() ? null : messages.get(0);
    }

    public int countAllUnreadMessages(String receiver) {
        String sql = "SELECT COUNT(*) FROM f_im_message WHERE RECEIVER = ? AND MSG_STATE = 'U'";
        Object count = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{receiver});
        return count != null ? ((Number) count).intValue() : 0;
    }
}
