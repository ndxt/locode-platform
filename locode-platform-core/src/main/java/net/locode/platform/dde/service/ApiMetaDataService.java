package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import net.locode.platform.dde.vo.ApiDocView;

import java.util.List;

public interface ApiMetaDataService {

    JSONArray listUserApis(String topUnit, String userCode,
                                  String applicationId, String moduleId,
                                  String apiTag, String taskType,
                                  String keyword, int limit, String cursor);

    /**
     * 按 optApiId 查询单个 API 的完整信息（用于 detail=full）
     */
    JSONObject getApiById(String optApiId);

    /**
     * 整体保存 extProps + fakeData，返回校验 warnings（C1–C7，见 01 §10）。
     */
    List<String> updateApiDocument(String optApiId, JSONObject extProps, Object fakeData);

    /** 单接口文档（ApiDocView，含 warnings） */
    ApiDocView getApiDocument(String optApiId);

    /** 应用接口文档（按模块分组聚合） */
    JSONObject getAppDoc(String applicationId);

    /** 应用内单模块接口文档 */
    JSONObject getModuleDoc(String applicationId, String moduleId);

    /** 导出单接口 Postman Collection v2.1 */
    JSONObject exportPostman(String optApiId);

    /** 用户可访问应用目录（关联应用名 + 可见接口数） */
    JSONArray listUserApplications(String topUnit, String userCode);
}
