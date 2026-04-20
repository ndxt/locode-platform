package net.locode.platform.application.service;

import net.locode.platform.application.vo.GitObjectVersion;

import java.util.List;

/**
 * 基于Git的对象版本管理服务
 * 替代 HistoryVersion 数据库表，以 Git 作为版本历史的唯一来源
 */
public interface GitVersionService {

    /**
     * 获取对象的版本历史列表（不含 content 字段）
     * @param query 查询条件，需要：applicationId, objectType, objectId, moduleId（可选）
     * @param maxCount 最大返回数量，<=0 时默认50
     */
    List<GitObjectVersion> getObjectHistory(GitObjectVersion query, int maxCount) throws Exception;

    /**
     * 获取对象在指定版本的完整内容（含 content 字段）
     * @param query 查询条件，需要：applicationId, objectType, objectId, moduleId（可选）, commitId
     */
    GitObjectVersion getObjectContentAtVersion(GitObjectVersion query) throws Exception;

    /**
     * 对比对象在两个版本之间的差异（unified diff 格式）
     * @param query 查询条件，需要：applicationId, objectType, objectId, moduleId（可选）
     * @param commitId1 旧版本 commit SHA
     * @param commitId2 新版本 commit SHA
     */
    String diffObjectVersions(GitObjectVersion query, String commitId1, String commitId2) throws Exception;

    /**
     * 将对象回滚到指定版本（前进式回滚，创建新提交）
     * @param query 查询条件，需要：applicationId, objectType, objectId, moduleId（可选）, commitId, versionMemo（可选）
     * @return 新提交的 GitObjectVersion（含 commitId, createTime, creator）
     */
    GitObjectVersion rollbackObjectToVersion(GitObjectVersion query) throws Exception;

    /**
     * 将对象当前内容提交到 Git（手动保存版本）
     * @param query 查询条件，需要：applicationId, objectType, objectId, moduleId（可选）, versionMemo
     * @return 新提交的 GitObjectVersion（含 commitId, createTime）
     */
    GitObjectVersion commitObjectVersion(GitObjectVersion query) throws Exception;
}
