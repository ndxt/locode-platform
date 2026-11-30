package net.locode.platform.template.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserInfo;

import java.io.IOException;

public interface ApplicationTemplateManager {
    JSONObject access(UserInfo user);

    JSONArray browse(String tag);

    JSONArray importTargets(String topUnit, UserInfo user);

    JSONArray listManagedTemplates(UserInfo user);

    JSONObject detail(String templateId, UserInfo user);

    byte[] readInfo(String templateId, String relativePath, UserInfo user);

    Cover readCover(String templateId, UserInfo user) throws IOException;

    JSONObject application(String applicationId, UserInfo user);

    JSONObject apply(String applicationId, JSONObject input, UserInfo user);

    JSONObject review(String templateId, JSONObject input, UserInfo user);

    JSONObject update(String templateId, JSONObject input, UserInfo user);

    JSONObject disable(String templateId, UserInfo user);

    JSONObject synchronize(String templateId, UserInfo user);

    byte[] download(String templateId, UserInfo user) throws IOException;

    void delete(String templateId, UserInfo user);

    JSONObject prepareImport(String templateId, String applicationId, UserInfo user);

    record Cover(byte[] bytes, String contentType) {}
}
