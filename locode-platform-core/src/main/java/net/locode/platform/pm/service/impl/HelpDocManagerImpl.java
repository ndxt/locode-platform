package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.search.service.Impl.ESIndexer;
import com.centit.search.service.Impl.ESSearcher;
import com.centit.search.service.IndexerSearcherFactory;
import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import com.centit.support.common.TreeNode;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.pm.dao.HelpDocDao;
import net.locode.platform.pm.po.HelpDoc;
import net.locode.platform.pm.service.HelpDocManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@Transactional
public class HelpDocManagerImpl implements HelpDocManager {

    @Autowired
    private HelpDocDao helpDocDao;

    @Autowired
    private ApplicationProperties applicationProperties;

    /**
     * 无 Elasticsearch 的小型部署（framework.elastic-search.enabled=false）：
     * 帮助文档主数据本就在业务库，ES 只是二级检索索引，直接关闭索引维护与全文检索。
     */
    @Value("${framework.elastic-search.enabled:true}")
    private boolean elasticEnabled;


    public ESIndexer fetchIndexer() {
        return IndexerSearcherFactory.obtainIndexer(applicationProperties.getElasticSearch(), HelpDoc.class);
    }

    public ESSearcher fetchSearcher() {
        return IndexerSearcherFactory.obtainSearcher(applicationProperties.getElasticSearch(), HelpDoc.class);
    }

    @Override
    public JSONArray getDocTree(String applicationId) {
        List<HelpDoc> docs = helpDocDao.listHelpDocsByApplication(applicationId);
        if (docs == null || docs.isEmpty()) {
            return new JSONArray();
        }
        docs = new ArrayList<>(docs);
        docs.sort(Comparator.comparing(HelpDoc::getDocOrder, Comparator.nullsLast(Integer::compareTo))
                .thenComparing(HelpDoc::getDocId));
        List<TreeNode<HelpDoc>> docTree =
                CollectionsOpt.storedAsTree(docs, ( p,  c) ->
                        Strings.CS.equals( p.getDocId(), c.getParentDocId()));
        return CollectionsOpt.treeToJSONArray(docTree, "children");
    }

    @Override
    public HelpDoc getHelpDoc(String docId) {
        return helpDocDao.getHelpDoc(docId);
    }

    @Override
    public void createHelpDoc(HelpDoc helpDoc) {
        assertTitle(helpDoc.getDocTitle());
        helpDoc.setParentDocId(StringUtils.isBlank(helpDoc.getParentDocId()) ? null : helpDoc.getParentDocId());
        assertParentDoc(helpDoc, helpDoc.getParentDocId());
        if (helpDoc.getDocId() == null) {
            helpDoc.setDocId(UuidOpt.getUuidAsString22());
        }
        int childCount = helpDocDao.countChildrenDocs(helpDoc.getApplicationId(), helpDoc.getParentDocId());
        helpDoc.setDocOrder(childCount + 1);
        helpDoc.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        helpDocDao.saveHelpDoc(helpDoc);
        //索引
        if (elasticEnabled) {
            fetchIndexer().saveNewDocument(helpDoc);
        }
    }

    @Override
    public void updateHelpDoc(HelpDoc helpDoc) {
        if (helpDoc.getDocId() == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.doc_id_required"));
        }
        assertTitle(helpDoc.getDocTitle());
        helpDoc.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        helpDocDao.updateHelpDoc(helpDoc);
        //索引
        if (elasticEnabled) {
            HelpDoc fullDoc = helpDocDao.getHelpDoc(helpDoc.getDocId());
            fetchIndexer().mergeDocument(fullDoc);
        }
    }

    @Override
    public void updateHelpDocContent(String docId, String docFile) {
        helpDocDao.updateHelpDocContent(docId, docFile);
        //索引
        if (elasticEnabled) {
            HelpDoc fullDoc = helpDocDao.getHelpDoc(docId);
            fetchIndexer().mergeDocument(fullDoc);
        }
    }

    @Override
    public void deleteHelpDoc(HelpDoc doc) {
        if (doc == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.doc_not_found"));
        }
        int childCount = helpDocDao.countChildrenDocs(doc.getApplicationId(), doc.getDocId());
        if (childCount > 0) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.doc_has_children"));
        }
        helpDocDao.moveDocsOrder(doc.getApplicationId(), doc.getParentDocId(), doc.getDocOrder(), 10000000);
        helpDocDao.deleteHelpDoc(doc.getDocId());
        //索引
        if (elasticEnabled) {
            fetchIndexer().deleteDocument(doc.getDocId());
        }
    }

    @Override
    public void moveHelpDoc(HelpDoc doc, String newParentDocId, Integer docOrder) {
        if (doc == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.doc_not_found"));
        }
        newParentDocId = StringUtils.isBlank(newParentDocId) ? null : newParentDocId;
        assertParentDoc(doc, newParentDocId);
        String oldParentDocId = doc.getParentDocId();
        int oldOrder = doc.getDocOrder() == null ? 1 : doc.getDocOrder();
        boolean sameParent = Strings.CS.equals(oldParentDocId, newParentDocId) ||
                (StringUtils.isBlank(newParentDocId) && StringUtils.isBlank(oldParentDocId));
        int siblingCount = helpDocDao.countChildrenDocs(doc.getApplicationId(), newParentDocId);
        int maxOrder = Math.max(1, siblingCount + (sameParent ? 0 : 1));
        docOrder = docOrder == null ? (sameParent ? oldOrder : maxOrder) : docOrder;
        if (docOrder < 1 || docOrder > maxOrder) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.helpdoc_order_invalid"));
        }

        if (sameParent) {
            helpDocDao.moveDocsOrder(doc.getApplicationId(), oldParentDocId, oldOrder, docOrder);
            helpDocDao.updateDocOrder(doc.getDocId(), docOrder);
        } else {
            helpDocDao.moveDocsOrder(doc.getApplicationId(), oldParentDocId, oldOrder, 10000000);
            helpDocDao.moveDocsOrder(doc.getApplicationId(), newParentDocId, 10000000, docOrder);
            helpDocDao.updateDocParent(doc.getDocId(), newParentDocId, docOrder);
        }
        //索引
        if (elasticEnabled) {
            HelpDoc fullDoc = helpDocDao.getHelpDoc(doc.getDocId());
            fetchIndexer().mergeDocument(fullDoc);
        }
    }

    private void assertTitle(String title) {
        if (StringUtils.isBlank(title)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.helpdoc_title_required"));
        }
    }

    private void assertParentDoc(HelpDoc doc, String parentDocId) {
        Set<String> ancestors = new HashSet<>();
        String currentId = parentDocId;
        while (StringUtils.isNotBlank(currentId)) {
            if (Strings.CS.equals(doc.getDocId(), currentId) || !ancestors.add(currentId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.helpdoc_parent_cycle"));
            }
            HelpDoc parent = helpDocDao.getHelpDoc(currentId);
            if (parent == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.doc_not_found"));
            }
            if (!Strings.CS.equals(parent.getApplicationId(), doc.getApplicationId()) ||
                    !Strings.CS.equals(parent.getTopUnit(), doc.getTopUnit())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.helpdoc_scope_mismatch"));
            }
            currentId = parent.getParentDocId();
        }
    }

    //------- 全文检索
    @Override
    public List<Map<String, Object>> fullSearch(Map<String, Object> searchQuery, String keyWord, PageDesc pageDesc) {
        if (!elasticEnabled) {
            // ES 关闭时无检索索引，返回空页；/pm/help/search 端点保留。
            pageDesc.setTotalRows(0);
            return List.of();
        }
        Pair<Long, List<Map<String, Object>>> searchResult = fetchSearcher().search(searchQuery,
                keyWord, pageDesc.getPageNo(), pageDesc.getPageSize());
        if (searchResult == null) {
            pageDesc.setTotalRows(0);
            return List.of();
        }
        pageDesc.setTotalRows(NumberBaseOpt.castObjectToInteger(searchResult.getLeft(), 0));
        return searchResult.getRight() == null ? List.of() : searchResult.getRight();
       /* if (list != null && list.size() > 0) {
            for (int i = 0; i < list.size(); i++) {
                Map<String, Object> json = list.get(i) ;// JSONObject.parseObject((String) list.get(i).get("optUrl"));
                //list.get(i).put("docId", json.get("docId").toString());
                //list.get(i).put("docPath", json.get("docPath").toString());
                HelpDoc helpDoc = helpDocDao.getObjectById(json.get("docId").toString());
                if (helpDoc != null) {
                    list.get(i).put("lastUpdateTime", helpDoc.getLastUpdateTime());
                }
            }
        }*/
    }

    @Override
    public List<String> fullSearchHelp4Ai(String keyWords) {
        List<Map<String, Object>> listDoc = fullSearch(
                Map.of("applicationId", "locode"), // 系统帮助文档
                keyWords, new PageDesc(1, 3));
        List<String> docs = new ArrayList<>();

        for (Map<String, Object> doc : listDoc) {
            String docFile = helpDocDao.getHelpDocFile(StringBaseOpt.castObjectToString(doc.get("docId")));
            if(StringUtils.isNotBlank(docFile)) {
                docs.add(docFile);
            }
        }
        return docs;
    }
}
