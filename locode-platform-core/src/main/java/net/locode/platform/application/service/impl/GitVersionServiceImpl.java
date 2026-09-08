package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ExchangeManager;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.service.GitVersionService;
import net.locode.platform.application.vo.GitObjectVersion;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

@Service
public class GitVersionServiceImpl implements GitVersionService {

    @Autowired
    private GitRepoManager gitRepoManager;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private PageDraftDao pageDraftDao;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private FlowInfoDao flowInfoDao;

    @Autowired
    private ExchangeManager exchangeManager;

    @Autowired
    private ApplicationDocumentManager applicationDocumentManager;

    @Override
    public List<GitObjectVersion> getObjectHistory(GitObjectVersion query, int maxCount) throws Exception {
        resolveModuleId(query);
        String filePath = query.resolveFilePath();
        query.setFilePath(filePath);

        ApplicationInfo app = getApplicationInfo(query.getApplicationId());
        JSONArray commits = gitRepoManager.getFileHistory(app, filePath, maxCount);
        return toVersionList(commits, query);
    }

    @Override
    public GitObjectVersion getObjectContentAtVersion(GitObjectVersion query) throws Exception {
        resolveModuleId(query);
        String filePath = query.resolveFilePath();
        query.setFilePath(filePath);

        if (StringUtils.isBlank(query.getCommitId())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.data_invalid"));
        }

        ApplicationInfo app = getApplicationInfo(query.getApplicationId());
        String content = gitRepoManager.getFileContentAtCommit(app, query.getCommitId(), filePath);
        if (content == null) {
            throw new ObjectException(I18nSupport.getMessage("error.git.file_not_in_commit",
                    query.getCommitId(), filePath));
        }

        GitObjectVersion result = copyQueryFields(query);
        result.setContent(content);
        return result;
    }

    @Override
    public String diffObjectVersions(GitObjectVersion query, String commitId1, String commitId2) throws Exception {
        resolveModuleId(query);
        String filePath = query.resolveFilePath();
        query.setFilePath(filePath);

        ApplicationInfo app = getApplicationInfo(query.getApplicationId());
        return gitRepoManager.getFileDiff(app, commitId1, commitId2, filePath);
    }

    @Override
    public GitObjectVersion rollbackObjectToVersion(GitObjectVersion query) throws Exception {
        resolveModuleId(query);
        String filePath = query.resolveFilePath();
        query.setFilePath(filePath);

        if (StringUtils.isBlank(query.getCommitId())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.data_invalid"));
        }

        ApplicationInfo app = getApplicationInfo(query.getApplicationId());
        String commitMessage = StringUtils.isBlank(query.getVersionMemo())
                ? "Rollback " + filePath + " to " + query.getCommitId().substring(0, Math.min(7, query.getCommitId().length()))
                : query.getVersionMemo();
        if (StringUtils.isNotBlank(query.getCreator())) {
            commitMessage = "[" + query.getCreator() + "] " + commitMessage;
        }

        JSONObject rollbackResult = gitRepoManager.rollbackFile(app, query.getCommitId(), filePath, commitMessage);

        GitObjectVersion result = copyQueryFields(query);
        result.setCommitId(rollbackResult.getString("newCommitId"));
        result.setShortCommitId(rollbackResult.getString("shortCommitId"));
        result.setVersionMemo(rollbackResult.getString("message"));
        result.setCreateTime(rollbackResult.getDate("time"));
        result.setFilePath(filePath);
        return result;
    }

    @Override
    public GitObjectVersion commitObjectVersion(GitObjectVersion query) throws Exception {
        resolveModuleId(query);
        String filePath = query.resolveFilePath();
        query.setFilePath(filePath);

        ApplicationInfo app = getApplicationInfo(query.getApplicationId());

        // 从数据库读取对象当前内容，写入 Git 工作目录
        String content = exportObjectContent(query);
        if (content == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.data_not_found"));
        }

        String localRepoPath = gitRepoManager.buildLocalRepoPath(app);
        java.nio.file.Path absPath = java.nio.file.Paths.get(localRepoPath, filePath);
        java.nio.file.Files.createDirectories(absPath.getParent());
        java.nio.file.Files.writeString(absPath, content, java.nio.charset.StandardCharsets.UTF_8);

        // 通过 createCommit 提交
        String commitMessage = StringUtils.isBlank(query.getVersionMemo())
                ? "Save " + filePath
                : query.getVersionMemo();
        if (StringUtils.isNotBlank(query.getCreator())) {
            commitMessage = "[" + query.getCreator() + "] " + commitMessage;
        }

        JSONObject commitResult = gitRepoManager.createCommit(app, List.of(filePath), commitMessage);

        GitObjectVersion result = copyQueryFields(query);
        result.setCommitId(commitResult.getString("commitId"));
        result.setShortCommitId(commitResult.getString("shortCommitId"));
        result.setVersionMemo(commitMessage);
        result.setCreateTime(commitResult.getDate("time"));
        result.setFilePath(filePath);
        return result;
    }

    // ===== 私有辅助方法 =====

    /**
     * 补全 query 中缺失的 moduleId（查数据库）
     */
    private void resolveModuleId(GitObjectVersion query) {
        if (StringUtils.isNotBlank(query.getModuleId())) return;
        if ("D".equals(query.getObjectType()) || "T".equals(query.getObjectType())) return;

        String moduleId = switch (query.getObjectType()) {
            case "P" -> {
                var page = pageDraftDao.getObjectById(query.getObjectId());
                if (page == null) throw new ObjectException(I18nSupport.getMessage("error.604.data_not_found"));
                yield page.getModuleId();
            }
            case "I" -> {
                var api = optApiDraftDao.getObjectById(query.getObjectId());
                if (api == null) throw new ObjectException(I18nSupport.getMessage("error.604.data_not_found"));
                yield api.getModuleId();
            }
            case "W" -> {
                FlowInfo flow = flowInfoDao.getFlowDefineById(query.getObjectId(), 0);
                if (flow == null) throw new ObjectException(I18nSupport.getMessage("error.604.data_not_found"));
                yield flow.getModuleId();
            }
            default -> throw new IllegalArgumentException("不支持的对象类型: " + query.getObjectType());
        };
        query.setModuleId(moduleId);
    }

    private ApplicationInfo getApplicationInfo(String applicationId) {
        ApplicationInfo app = applicationInfoDao.getObjectById(applicationId);
        if (app == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found"));
        }
        return app;
    }

    private List<GitObjectVersion> toVersionList(JSONArray commits, GitObjectVersion query) {
        List<GitObjectVersion> list = new ArrayList<>();
        if (commits == null) return list;
        for (Object item : commits) {
            if (!(item instanceof JSONObject obj)) continue;
            GitObjectVersion v = copyQueryFields(query);
            v.setCommitId(obj.getString("commitId"));
            v.setShortCommitId(obj.getString("shortCommitId"));
            v.setVersionMemo(obj.getString("message"));
            v.setCreator(obj.getString("author"));
            v.setCreateTime(obj.getDate("time"));
            list.add(v);
        }
        return list;
    }

    private GitObjectVersion copyQueryFields(GitObjectVersion query) {
        GitObjectVersion v = new GitObjectVersion();
        v.setApplicationId(query.getApplicationId());
        v.setModuleId(query.getModuleId());
        v.setObjectType(query.getObjectType());
        v.setObjectId(query.getObjectId());
        v.setFilePath(query.getFilePath());
        v.setTopUnit(query.getTopUnit());
        return v;
    }

    /**
     * 从数据库导出对象当前内容为 JSON 字符串
     */
    private String exportObjectContent(GitObjectVersion query) {
        String moduleId = StringUtils.isNotBlank(query.getModuleId()) ? query.getModuleId() : query.getObjectId();
        JSONArray arr = switch (query.getObjectType()) {
            case "P" -> exchangeManager.exportPageDraftsByModule(moduleId);
            case "I" -> exchangeManager.exportOptApiDraftsByModule(moduleId);
            case "W" -> exchangeManager.exportFlowDrafts(moduleId);
            default -> null;
        };
        if (arr == null) {
            // D / T 类型从模块信息获取
            return exportModuleLevelContent(query, moduleId);
        }
        // 找到对应 objectId 的那条记录
        String idField = switch (query.getObjectType()) {
            case "P" -> "pageId";
            case "I" -> "optApiId";
            case "W" -> "flowCode";
            default -> null;
        };
        for (Object item : arr) {
            if (item instanceof JSONObject obj && query.getObjectId().equals(obj.getString(idField))) {
                return obj.toJSONString();
            }
        }
        return null;
    }

    /**
     * D/T 类型从设计文档表取当前内容（D=模块需求文档，T=模块表结构设计）
     */
    private String exportModuleLevelContent(GitObjectVersion query, String moduleId) {
        String docType = switch (query.getObjectType()) {
            case "D" -> ApplicationDocument.DOC_TYPE_REQUIREMENT;
            case "T" -> ApplicationDocument.DOC_TYPE_TABLE_DESIGN;
            default -> null;
        };
        if (docType == null) {
            return null;
        }
        return applicationDocumentManager.getDocumentContent(
                query.getApplicationId(), moduleId, docType, null);
    }
}
