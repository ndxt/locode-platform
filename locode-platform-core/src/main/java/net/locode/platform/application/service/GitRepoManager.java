package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.GitConnectionTestResult;
import net.locode.platform.application.po.ApplicationInfo;

import java.util.Map;
import java.util.concurrent.Callable;

/** 固定完整文件树和完整SHA的Git操作；不提供pull、reset或强制推送。 */
public interface GitRepoManager {
    GitConnectionTestResult testConnection(JSONObject config, String projectIdentity, String configRevision);
    String buildLocalRepoPath(ApplicationInfo applicationInfo);
    String repositoryKey(ApplicationInfo applicationInfo);
    JSONObject getRepositoryStatus(ApplicationInfo applicationInfo, String branch) throws Exception;
    JSONObject getRemoteStatus(ApplicationInfo applicationInfo) throws Exception;
    JSONObject getRemoteTagStatus(ApplicationInfo applicationInfo, String tagName) throws Exception;
    JSONObject previewSync(ApplicationInfo applicationInfo) throws Exception;
    JSONObject synchronizeRef(ApplicationInfo applicationInfo, JSONObject frozenRow) throws Exception;
    JSONObject verifySynchronizedRef(ApplicationInfo applicationInfo, JSONObject frozenRow) throws Exception;
    <T> T withRepositoryLock(ApplicationInfo applicationInfo, Callable<T> work) throws Exception;
    JSONObject createSnapshotCommit(ApplicationInfo applicationInfo, Map<String, byte[]> files,
            String branch, String expectedHead, String operationId, String message) throws Exception;
    JSONArray getCommits(ApplicationInfo applicationInfo, String branch, int count) throws Exception;
    JSONObject getObjectHistory(ApplicationInfo applicationInfo, String branch, String kind, String sourceId,
            int count) throws Exception;
    Map<String, byte[]> readCommit(ApplicationInfo applicationInfo, String commitId) throws Exception;
    Map<String, byte[]> readDevelopmentCommit(ApplicationInfo applicationInfo, String commitId) throws Exception;
    JSONArray getDiff(ApplicationInfo applicationInfo, String commitOldId, String commitNewId) throws Exception;
    JSONObject pushBranch(ApplicationInfo applicationInfo, String branch, String commitId,
            String expectedRemoteHead) throws Exception;
    JSONObject createAnnotatedTag(ApplicationInfo applicationInfo, String tagName, String commitId,
            String operationId, String note) throws Exception;
    JSONObject readTag(ApplicationInfo applicationInfo, String tagName) throws Exception;
    JSONObject pushTag(ApplicationInfo applicationInfo, String tagName, String tagObjectId, String commitId) throws Exception;
}
