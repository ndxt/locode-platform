package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserBindInfo;

import java.util.List;

public interface UserSettingManager {

    JSONObject getUserAppSetUp(String userCode, String applicationId);

    void saveUserAppSetUp(String userCode, String applicationId, JSONObject userSetUp);

    void bindClient(String userCode, String deviceType, String deviceId);

    void unbindClient(String userCode, String deviceType, String deviceId);

    List<UserBindInfo> getUserBindInfos(String userCode);
}
