package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserBindInfo;

import java.util.List;

public interface UserSettingManager {

    JSONObject getUserAppSetUp(String userCode, String appId);

    void saveUserAppSetUp(String userCode, String appId, JSONObject userSetUp);

    void bindClient(String userCode, String deviceType, String deviceId);

    void unbindClient(String userCode, String deviceType, String deviceId);

    List<UserBindInfo> getUserBindInfos(String userCode);
}
