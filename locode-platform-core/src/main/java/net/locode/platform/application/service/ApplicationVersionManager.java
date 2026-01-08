package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;

public interface ApplicationVersionManager {

    /**
     * 从开发环境（草稿）创建版本
     * 将应用的所有开发数据导出为JSON文件并提交到Git本地仓库
     *
     * @param appId 应用ID
     * @param versionLabel 版本标签
     * @param noteInfo 备注信息
     * @param optUser 操作人
     * @return 创建的版本信息
     */
    JSONObject createVersionFromDraft(String appId, String versionLabel, String noteInfo, String optUser);
}
