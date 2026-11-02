package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.dto.ApiDocView;

import java.util.List;

public interface ApiMetaDataService {

    JSONObject listUserApis(String topUnit, String userCode,
                                  String applicationId, String moduleId,
                                  String apiTag, String taskType,
                                  String keyword, String cursor, int limit);

    /**
     * 与列表使用相同的租户、角色及发布约束；无权或不存在时返回 null。
     */
    JSONObject getUserApiById(String topUnit, String userCode, String applicationId, String optApiId);

    /**
     * 整体保存 extProps + fakeData，返回校验 warnings（C1–C7，见 01 §10）。
     */
    List<String> updateApiDocument(String optApiId, JSONObject extProps, Object fakeData);

    /**
     * 单接口文档（ApiDocView，含 warnings）。
     * <p>
     * 权限：登录用户且与接口同租户（topUnit）→ 放行；否则要求所属应用
     * {@code isPublicApiDoc=true} → 放行；均不满足则抛异常。
     */
    ApiDocView getApiDocument(OptApiInfo apiInfo);

    /** 应用接口文档（按模块分组聚合）。权限规则同 {@link #getApiDocument} */
    JSONObject getAppDoc(ApplicationInfo appInfo);

    /** 应用内单模块接口文档。权限规则同 {@link #getApiDocument} */
    JSONObject getModuleDoc(ModuleInfo module);

    /** 导出单接口 Postman Collection v2.1。权限规则同 {@link #getApiDocument} */
    JSONObject exportPostman(OptApiInfo apiInfo);

    /** 用户可访问应用目录（关联应用名 + 可见接口数） */
    JSONArray listUserApplications(String topUnit, String userCode);
}
