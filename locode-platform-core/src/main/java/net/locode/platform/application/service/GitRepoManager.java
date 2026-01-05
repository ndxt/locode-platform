package net.locode.platform.application.service;


import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.application.po.ApplicationInfo;

import java.util.List;

public interface GitRepoManager {

    public String createCommit(ApplicationInfo applicationInfo, List<String> filePath, String commitMessage) throws Exception;
    String rollbackToVersion(ApplicationInfo applicationInfo, String commitId) throws Exception;
    String getLocalRepositoryInfo(ApplicationInfo applicationInfo, int count) throws Exception;
    JSONArray getDiff(ApplicationInfo applicationInfo, String commitOldId, String commitNewId) throws Exception;
    String checkRepositoryStatus(ApplicationInfo applicationInfo) throws Exception;

}
