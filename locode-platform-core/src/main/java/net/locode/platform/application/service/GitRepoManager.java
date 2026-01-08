package net.locode.platform.application.service;


import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationInfo;

import java.util.List;

/**
 * Git仓库管理服务接口
 * 提供本地和远程Git操作的统一接口
 */
public interface GitRepoManager {

    /**
     * 创建本地提交（仅本地操作）
     * @return 提交结果，包含 commitId、message 等信息
     */
    JSONObject createCommit(ApplicationInfo applicationInfo, List<String> filePath, String commitMessage) throws Exception;

    /**
     * 推送到远程仓库（分离的远程操作）
     * @return 推送结果
     */
    String pushToRemote(ApplicationInfo applicationInfo) throws Exception;

    /**
     * 回滚到指定版本
     */
    String rollbackToVersion(ApplicationInfo applicationInfo, String commitId) throws Exception;

    /**
     * 获取本地仓库信息
     */
    String getLocalRepositoryInfo(ApplicationInfo applicationInfo, int count) throws Exception;

    /**
     * 获取文件差异
     */
    JSONArray getDiff(ApplicationInfo applicationInfo, String commitOldId, String commitNewId) throws Exception;

    /**
     * 检查仓库状态
     */
    String checkRepositoryStatus(ApplicationInfo applicationInfo) throws Exception;

}
