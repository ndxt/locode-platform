package net.locode.platform.pm.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.pm.po.HelpDoc;

import java.util.List;
import java.util.Map;

public interface HelpDocManager {

    JSONArray getDocTree(String applicationId);

    HelpDoc getHelpDoc(String docId);

    void createHelpDoc(HelpDoc helpDoc);

    void updateHelpDoc(HelpDoc helpDoc);

    void updateHelpDocContent(String docId, String docFile);

    void deleteHelpDoc(HelpDoc doc);

    void moveHelpDoc(HelpDoc doc, String newParentDocId, Integer docOrder);

    List<Map<String, Object>> fullSearch(Map<String, Object> searchQuery, String keyWord, PageDesc pageDesc);

    List<String> fullSearchHelp4Ai(String keyWords);
}
