package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserInfo;

/** 由管理员显式调用的一次性配置归属迁移，不在启动时执行。 */
public interface ApplicationConfigurationMigrationManager {
    JSONObject preflight(String applicationId, JSONObject fieldOwners, UserInfo user);

    JSONObject apply(String applicationId, JSONObject request, UserInfo user);
}
