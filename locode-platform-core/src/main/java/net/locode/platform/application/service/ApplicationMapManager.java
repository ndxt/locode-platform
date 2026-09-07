package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserInfo;

/**
 * 应用地图管理：草稿保存与基线确认，存储于应用级 applicationMap 设计文档
 */
public interface ApplicationMapManager {

    /**
     * 读取应用地图（草稿 + 基线），不存在返回空草稿结构
     */
    JSONObject getApplicationMap(String applicationId);

    /**
     * 保存应用地图草稿（乐观 revision 锁）
     */
    JSONObject updateApplicationMap(String applicationId, JSONObject requestJson, UserInfo currentUser);

    /**
     * 将当前草稿确认为基线（乐观 revision 锁）
     */
    JSONObject confirmApplicationMapBaseline(String applicationId, JSONObject requestJson, UserInfo currentUser);
}
