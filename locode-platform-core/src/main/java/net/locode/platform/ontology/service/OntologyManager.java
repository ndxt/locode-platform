package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.ontology.po.OntologyDefine;

import java.util.List;

/**
 * 本体管理：草稿读写（经 OntologyDraftStore 走设计文档表）、乐观并发检查、
 * 状态迁移、发布快照与声明索引重建。正文规则由前端共享模块执行。
 */
public interface OntologyManager {

    /**
     * 合并读取模块本体草稿（默认文档 + 全部组文档），不存在返回 null
     */
    JSONObject getMergedDraft(String applicationId, String moduleId);

    JSONObject getDraftRevisions(String applicationId, String moduleId);

    JSONObject stageDraft(String applicationId, String moduleId, JSONObject expectedRevisions, JSONObject expectedDefinition);

    JSONObject approveDraft(String applicationId, String moduleId, String reviewId,
                            String contentHash, String comment);

    JSONObject getGenerationContext(String applicationId, String moduleId);

    /**
     * 保存草稿（乐观并发：baseVersion 不等于当前草稿版本号时报 ONT-VER-301 冲突）。
     * groupId 为空保存顶层默认文档，否则保存对应分组文档。
     *
     * @return 保存后的文档行
     */
    ApplicationDocument saveDraft(String applicationId, String moduleId, String groupId,
                                  JSONObject definition, long baseVersion, String userCode);

    /**
     * 发布本体：合并草稿 → 快照进 F_ONTOLOGY_DEFINE（版本递增、不可变）→ 重建三张索引表。
     * 同事务完成，失败不产生半状态。
     *
     * @return 新发布版本行
     */
    OntologyDefine publishOntology(String applicationId, String moduleId, String userCode);

    /**
     * 最新已发布版本，不存在返回 null
     */
    OntologyDefine getLatestPublished(String ontologyId);

    /**
     * 发布版本列表（新版本在前）
     */
    List<OntologyDefine> listVersions(String ontologyId);

    /**
     * 模块范围内每个本体的最新已发布版本。
     */
    List<OntologyDefine> listLatestPublishedByScope(String applicationId, String moduleId);
}
