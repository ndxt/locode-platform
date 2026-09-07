package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.system.po.UserInfo;

import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * 应用设计文档管理：需求描述、ER 设计、工作区状态、应用地图、测试统计等
 * 设计期大字段内容的统一读写与并发控制。
 */
public interface ApplicationDocumentManager {

    /**
     * 读取文档内容（纯文本，如 requirement 的 Markdown），不存在返回 null
     */
    String getDocumentContent(String applicationId, String moduleId, String docType);

    /**
     * 读取文档内容并解析为 JSON 对象（tableDesign/workspace/applicationMap/testStats），
     * 不存在或为空返回 null
     */
    JSONObject getDocumentJson(String applicationId, String moduleId, String docType);

    /**
     * 保存单例文档内容（不存在则创建，存在则更新内容与摘要）
     */
    void saveDocument(String applicationId, String moduleId, String docType,
                      String content, UserInfo currentUser);

    /**
     * 删除单例文档，不存在则忽略
     */
    void deleteDocument(String applicationId, String moduleId, String docType);

    /**
     * 删除模块的全部设计文档（模块删除级联用）
     */
    void deleteModuleDocuments(String moduleId);

    /**
     * 应用下全部文档（不含 DOC_CONTENT 大字段）
     */
    List<ApplicationDocument> listDocumentSummaries(String applicationId);

    /**
     * 应用下各模块的需求文档摘要：moduleId → docSummary
     */
    Map<String, String> mapModuleRequirementSummaries(String applicationId);

    /**
     * insert-or-lock-update 并发通道：对确定性主键先 SELECT ... FOR UPDATE，
     * 不存在则 INSERT 空行，撞主键冲突后回退加锁读取。事务内使用。
     *
     * @return 加锁后的文档行（docContent 为当前库内值）
     */
    ApplicationDocument lockDocument(String applicationId, String moduleId, String docType);

    /**
     * 写回已加锁的文档内容（须与 lockDocument 同事务）
     */
    void updateLockedDocument(ApplicationDocument document, String content,
                              UserInfo currentUser, Date now);
}
