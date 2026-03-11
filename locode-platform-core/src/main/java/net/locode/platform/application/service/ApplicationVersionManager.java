package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationVersion;

import java.util.List;
import java.util.Map;

public interface ApplicationVersionManager {

    /**
     * 从开发环境（草稿）创建版本
     * 将应用的所有开发数据导出为JSON文件并提交到Git本地仓库
     * @param appVersion 版本信息对象
     * @return 创建的版本信息
     */
    JSONObject createVersionFromDraft(ApplicationVersion appVersion) throws Exception;

    /**
     * 从运行环境（正式）创建最新版本
     * 将应用的所有开发数据导出为JSON文件并提交到Git本地仓库
     * @param appVersion 版本信息对象
     * @return 创建的版本信息
     */
    JSONObject  createVersionFromPublished(ApplicationVersion appVersion) throws Exception;

    /**
     * 获取应用版本列表
     * @param applicationId 应用ID
     * @param pageDesc 分页信息
     * @param filterParams 过滤参数
     * @return 版本列表
     */
    List<ApplicationVersion> listVersions(String applicationId, PageDesc pageDesc, Map<String, Object> filterParams);

    /**
     * Git同步 - 将本地Git仓库的更改推送到远程仓库
     * @param applicationId 应用ID
     * @param optUser 操作用户
     * @return 同步结果
     */
    JSONObject gitSync(String applicationId, String optUser);

    /**
     * 从Git拉取版本 - 从远程Git仓库拉取最新版本到本地并创建版本记录
     * @param appVersion 版本信息对象
     * @return 拉取结果
     */
    JSONObject pullVersionFromGit(ApplicationVersion appVersion);

    /**
     * 导入版本到开发环境 - 从指定版本导入数据到开发环境（草稿）
     * @param applicationId 应用ID
     * @param versionId 版本ID
     * @param resourceMapping 资源新老对应的JSONArray，格式：[{"oldResourceId":"xxx","newResourceId":"yyy"}]
     * @param optUser 操作用户
     */
    void importVersionToDraft(String applicationId, String versionId, JSONArray resourceMapping, String optUser);

    /**
     * 导入版本到运行环境 - 从指定版本导入数据到运行环境（发布）
     * @param applicationId 应用ID
     * @param versionId 版本ID
     * @param optUser 操作用户
     */
    void importVersionToPublished(String applicationId, String versionId, String optUser);

    /**
     * 下载版本 - 创建版本的备份文件并返回下载路径
     * @param version 版本ID
     * @return ZIP文件路径
     */
    String downloadVersion(ApplicationVersion version);

    /**
     * 上传版本 - 上传ZIP包并导入到本地Git仓库
     * @param applicationId 应用ID
     * @param zipFilePath ZIP文件路径
     * @param versionLabel 版本标签
     * @param noteInfo 备注信息
     * @param optUser 操作用户
     * @return 上传结果
     */
    JSONObject uploadVersion(String applicationId, String zipFilePath, String versionLabel, String noteInfo, String optUser);

    ApplicationVersion getApplicationVersion(String versionId);
    /**
     * 删除版本 - 删除版本记录和备份文件
     * @param version 版本ID
     * @param optUser 操作用户
     */
    void deleteVersion(ApplicationVersion version, String optUser);
}
