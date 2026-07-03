package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

public interface ApiMetaDataService {

    JSONArray listUserApis(String topUnit, String userCode,
                                  String applicationId, String moduleId,
                                  String apiTag, String taskType,
                                  String keyword, int limit);

    /**
     * 按 optApiId 查询单个 API 的完整信息（用于 detail=full）
     */
    JSONObject getApiById(String optApiId);

    void updateApiDocument(String optApiId, JSONObject extProps, Object fakeData);

    JSONObject getApiDocument(String optApiId);
}
