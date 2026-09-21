package net.locode.platform.page.service;

import com.alibaba.fastjson2.JSONObject;

public interface PageMetaManager {
    JSONObject listEntries(String applicationId, String keyword, int pageNo, int pageSize);
    JSONObject getEntry(String applicationId, String pageId);
}
