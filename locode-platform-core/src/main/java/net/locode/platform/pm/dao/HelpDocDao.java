package net.locode.platform.pm.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.pm.po.HelpDoc;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("helpDocDao")
public class HelpDocDao extends BaseDaoImpl<HelpDoc, String> {

    public void saveHelpDoc(HelpDoc helpDoc) {
        super.saveNewObject(helpDoc);
    }

    public void updateHelpDoc(HelpDoc helpDoc) {
        super.updateObject(new String[]{"docTitle", "openEdit",
                        "lastUpdator", "lastUpdateTime"},
                helpDoc);
    }

    public void updateHelpDocContent(String docId, String docFile) {
        HelpDoc helpDoc = super.getObjectById(docId);
        if(helpDoc == null) return;
        helpDoc.setDocFile(docFile);
        super.updateObject(new String[]{"docFile"}, helpDoc);
    }

    public void deleteHelpDoc(String docId) {
        super.deleteObjectById(docId);
    }

    public HelpDoc getHelpDoc(String docId) {
        return super.getObjectById(docId);
    }

    public String getHelpDocFile(String docId) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select doc_file from f_help_doc where doc_id = ?",
                new Object[]{docId}));
    }
    public List<HelpDoc> listHelpDocsByApplication(String applicationId) {
        return super.listObjectsByProperties(
            CollectionsOpt.createHashMap("applicationId", applicationId)
        );
    }

    public int countChildrenDocs(String applicationId, String parentDocId) {
        if(StringUtils.isBlank(parentDocId)){
            return NumberBaseOpt.castObjectToInteger(
                    DatabaseOptUtils.getScalarObjectQuery(this,
                            "select count(*) as docSum from f_help_doc " +
                                    "where APPLICATION_ID = ? and PARENT_DOC_ID is null",
                            new Object[]{applicationId}), 0);
        }else{
            return NumberBaseOpt.castObjectToInteger(
                    DatabaseOptUtils.getScalarObjectQuery(this,
                            "select count(*) as docSum from f_help_doc " +
                                    "where PARENT_DOC_ID = ?", new Object[]{parentDocId}), 0);

        }
    }

    public void updateDocOrder(String docId, Integer newOrder) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_help_doc set doc_order = ? where doc_id = ?",
                new Object[]{newOrder, docId});
    }

    public void moveDocsOrder(String applicationId, String parentDocId, Integer startOrder, Integer endOrder) {
       if(startOrder < endOrder){
           if(StringUtils.isBlank(parentDocId)) {
               DatabaseOptUtils.doExecuteSql(this,
                       "update f_help_doc set doc_order = doc_order -1 " +
                                " where APPLICATION_ID = ? and PARENT_DOC_ID is null and doc_order > ? and doc_order <= ?",
                       new Object[]{applicationId, startOrder, endOrder});
           }else{
               DatabaseOptUtils.doExecuteSql(this,
                       "update f_help_doc set doc_order = doc_order -1 " +
                                " where PARENT_DOC_ID = ? and doc_order > ? and doc_order <= ?",
                       new Object[]{parentDocId, startOrder, endOrder});
           }
       } else if(startOrder > endOrder){
           if(StringUtils.isBlank(parentDocId)) {
               DatabaseOptUtils.doExecuteSql(this,
                       "update f_help_doc set doc_order = doc_order +1 " +
                                " where APPLICATION_ID = ? and PARENT_DOC_ID is null and doc_order >= ? and doc_order < ?",
                       new Object[]{applicationId, endOrder, startOrder});
           }else{
               DatabaseOptUtils.doExecuteSql(this,
                       "update f_help_doc set doc_order = doc_order +1 "+
                                " where PARENT_DOC_ID = ? and doc_order >= ? and doc_order < ?",
                       new Object[]{parentDocId, endOrder, startOrder});
           }
       }
    }

    public void updateDocParent(String docId, String newParentDocId, Integer docOrder) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_help_doc set PARENT_DOC_ID = ?, doc_order = ? where doc_id = ?",
                new Object[]{newParentDocId, docOrder, docId});
    }
}
