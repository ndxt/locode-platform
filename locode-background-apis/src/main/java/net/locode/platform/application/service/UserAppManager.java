package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import java.util.Set;

public interface UserAppManager {

    JSONObject getUserAppSetUp(String userCode, String appId);

    void saveUserAppSetUp(String userCode, String appId, JSONObject userSetUp);

    Set<String> getUserOptPowers(String userCode, String appId);
}
