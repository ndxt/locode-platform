package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;

import java.util.Date;
import java.util.List;

/**
 * 应用设计文档管理：需求描述、ER 设计、工作区状态、应用地图、测试统计等
 * 设计期大字段内容的统一读写与并发控制。
 * 文档身份为确定性主键 MD5(APPLICATION_ID/MODULE_ID/DOC_TYPE/DOC_NAME)，
 * 同一身份写入即幂等更新；DOC_NAME 可变更，仅作展示用途。
 */
public interface ApplicationDocumentManager {

    /**
     * 读取文档内容（纯文本，如 requirement 的 Markdown），不存在返回 null
     */
    String getDocumentContent(String applicationId, String moduleId, String docType, String docName);

    /**
     * 按 DOC_ID 读取文档内容，不存在返回 null
     */
    String getDocumentContent(String docId);

    /**
     * 按 DOC_ID 读取文档行（权限校验等场景用），不存在返回 null
     */
    ApplicationDocument getDocumentById(String docId);

    /**
     * 读取文档内容并解析为 JSON 对象（tableDesign/workspace/applicationMap/testStats），
     * 不存在或为空返回 null
     */
    JSONObject getDocumentJson(String applicationId, String moduleId, String docType, String docName);

    /**
     * 按 DOC_ID 读取并解析为 JSON 对象，不存在或为空返回 null
     */
    JSONObject getDocumentJson(String docId);

    /**
     * 保存文档内容（系统单例按应用和类型定位，普通文档按唯一名称定位；重名时须使用 DOC_ID）
     *
     * @return 保存后的文档行
     */
    ApplicationDocument saveDocument(String applicationId, String moduleId, String docType,
                                     String docName, String content, String userCode);

    /**
     * 新增文档（普通文档生成独立 UUID，系统单例重复创建时报冲突）
     *
     * @return 创建的文档行
     */
    ApplicationDocument createDocument(String applicationId, String moduleId, String docType,
                                       String docName, String content, String userCode);

    /**
     * 按 DOC_ID 更新文档内容，文档不存在返回 null
     */
    ApplicationDocument updateDocumentByDocId(String docId, String content, String userCode);

    ApplicationDocument updateDocumentInfo(ApplicationDocument document, String userCode);

    /** workspace 事务内按稳定 DOC_ID 保存普通文档，不允许系统单例或自动恢复已删除文档。 */
    ApplicationDocument saveWorkspaceDocument(ApplicationDocument document, String userCode);


    void restoreDocument(String docId);

    void updateTestStatistics(String applicationId, String targetId, JSONObject statistics, String userCode);

    void deleteDocumentPermanently(String docId);

    List<ApplicationDocument> listDeletedDocuments(String applicationId);

    /**
     * 删除文档，不存在则忽略
     */
    void deleteDocument(String applicationId, String moduleId, String docType, String docName);

    /**
     * 按 DOC_ID 删除文档，不存在则忽略
     */
    void deleteDocument(String docId);

    /**
     * 应用下全部文档（不含 DOC_CONTENT 大字段）
     */
    List<ApplicationDocument> listDocumentSummaries(String applicationId);

    /**
     * 应用下文档摘要列表（不含 DOC_CONTENT），可按类型过滤；moduleId 不参与文件组织或筛选
     */
    List<ApplicationDocument> listDocumentSummaries(String applicationId, String moduleId, String docType);

    /**
     * 应用下全部文档（含 DOC_CONTENT，版本导出用）
     */
    List<ApplicationDocument> listApplicationDocuments(String applicationId);

    List<ApplicationDocument> listApplicationDocumentsWithContent(String applicationId);

    /**
     * insert-or-lock-update 并发通道：对确定性主键先 SELECT ... FOR UPDATE，
     * 不存在则 INSERT 空行，撞主键冲突后回退加锁读取。事务内使用。
     *
     * @return 加锁后的文档行（docContent 为当前库内值）
     */
    ApplicationDocument lockDocument(String applicationId, String moduleId, String docType, String docName);

    /**
     * 写回已加锁的文档内容（须与 lockDocument 同事务）
     */
    void updateLockedDocument(ApplicationDocument document, String content,
                              String userCode, Date now);
}
