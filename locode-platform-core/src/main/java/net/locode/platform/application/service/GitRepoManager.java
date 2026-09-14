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
    JSONObject createVersionCommit(ApplicationInfo applicationInfo, java.nio.file.Path sourceRoot, String commitMessage) throws Exception;

    JSONObject createCommit(ApplicationInfo applicationInfo, List<String> filePath, String commitMessage) throws Exception;

    /**
     * 推送到远程仓库（分离的远程操作）
     * @param applicationInfo 应用信息
     * @param forcePush 是否强制推送（以本地为准，不拉取远程）
     * @return 推送结果
     */
    String pushToRemote(ApplicationInfo applicationInfo, boolean forcePush) throws Exception;

    /**
     * 推送到远程仓库（分离的远程操作）
     * 默认非强制推送，会先拉取远程更改
     * @return 推送结果
     */
    default String pushToRemote(ApplicationInfo applicationInfo) throws Exception {
        return pushToRemote(applicationInfo, false);
    }

    /**
     * 回滚到指定版本
     */
    String rollbackToVersion(ApplicationInfo applicationInfo, String commitId) throws Exception;

    /**
     * 获取本地仓库的提交记录
     * @param applicationInfo 应用信息
     * @param count 获取的记录数量
     * @return 提交记录数组，每个记录包含 commitId、message、author、time 等字段
     */
    JSONArray getLocalRepositoryInfo(ApplicationInfo applicationInfo, int count) throws Exception;

    /**
     * 获取文件差异
     */
    JSONArray getDiff(ApplicationInfo applicationInfo, String commitOldId, String commitNewId) throws Exception;

    /**
     * 检查仓库状态
     */
    String checkRepositoryStatus(ApplicationInfo applicationInfo) throws Exception;

    /**
     * 从远程仓库拉取最新版本到本地
     * @param applicationInfo 应用信息
     * @return 拉取结果
     */
    String pull(ApplicationInfo applicationInfo) throws Exception;

    /**
     * 克隆本地仓库为ZIP文件
     * @param applicationInfo 应用信息
     * @return ZIP文件路径
     */
    String cloneLocalRepository(ApplicationInfo applicationInfo) throws Exception;

    /**
     * 将指定提交的完整文件树导出到空目录，不改变仓库状态
     * @param applicationInfo 应用信息
     * @param commitId 提交ID
     * @throws Exception 异常
     */
    void exportCommit(ApplicationInfo applicationInfo, String commitId, java.nio.file.Path destination) throws Exception;

    /**
     * 构建本地仓库路径
     * @param applicationInfo 应用信息
     * @return 本地仓库路径
     */
    String buildLocalRepoPath(ApplicationInfo applicationInfo);



    /**
     * 获取指定提交中某个文件的内容（git show commitId:filePath）
     * 文件在该提交中不存在时返回 null
     * @param applicationInfo 应用信息
     * @param commitId commit SHA（支持短SHA）
     * @param filePath 文件路径（相对于仓库根目录）
     * @return 文件内容字符串，不存在时返回 null
     */
    String getFileContentAtCommit(ApplicationInfo applicationInfo, String commitId, String filePath) throws Exception;





}
