package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONObject;

public interface ApiDocumentManager {

    void updateApiDocument(String optApiId, JSONObject extProps, Object fakeData);

    JSONObject getApiDocument(String optApiId);
}
