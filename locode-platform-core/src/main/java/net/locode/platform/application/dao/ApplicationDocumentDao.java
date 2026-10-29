package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.application.po.ApplicationDocument;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("applicationDocumentDao")
public class ApplicationDocumentDao extends BaseDaoImpl<ApplicationDocument, String> {

    public ApplicationDocument getDocumentById(String docId) {
        return this.getObjectById(docId);
    }

    /**
     * 加行锁读取文档（SELECT ... FOR UPDATE），事务内使用
     */
    public ApplicationDocument getDocumentForUpdate(String docId) {
        List<ApplicationDocument> docs = listObjectsBySql(
                "select * from F_APPLICATION_DOCUMENT where DOC_ID = ? for update",
                new Object[]{docId});
        return docs == null || docs.isEmpty() ? null : docs.get(0);
    }

    public List<ApplicationDocument> listDocumentsByApplication(String applicationId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("applicationId", applicationId));
    }

    /** 工作区原生归属投影，不读取 DOC_CONTENT。 */
    public List<ApplicationDocument> listModuleMetadataByApplication(String applicationId) {
        return listObjectsBySql(
                "select DOC_ID, MODULE_ID from F_APPLICATION_DOCUMENT where APPLICATION_ID = ? "
                        + "and DOC_TYPE <> 'workspace' and coalesce(IS_DELETED, 'F') = 'F'",
                new Object[]{applicationId});
    }

    /**
     * 按应用与类型列出文档元数据（不含正文）
     */
    public List<ApplicationDocument> listDocuments(String applicationId, String moduleId, String docType) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("applicationId", applicationId, "docType", docType));
    }

    /** 完整正文读取；docType 为空时读取应用全部文档，用于离线导出等批量内容处理。 */
    public List<ApplicationDocument> listDocumentsWithContent(String applicationId, String docType) {
        return docType == null
            ? listObjectsBySql("select * from F_APPLICATION_DOCUMENT where APPLICATION_ID = ?", new Object[]{applicationId})
            : listObjectsBySql("select * from F_APPLICATION_DOCUMENT where APPLICATION_ID = ? and DOC_TYPE = ?", new Object[]{applicationId, docType});
    }

    /** Explicit shared-table removal only: retained sources may outlive a resource binding. */
    public List<ApplicationDocument> listActiveTableDesignsByTenant(String topUnit) {
        return listObjectsBySql("select d.* from F_APPLICATION_DOCUMENT d join F_APPLICATION_INFO a "
                        + "on a.APPLICATION_ID=d.APPLICATION_ID where a.TOP_UNIT=? and d.DOC_TYPE='tableDesign' "
                        + "and coalesce(d.IS_DELETED, 'F')='F' order by d.APPLICATION_ID,d.DOC_ID",
                new Object[]{topUnit});
    }

    public void saveDocument(ApplicationDocument document) {
        super.saveNewObject(document);
    }

    public void updateDocumentContent(ApplicationDocument document) {
        super.updateObject(new String[]{
                "docName", "docSummary", "docContent", "lastUpdator", "lastUpdateTime", "deleted", "creator", "createTime"
        }, document);
    }

    public void deleteDocument(String docId) {
        super.deleteObjectById(docId);
    }

}
