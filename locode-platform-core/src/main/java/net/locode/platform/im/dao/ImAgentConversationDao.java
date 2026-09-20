package net.locode.platform.im.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImMessage;
import org.springframework.stereotype.Repository;

import java.util.Date;

/** Assistant records share IM persistence, but never enter chat delivery or unread counts. */
@Repository("imAgentConversationDao")
public class ImAgentConversationDao extends BaseDaoImpl<ImMessage, String> {
    public JSONObject metadata(String id, String owner) {
        JSONArray rows = listObjectsByFilterAsJson(
            " WHERE MSG_ID = ? AND SENDER = ? AND RECEIVER = ? AND MSG_TYPE = 'A' AND CONTENT_TYPE = 'agent-session'",
            new Object[]{id, owner, owner}, null);
        return rows.isEmpty() ? null : rows.getJSONObject(0);
    }

    public JSONArray list(String scopeKey, String owner) {
        return listObjectsByFilterAsJson(
            " WHERE GROUP_ID = ? AND SENDER = ? AND RECEIVER = ? AND MSG_TYPE = 'A' AND CONTENT_TYPE = 'agent-session' ORDER BY SEND_TIME DESC",
            new Object[]{scopeKey, owner, owner}, new PageDesc(0, 100));
    }

    public JSONArray parts(String id, String owner) {
        return listObjectsByFilterAsJson(
            " WHERE GROUP_ID = ? AND SENDER = ? AND RECEIVER = ? AND MSG_TYPE = 'A' AND CONTENT_TYPE = 'agent-part'",
            new Object[]{id, owner, owner}, null);
    }

    public void insert(String id, String group, String owner, String type, String content, String extra) {
        DatabaseOptUtils.doExecuteSql(this,
            "INSERT INTO f_im_message (MSG_ID, MSG_TYPE, GROUP_ID, SENDER, RECEIVER, SEND_TIME, MSG_STATE, CONTENT_TYPE, CONTENT, EXTRA_PARAMS) VALUES (?, 'A', ?, ?, ?, ?, 'R', ?, ?, ?)",
            new Object[]{id, group, owner, owner, new Date(), type, content, extra});
    }

    public int replaceMetadata(String id, String owner, String previous, String next) {
        return DatabaseOptUtils.doExecuteSql(this,
            "UPDATE f_im_message SET CONTENT = ?, SEND_TIME = ? WHERE MSG_ID = ? AND SENDER = ? AND RECEIVER = ? AND MSG_TYPE = 'A' AND CONTENT_TYPE = 'agent-session' AND CONTENT = ?",
            new Object[]{next, new Date(), id, owner, owner, previous});
    }

    public int deleteMetadata(String id, String owner, String previous) {
        return DatabaseOptUtils.doExecuteSql(this,
            "DELETE FROM f_im_message WHERE MSG_ID = ? AND SENDER = ? AND RECEIVER = ? AND MSG_TYPE = 'A' AND CONTENT_TYPE = 'agent-session' AND CONTENT = ?",
            new Object[]{id, owner, owner, previous});
    }

    public void clearParts(String id, String owner) {
        DatabaseOptUtils.doExecuteSql(this,
            "DELETE FROM f_im_message WHERE GROUP_ID = ? AND SENDER = ? AND RECEIVER = ? AND MSG_TYPE = 'A' AND CONTENT_TYPE = 'agent-part'",
            new Object[]{id, owner, owner});
    }

    public void insertPart(String sessionId, String owner, String revision, int index, String text) {
        insert(UuidOpt.getUuidAsString32(), sessionId, owner, "agent-part", text,
            JSONObject.of("revision", revision, "index", index).toJSONString());
    }
}
