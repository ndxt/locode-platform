package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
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

    public ApplicationDocument getDocument(String applicationId, String moduleId, String docType, String docName) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
                "applicationId", applicationId, "moduleId", moduleId, "docType", docType,
                "docName", docName));
    }

    public List<ApplicationDocument> listDocumentsByApplication(String applicationId) {
        return this.listObjectsByProperties(
                CollectionsOpt.createHashMap("applicationId", applicationId));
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
