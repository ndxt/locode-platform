package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.common.TreeNode;
import net.locode.platform.pm.dao.HelpDocDao;
import net.locode.platform.pm.po.HelpDoc;
import net.locode.platform.pm.service.HelpDocManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class HelpDocManagerImpl implements HelpDocManager {

    @Autowired
    private HelpDocDao helpDocDao;

    @Override
    public JSONArray getDocTree(String applicationId) {
        List<HelpDoc> docs = helpDocDao.listHelpDocsByApplication(applicationId);
        if (docs == null || docs.isEmpty()) {
            return new JSONArray();
        }
        List<TreeNode<HelpDoc>> docTree =
                CollectionsOpt.storedAsTree(docs, ( p,  c) ->
                        StringUtils.equals( p.getDocId(), c.getParentDocId()));
        return CollectionsOpt.treeToJSONArray(docTree, "children");
    }

    @Override
    public HelpDoc getHelpDoc(String docId) {
        return helpDocDao.getHelpDoc(docId);
    }

    @Override
    public void createHelpDoc(HelpDoc helpDoc) {
        if (helpDoc.getDocId() == null) {
            helpDoc.setDocId(UuidOpt.getUuidAsString22());
        }

        if (helpDoc.getDocOrder() == null) {
            int childCount = helpDocDao.countChildrenDocs(helpDoc.getApplicationId(), helpDoc.getParentDocId());
            helpDoc.setDocOrder(childCount + 1);
        }

        helpDoc.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        helpDocDao.saveHelpDoc(helpDoc);
    }

    @Override
    public void updateHelpDoc(HelpDoc helpDoc) {
        if (helpDoc.getDocId() == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "文档ID不能为空");
        }
        helpDoc.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        helpDocDao.updateHelpDoc(helpDoc);
    }

    @Override
    public void updateHelpDocContent(String docId, String docFile) {
        helpDocDao.updateHelpDocContent(docId, docFile);
    }

    @Override
    public void deleteHelpDoc(String docId) {
        HelpDoc doc = helpDocDao.getHelpDoc(docId);
        if (doc == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "文档不存在");
        }
        int childCount = helpDocDao.countChildrenDocs(doc.getApplicationId(), docId);
        if (childCount > 0) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "该文档存在子文档，不能删除");
        }
        helpDocDao.moveDocsOrder(doc.getApplicationId(), docId, doc.getDocOrder(), 10000000);
        helpDocDao.deleteHelpDoc(docId);
    }

    @Override
    public void moveHelpDoc(String docId, String newParentDocId, Integer docOrder) {
        HelpDoc doc = helpDocDao.getHelpDoc(docId);
        if (doc == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "文档不存在");
        }

        if (docId.equals(newParentDocId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "不能将文档移动到自身下");
        }

        String oldParentDocId = doc.getParentDocId();
        int oldOrder = doc.getDocOrder();

        if (StringUtils.equals(oldParentDocId, newParentDocId) ||
                ( StringUtils.isBlank(newParentDocId) && StringUtils.isBlank(oldParentDocId)) ){
            helpDocDao.moveDocsOrder(doc.getApplicationId(), oldParentDocId, oldOrder, docOrder);
            helpDocDao.updateDocOrder(docId, docOrder);
        } else {
            helpDocDao.moveDocsOrder(doc.getApplicationId(), oldParentDocId, oldOrder, 10000000);
            helpDocDao.moveDocsOrder(doc.getApplicationId(), newParentDocId, 10000000, docOrder);
            helpDocDao.updateDocParent(docId, newParentDocId, docOrder);
        }
    }
}
