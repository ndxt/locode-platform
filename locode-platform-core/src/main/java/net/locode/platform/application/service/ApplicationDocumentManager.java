package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;

import java.util.Date;
import java.util.List;

/**
 * 应用设计文档管理：需求描述、ER 设计、工作区状态、应用地图等
 * 设计期大字段内容的统一读写与并发控制。
 * 普通文档使用稳定 UUID，系统单例使用应用级确定性主键；名称与目录不参与身份。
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
     * 读取文档内容并解析为 JSON 对象（tableDesign/workspace），
     * 不存在或为空返回 null
     */
    JSONObject getDocumentJson(String applicationId, String moduleId, String docType, String docName);

    /**
     * 按 DOC_ID 读取并解析为 JSON 对象，不存在或为空返回 null
     */
    JSONObject getDocumentJson(String docId);

    /** 保存系统单例；普通文件只能通过 workspace 保存。 */
    ApplicationDocument saveSingletonDocument(String applicationId, String docType, String content, String userCode);

    /** workspace 事务内按稳定 DOC_ID 保存普通文档，不允许系统单例或自动恢复已删除文档。 */
    ApplicationDocument saveWorkspaceDocument(ApplicationDocument document, String userCode);

    /** 已证明模板导入在VERSION作用域保存原生文档；保留身份与回收保护，不调用编辑/评审入口。 */
    ApplicationDocument saveImportedDocument(ApplicationDocument document, String userCode);
    /** CONTENT-stage table design import with real source guards and owned module projection. */
    ApplicationDocument savePreparedDesignDocument(ApplicationDocument document, String userCode);


    void restoreDocument(String docId);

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

    /** 工作区文件原生模块归属（仅 DOC_ID、MODULE_ID，不含正文）。 */
    List<ApplicationDocument> listDocumentModuleMetadata(String applicationId);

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
     * 应用下某类型的全部非回收文档正文；键为 DOC_ID，moduleId 不参与筛选。
     */
    java.util.Map<String, JSONObject> listDocumentJsons(String applicationId, String moduleId, String docType);

    /**
     * insert-or-lock-update 并发通道：对确定性主键先 SELECT ... FOR UPDATE，
     * 不存在则 INSERT 空行，撞主键冲突后回退加锁读取。事务内使用。
     *
     * @return 加锁后的文档行（docContent 为当前库内值）
     */
    ApplicationDocument lockDocument(String applicationId, String moduleId, String docType, String docName);

    /** Lock an existing singleton for a consistent read; never creates an absent document. */
    ApplicationDocument lockExistingDocument(String applicationId, String docType);

    /**
     * 写回已加锁的文档内容（须与 lockDocument 同事务）
     */
    void updateLockedDocument(ApplicationDocument document, String content,
                              String userCode, Date now);
}
