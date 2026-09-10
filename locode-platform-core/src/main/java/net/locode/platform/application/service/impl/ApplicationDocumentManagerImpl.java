package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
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
    @Autowired
    private org.springframework.beans.factory.ObjectProvider<net.locode.platform.application.service.ApplicationDocumentWriteGuard> writeGuards;

    @Override
    @Transactional(readOnly = true)
    public String getDocumentContent(String applicationId, String moduleId, String docType, String docName) {
        return getDocumentContent(resolveDocId(applicationId, moduleId, docType, docName));
    }

    /**
     * 按 DOC_ID 读取文档内容，不存在返回 null
     */
    @Transactional(readOnly = true)
    public String getDocumentContent(String docId) {
        ApplicationDocument document = applicationDocumentDao.getDocumentById(docId);
        return document == null ? null : document.getDocContent();
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getDocumentJson(String applicationId, String moduleId, String docType, String docName) {
        return getDocumentJson(resolveDocId(applicationId, moduleId, docType, docName));
    }

    @Override
    @Transactional(readOnly = true)
    public ApplicationDocument getDocumentById(String docId) {
        return applicationDocumentDao.getDocumentById(docId);
    }

    /**
     * 按 DOC_ID 读取并解析为 JSON 对象，不存在或为空返回 null
     */
    @Transactional(readOnly = true)
    public JSONObject getDocumentJson(String docId) {
        String content = getDocumentContent(docId);
        if (StringUtils.isBlank(content)) {
            return null;
        }
        return JSON.parseObject(content);
    }

    @Override
    public ApplicationDocument saveDocument(String applicationId, String moduleId, String docType,
                                            String docName, String content, String userCode) {
        lockDocumentSet(applicationId, moduleId, docType);
        String docId = resolveDocId(applicationId, moduleId, docType, docName);
        ApplicationDocument document = applicationDocumentDao.getDocumentById(docId);
        Date now = DatetimeOpt.currentUtilDate();
        if (document == null) {
            document = newDocument(docId, applicationId, normalizeModuleId(applicationId, moduleId),
                    docType, ApplicationDocument.isSingletonDocType(docType) ? null : docName);
            content = guardContent(document, content, userCode);
            fillContent(document, content, userCode, now);
            applicationDocumentDao.saveDocument(document);
        } else {
            if (ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(document.getDocType())) {
                document = applicationDocumentDao.getDocumentForUpdate(docId);
            }
            content = guardContent(document, content, userCode);
            fillContent(document, content, userCode, now);
            applicationDocumentDao.updateDocumentContent(document);
        }
        return document;
    }

    @Override
    public ApplicationDocument createDocument(String applicationId, String moduleId, String docType,
                                              String docName, String content, String userCode) {
        lockDocumentSet(applicationId, moduleId, docType);
        String normalizedDocName = ApplicationDocument.isSingletonDocType(docType) ? null : docName;
        String docId = ApplicationDocument.buildDocId(
                applicationId, normalizeModuleId(applicationId, moduleId), docType, normalizedDocName);
        if (applicationDocumentDao.getDocumentById(docId) != null) {
            throw new ObjectException(409, "文档已存在: " + docType
                    + (StringUtils.isNotBlank(normalizedDocName) ? "（" + normalizedDocName + "）" : ""));
        }
        ApplicationDocument document = newDocument(docId, applicationId,
                normalizeModuleId(applicationId, moduleId), docType, normalizedDocName);
        content = guardContent(document, content, userCode);
        fillContent(document, content, userCode, DatetimeOpt.currentUtilDate());
        applicationDocumentDao.saveDocument(document);
        return document;
    }

    @Override
    public ApplicationDocument updateDocumentByDocId(String docId, String content, String userCode) {
        ApplicationDocument document = applicationDocumentDao.getDocumentById(docId);
        if (document == null) {
            return null;
        }
        lockDocumentSet(document.getApplicationId(), document.getModuleId(), document.getDocType());
        if (ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(document.getDocType())) {
            document = applicationDocumentDao.getDocumentForUpdate(docId);
        }
        if (document == null) { return null; }
        content = guardContent(document, content, userCode);
        fillContent(document, content, userCode, DatetimeOpt.currentUtilDate());
        applicationDocumentDao.updateDocumentContent(document);
        return document;
    }

    @Override
    public void deleteDocument(String applicationId, String moduleId, String docType, String docName) {
        deleteDocument(resolveDocId(applicationId, moduleId, docType, docName));
    }

    /**
     * 按 DOC_ID 删除文档，不存在则忽略
     */
    public void deleteDocument(String docId) {
        ApplicationDocument document = StringUtils.isBlank(docId) ? null
                : applicationDocumentDao.getDocumentById(docId);
        if (document != null) {
            lockDocumentSet(document.getApplicationId(), document.getModuleId(), document.getDocType());
            if (writeGuards != null) {
                for (var guard : writeGuards) { if (guard.supports(document.getDocType())) { guard.beforeDelete(document); } }
            }
            applicationDocumentDao.deleteDocument(docId);
        }
    }

    @Override
    public void deleteModuleDocuments(String moduleId) {
        if (StringUtils.isBlank(moduleId)) {
            return;
        }
        applicationDocumentDao.lockModule(moduleId);
        applicationDocumentDao.deleteDocumentsByModule(moduleId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ApplicationDocument> listDocumentSummaries(String applicationId) {
        return listDocumentSummaries(applicationId, null, null);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ApplicationDocument> listDocumentSummaries(String applicationId, String moduleId,
                                                           String docType) {
        Map<String, Object> filters = new HashMap<>();
        filters.put("applicationId", applicationId);
        if (StringUtils.isNotBlank(moduleId)) {
            filters.put("moduleId", moduleId);
        }
        if (StringUtils.isNotBlank(docType)) {
            filters.put("docType", docType);
        }
        return applicationDocumentDao.listObjectsByProperties(filters);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ApplicationDocument> listApplicationDocuments(String applicationId) {
        return applicationDocumentDao.listDocumentsByApplication(applicationId);
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, JSONObject> listDocumentJsons(String applicationId, String moduleId, String docType) {
        List<ApplicationDocument> documents = applicationDocumentDao.listDocuments(
                applicationId, normalizeModuleId(applicationId, moduleId), docType);
        Map<String, JSONObject> result = new HashMap<>();
        for (ApplicationDocument document : documents) {
            if (StringUtils.isBlank(document.getDocContent())) {
                continue;
            }
            result.put(StringUtils.defaultString(document.getDocName()),
                    JSON.parseObject(document.getDocContent()));
        }
        return result;
    }

    /**
     * insert-or-lock-update：确定性主键保证并发首写只有一方 INSERT 成功，
     * 冲突方捕获主键异常后回退为加锁读取，不会锁不住不存在的行。
     */
    @Override
    public ApplicationDocument lockDocument(String applicationId, String moduleId, String docType,
                                            String docName) {
        lockDocumentSet(applicationId, moduleId, docType);
        docName = normalizeDocName(docType, docName);
        String docId = ApplicationDocument.buildDocId(
                applicationId, normalizeModuleId(applicationId, moduleId), docType, docName);
        ApplicationDocument document = applicationDocumentDao.getDocumentForUpdate(docId);
        if (document != null) {
            return document;
        }
        try {
            document = newDocument(docId, applicationId, normalizeModuleId(applicationId, moduleId),
                    docType, docName);
            applicationDocumentDao.saveDocument(document);
            return document;
        } catch (DataIntegrityViolationException e) {
            // 并发首写撞确定性主键：回退为加锁读取已存在的行
            return applicationDocumentDao.getDocumentForUpdate(docId);
        }
    }

    @Override
    public void updateLockedDocument(ApplicationDocument document, String content,
                                     String userCode, Date now) {
        lockDocumentSet(document.getApplicationId(), document.getModuleId(), document.getDocType());
        fillContent(document, content, userCode,
                now == null ? DatetimeOpt.currentUtilDate() : now);
        applicationDocumentDao.updateDocumentContent(document);
    }

    private void lockDocumentSet(String applicationId, String moduleId, String docType) {
        if (ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(docType)) {
            applicationDocumentDao.lockModule(normalizeModuleId(applicationId, moduleId));
        }
    }

    private String guardContent(ApplicationDocument document, String content, String userCode) {
        if (writeGuards != null) {
            for (var guard : writeGuards) {
                if (guard.supports(document.getDocType())) { content = guard.beforeWrite(document, content, userCode); }
            }
        }
        return content;
    }

    private ApplicationDocument newDocument(String docId, String applicationId,
                                            String normalizedModuleId, String docType, String docName) {
        ApplicationDocument document = new ApplicationDocument();
        document.setDocId(docId);
        document.setApplicationId(applicationId);
        document.setModuleId(normalizedModuleId);
        document.setDocType(docType);
        document.setDocName(docName);
        return document;
    }

    private void fillContent(ApplicationDocument document, String content,
                             String userCode, Date now) {
        document.setDocContent(content);
        document.setDocSummary(makeSummary(content));
        document.setLastUpdator(userCode);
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

    /**
     * 解析目标文档主键：docName 指定或为单例类型时按精确身份计算；
     * docName 省略时按默认规则——该类型仅一份文档则用之，多份时取无名默认文档，
     * 多份命名文档且无名文档不存在则报歧义错误（需用 docName 或 docId 指定）。
     */
    private String resolveDocId(String applicationId, String moduleId, String docType, String docName) {
        String normalizedModuleId = normalizeModuleId(applicationId, moduleId);
        if (ApplicationDocument.isSingletonDocType(docType) || StringUtils.isNotBlank(docName)) {
            return ApplicationDocument.buildDocId(applicationId, normalizedModuleId, docType,
                    ApplicationDocument.isSingletonDocType(docType) ? null : docName);
        }
        List<ApplicationDocument> documents = applicationDocumentDao.listDocuments(
                applicationId, normalizedModuleId, docType);
        if (documents == null || documents.isEmpty()) {
            return ApplicationDocument.buildDocId(applicationId, normalizedModuleId, docType, null);
        }
        if (documents.size() == 1) {
            return documents.get(0).getDocId();
        }
        for (ApplicationDocument doc : documents) {
            if (doc.getDocName() == null) {
                return doc.getDocId();
            }
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "存在多份 " + docType + " 文档，请通过 docName 或 docId 指定目标文档");
    }

    /**
     * 单例文档类型强制无名默认文档
     */
    private String normalizeDocName(String docType, String docName) {
        return ApplicationDocument.isSingletonDocType(docType) ? null : docName;
    }
}
