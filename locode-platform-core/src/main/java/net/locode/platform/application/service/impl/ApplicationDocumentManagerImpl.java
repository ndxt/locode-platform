package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@Transactional
public class ApplicationDocumentManagerImpl implements ApplicationDocumentManager {

    @Autowired
    private ApplicationDocumentDao applicationDocumentDao;

    @Override
    @Transactional(readOnly = true)
    public String getDocumentContent(String applicationId, String moduleId, String docType) {
        ApplicationDocument document = applicationDocumentDao.getDocument(
                applicationId, normalizeModuleId(applicationId, moduleId), docType);
        return document == null ? null : document.getDocContent();
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getDocumentJson(String applicationId, String moduleId, String docType) {
        String content = getDocumentContent(applicationId, moduleId, docType);
        if (StringUtils.isBlank(content)) {
            return null;
        }
        return JSON.parseObject(content);
    }

    @Override
    public void saveDocument(String applicationId, String moduleId, String docType,
                             String content, UserInfo currentUser) {
        assertSingletonDocType(docType);
        String docId = ApplicationDocument.buildDocId(
                applicationId, normalizeModuleId(applicationId, moduleId), docType, null);
        ApplicationDocument document = applicationDocumentDao.getDocumentById(docId);
        Date now = DatetimeOpt.currentUtilDate();
        if (document == null) {
            document = newDocument(docId, applicationId, normalizeModuleId(applicationId, moduleId), docType);
            fillContent(document, content, currentUser, now);
            applicationDocumentDao.saveDocument(document);
        } else {
            fillContent(document, content, currentUser, now);
            applicationDocumentDao.updateDocumentContent(document);
        }
    }

    @Override
    public void deleteDocument(String applicationId, String moduleId, String docType) {
        assertSingletonDocType(docType);
        String docId = ApplicationDocument.buildDocId(
                applicationId, normalizeModuleId(applicationId, moduleId), docType, null);
        if (applicationDocumentDao.getDocumentById(docId) != null) {
            applicationDocumentDao.deleteDocument(docId);
        }
    }

    @Override
    public void deleteModuleDocuments(String moduleId) {
        if (StringUtils.isBlank(moduleId)) {
            return;
        }
        applicationDocumentDao.deleteDocumentsByModule(moduleId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ApplicationDocument> listDocumentSummaries(String applicationId) {
        List<ApplicationDocument> documents =
                applicationDocumentDao.listDocumentsByApplication(applicationId);
        if (documents != null) {
            // 列表场景不返回大字段内容
            documents.forEach(doc -> doc.setDocContent(null));
        }
        return documents;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, String> mapModuleRequirementSummaries(String applicationId) {
        List<ApplicationDocument> documents =
                applicationDocumentDao.listDocumentsByApplication(applicationId);
        Map<String, String> summaries = new HashMap<>();
        if (documents == null) {
            return summaries;
        }
        for (ApplicationDocument doc : documents) {
            if (ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(doc.getDocType())
                    && StringUtils.isNotBlank(doc.getModuleId())
                    && StringUtils.isNotBlank(doc.getDocSummary())) {
                summaries.put(doc.getModuleId(), doc.getDocSummary());
            }
        }
        return summaries;
    }

    /**
     * insert-or-lock-update：确定性主键保证并发首写只有一方 INSERT 成功，
     * 冲突方捕获主键异常后回退为加锁读取，不会锁不住不存在的行。
     */
    @Override
    public ApplicationDocument lockDocument(String applicationId, String moduleId, String docType) {
        assertSingletonDocType(docType);
        String docId = ApplicationDocument.buildDocId(
                applicationId, normalizeModuleId(applicationId, moduleId), docType, null);
        ApplicationDocument document = applicationDocumentDao.getDocumentForUpdate(docId);
        if (document != null) {
            return document;
        }
        try {
            document = newDocument(docId, applicationId, normalizeModuleId(applicationId, moduleId), docType);
            applicationDocumentDao.saveDocument(document);
            return document;
        } catch (DataIntegrityViolationException e) {
            // 并发首写撞确定性主键：回退为加锁读取已存在的行
            return applicationDocumentDao.getDocumentForUpdate(docId);
        }
    }

    @Override
    public void updateLockedDocument(ApplicationDocument document, String content,
                                     UserInfo currentUser, Date now) {
        fillContent(document, content, currentUser,
                now == null ? DatetimeOpt.currentUtilDate() : now);
        applicationDocumentDao.updateDocumentContent(document);
    }

    private ApplicationDocument newDocument(String docId, String applicationId,
                                            String normalizedModuleId, String docType) {
        ApplicationDocument document = new ApplicationDocument();
        document.setDocId(docId);
        document.setApplicationId(applicationId);
        document.setModuleId(normalizedModuleId);
        document.setDocType(docType);
        return document;
    }

    private void fillContent(ApplicationDocument document, String content,
                             UserInfo currentUser, Date now) {
        document.setDocContent(content);
        document.setDocSummary(makeSummary(content));
        document.setLastUpdator(currentUser == null ? null : currentUser.getUserCode());
        document.setLastUpdateTime(now);
    }

    /**
     * 摘要：取内容首个非空行，去除 Markdown 标题记号，截断 200 字符
     */
    private String makeSummary(String content) {
        if (StringUtils.isBlank(content)) {
            return null;
        }
        for (String line : content.split("\\R")) {
            String text = StringUtils.stripStart(StringUtils.stripStart(line.trim(), "#"), null);
            text = text.trim();
            if (StringUtils.isNotBlank(text)) {
                return StringUtils.left(text, 200);
            }
        }
        return null;
    }

    /**
     * 应用级文档约定：MODULE_ID 为空时归一为 APPLICATION_ID
     */
    private String normalizeModuleId(String applicationId, String moduleId) {
        return StringUtils.isBlank(moduleId) ? applicationId : moduleId;
    }

    private void assertSingletonDocType(String docType) {
        if (!ApplicationDocument.isSingletonDocType(docType)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "不支持的文档类型或该类型不是单例文档: " + docType);
        }
    }
}
