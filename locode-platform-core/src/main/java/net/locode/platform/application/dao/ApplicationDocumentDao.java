package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.application.po.ApplicationDocument;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("applicationDocumentDao")
public class ApplicationDocumentDao extends BaseDaoImpl<ApplicationDocument, String> {

    /** Serialize document-set mutations, including insertion of a previously absent group. */
    public void lockModule(String moduleId) {
        DatabaseOptUtils.getScalarObjectQuery(this,
                "select MODULE_ID from F_MODULE_INFO where MODULE_ID = ? for update",
                new Object[]{moduleId});
    }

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
        return this.listObjectsByProperties(
                CollectionsOpt.createHashMap("applicationId", applicationId));
    }

    /**
     * 按模块与类型列出文档（含内容）
     */
    public List<ApplicationDocument> listDocuments(String applicationId, String moduleId, String docType) {
        if (ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(docType)
                && !org.springframework.transaction.support.TransactionSynchronizationManager.isCurrentTransactionReadOnly()) {
            return listObjectsBySql("select * from F_APPLICATION_DOCUMENT where APPLICATION_ID = ? "
                            + "and MODULE_ID = ? and DOC_TYPE = ? order by DOC_ID for update",
                    new Object[]{applicationId, moduleId, docType});
        }
        return this.listObjectsByProperties(CollectionsOpt.createHashMap(
                "applicationId", applicationId, "moduleId", moduleId, "docType", docType));
    }

    public void saveDocument(ApplicationDocument document) {
        super.saveNewObject(document);
    }

    public void updateDocumentContent(ApplicationDocument document) {
        super.updateObject(new String[]{
                "docName", "docSummary", "docContent", "lastUpdator", "lastUpdateTime"
        }, document);
    }

    public void deleteDocument(String docId) {
        super.deleteObjectById(docId);
    }

    /**
     * 删除模块的全部设计文档（模块删除级联用）；应用级文档（MODULE_ID = APPLICATION_ID）不受影响
     */
    public void deleteDocumentsByModule(String moduleId) {
        DatabaseOptUtils.doExecuteSql(this,
                "delete from F_APPLICATION_DOCUMENT where MODULE_ID = ? and MODULE_ID <> APPLICATION_ID",
                new Object[]{moduleId});
    }
}
