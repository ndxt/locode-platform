package net.locode.platform.pm.service;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.pm.po.HelpDoc;

public interface HelpDocManager {

    JSONArray getDocTree(String applicationId);

    HelpDoc getHelpDoc(String docId);

    void createHelpDoc(HelpDoc helpDoc);

    void updateHelpDoc(HelpDoc helpDoc);

    void updateHelpDocContent(String docId, String docFile);

    void deleteHelpDoc(String docId);

    void moveHelpDoc(String docId, String newParentDocId, Integer docOrder);
}
