package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationVersion;

public interface ApplicationVersionManager {

    /**
     * 从开发环境（草稿）创建版本
     * 将应用的所有开发数据导出为JSON文件并提交到Git本地仓库
     * @param appVersion 版本信息对象
     * @return 创建的版本信息
     */
    JSONObject createVersionFromDraft(ApplicationVersion appVersion);

    /**
     * 从运行环境（正式）创建最新版本
     * 将应用的所有开发数据导出为JSON文件并提交到Git本地仓库
     * @param appVersion 版本信息对象
     * @return 创建的版本信息
     */
    JSONObject  createVersionFromPublished(ApplicationVersion appVersion);
}
