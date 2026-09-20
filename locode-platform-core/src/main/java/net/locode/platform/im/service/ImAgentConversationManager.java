package net.locode.platform.im.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

public interface ImAgentConversationManager {
    JSONArray list(String applicationId, String owner);
    JSONObject get(String id, String owner);
    JSONObject save(String id, String applicationId, String revision, JSONObject state, String owner);
    void delete(String id, String revision, String owner);
}
