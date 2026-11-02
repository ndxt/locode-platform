package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.common.ArtifactIdentity;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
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
    @Autowired
    private ProjectWriteGateManager projectWriteGate;
    @Autowired
    @Lazy
    private ProjectWriteTargetResolver projectWriteTargetResolver;
    @Autowired
    @Lazy
    private net.locode.platform.resource.service.TableDesignDocumentWriteGuard tableDesignWriteGuard;

    private String guardContent(ApplicationDocument document, String content, String userCode) {
        if (writeGuards != null) {
            for (var guard : writeGuards) {
                if (guard.supports(document.getDocType())) content = guard.beforeWrite(document, content, userCode);
            }
        }
        return content;
    }

    @Override
    @Transactional(readOnly = true)
    public List<ApplicationDocument> listDocumentModuleMetadata(String applicationId) {
        return applicationDocumentDao.listModuleMetadataByApplication(applicationId);
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, JSONObject> listDocumentJsons(String applicationId, String moduleId, String docType) {
        Map<String, JSONObject> result = new HashMap<>();
        for (ApplicationDocument doc : applicationDocumentDao.listDocumentsWithContent(applicationId, docType)) {
            if (!Boolean.TRUE.equals(doc.isDeleted()) && StringUtils.isNotBlank(doc.getDocContent()))
                result.put(doc.getDocId(), JSON.parseObject(doc.getDocContent()));
        }
        return result;
    }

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
        ApplicationDocument document = StringUtils.isBlank(docId) ? null : applicationDocumentDao.getDocumentById(docId);
        return document == null || Boolean.TRUE.equals(document.isDeleted()) ? null : document.getDocContent();
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getDocumentJson(String applicationId, String moduleId, String docType, String docName) {
        return getDocumentJson(resolveDocId(applicationId, moduleId, docType, docName));
    }

    @Override
    @Transactional(readOnly = true)
    public ApplicationDocument getDocumentById(String docId) {
        return StringUtils.isBlank(docId) ? null : applicationDocumentDao.getDocumentById(docId);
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
    public ApplicationDocument saveSingletonDocument(String applicationId, String docType, String content, String userCode) {
        String docId = ApplicationDocument.buildSingletonDocId(applicationId, docType);
        ApplicationDocument document = applicationDocumentDao.getDocumentById(docId);
        boolean creating = document == null;
        if (creating) document = newDocument(docId, applicationId, null, docType, null);
        fillContent(document, content, userCode, DatetimeOpt.currentUtilDate());
        if (creating) applicationDocumentDao.saveDocument(document);
        else applicationDocumentDao.updateDocumentContent(document);
        return document;
    }

    @Override
    public ApplicationDocument saveWorkspaceDocument(ApplicationDocument input, String userCode) {
        return saveOrdinaryDocument(input, userCode, true);
    }

    @Override
    public ApplicationDocument saveImportedDocument(ApplicationDocument input, String userCode) {
        projectWriteGate.requireScope(input.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
        return saveOrdinaryDocument(input, userCode, false);
    }

    @Override
    public ApplicationDocument savePreparedDesignDocument(ApplicationDocument input, String userCode) {
        if (input == null || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(input.getDocType())
                || StringUtils.isBlank(input.getDocId()) || StringUtils.isBlank(input.getApplicationId()))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_write.target"));
        projectWriteGate.requireScope(input.getApplicationId(), ProjectWriteGateManager.WriteMode.CONTENT);
        ApplicationDocument existing = applicationDocumentDao.getDocumentForUpdate(input.getDocId());
        if (!input.getApplicationId().equals(input.getModuleId())) assertWorkspaceModuleScope(input.getApplicationId(), input.getModuleId());
        JSONObject reviewed = tableDesignWriteGuard.previewImport(input, input.getDocContent(), userCode, existing == null);
        JSONObject normalized = reviewed.getJSONObject("normalizedContent");
        if (normalized != null) input.setDocContent(normalized.toJSONString(JSONWriter.Feature.WriteMapNullValue));
        return saveOrdinaryDocument(input, userCode, false);
    }

    private ApplicationDocument saveOrdinaryDocument(ApplicationDocument input, String userCode, boolean editorWrite) {
        input.setDocId(ArtifactIdentity.normalize(input.getDocId()));
        if (input.getDocId() == null || input.getDocId().isEmpty()) {
            input.setDocId(UuidOpt.getUuidAsString22());
        }
        if (StringUtils.isBlank(input.getApplicationId())
                || StringUtils.isBlank(input.getDocType())
                || ApplicationDocument.isSingletonDocType(input.getDocType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "workspace 仅能保存有明确身份的普通文档");
        }
        ApplicationDocument existing = applicationDocumentDao.getDocumentById(input.getDocId());
        if (existing != null) {
            if (Boolean.TRUE.equals(existing.isDeleted())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请先恢复回收站中的文档");
            }
            if (!StringUtils.equals(existing.getApplicationId(), input.getApplicationId())
                    || !StringUtils.equals(existing.getDocType(), input.getDocType())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不能变更文档所属应用或类型");
            }
            if (editorWrite) {
                if (input.getModuleId() != null && !StringUtils.equals(existing.getModuleId(), input.getModuleId())) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.project_write.target"));
                }
                assertWorkspaceModuleScope(existing.getApplicationId(), existing.getModuleId());
            } else {
                if (!input.getApplicationId().equals(input.getModuleId())) assertWorkspaceModuleScope(input.getApplicationId(), input.getModuleId());
                existing.setModuleId(input.getModuleId());
            }
            existing.setDocName(input.getDocName());
            fillContent(existing, editorWrite ? guardContent(existing, input.getDocContent(), userCode) : input.getDocContent(), userCode, DatetimeOpt.currentUtilDate());
            if (editorWrite) applicationDocumentDao.updateDocumentContent(existing);
            else applicationDocumentDao.updateObject(new String[]{"moduleId", "docName", "docSummary", "docContent", "lastUpdator", "lastUpdateTime", "deleted", "creator", "createTime"}, existing);
            return existing;
        }
        if (editorWrite) assertWorkspaceModuleScope(input.getApplicationId(), input.getModuleId());
        ApplicationDocument document = newDocument(input.getDocId(), input.getApplicationId(), input.getModuleId(),
            input.getDocType(), input.getDocName());
        fillContent(document, editorWrite ? guardContent(document, input.getDocContent(), userCode) : input.getDocContent(), userCode, DatetimeOpt.currentUtilDate());
        applicationDocumentDao.saveDocument(document);
        return document;
    }

    private void assertWorkspaceModuleScope(String applicationId, String moduleId) {
        if (StringUtils.isNotBlank(moduleId)) {
            projectWriteTargetResolver.assertCreationScope(applicationId, applicationId, moduleId);
        }
    }

    @Override
    public void restoreDocument(String docId) {
        ApplicationDocument document = applicationDocumentDao.getDocumentById(docId);
        if (document == null) return;
        if (writeGuards != null) for (var guard : writeGuards)
            if (guard.supports(document.getDocType())) guard.beforeRestore(document);
        document.setDeleted(false);
        applicationDocumentDao.updateDocumentContent(document);
    }

    @Override
    public void deleteDocumentPermanently(String docId) {
        ApplicationDocument document = applicationDocumentDao.getDocumentById(docId);
        if (document == null) return;
        if (!Boolean.TRUE.equals(document.isDeleted()) || ApplicationDocument.isSingletonDocType(document.getDocType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "仅可彻底删除回收站中的普通文档");
        }
        if (writeGuards != null) for (var guard : writeGuards)
            if (guard.supports(document.getDocType())) guard.beforeDelete(document);
        applicationDocumentDao.deleteDocument(docId);
    }

    @Override
    public List<ApplicationDocument> listDeletedDocuments(String applicationId) {
        return applicationDocumentDao.listObjectsByProperties(Map.of("applicationId", applicationId, "deleted", true));
    }

    @Override
    public void deleteDocument(String applicationId, String moduleId, String docType, String docName) {
        deleteDocument(resolveDocId(applicationId, moduleId, docType, docName));
    }

    /**
     * 按 DOC_ID 删除文档，不存在则忽略
     */
    public void deleteDocument(String docId) {
        if (StringUtils.isNotBlank(docId) && applicationDocumentDao.getDocumentById(docId) != null) {
            ApplicationDocument document = applicationDocumentDao.getDocumentById(docId);
            if (ApplicationDocument.isSingletonDocType(document.getDocType())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "系统单例不能删除");
            }
            if (writeGuards != null) {
                for (var guard : writeGuards) if (guard.supports(document.getDocType())) guard.beforeDelete(document);
            }
            document.setDeleted(true);
            applicationDocumentDao.updateDocumentContent(document);
        }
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
        filters.put("deleted", false);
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
    public List<ApplicationDocument> listApplicationDocumentsWithContent(String applicationId) {
        return applicationDocumentDao.listDocumentsWithContent(applicationId, null);
    }

    /**
     * insert-or-lock-update：确定性主键保证并发首写只有一方 INSERT 成功，
     * 冲突方捕获主键异常后回退为加锁读取，不会锁不住不存在的行。
     */
    @Override
    public ApplicationDocument lockDocument(String applicationId, String moduleId, String docType,
                                            String docName) {
        docName = normalizeDocName(docType, docName);
        String docId = ApplicationDocument.buildSingletonDocId(applicationId, docType);
        ApplicationDocument document = applicationDocumentDao.getDocumentForUpdate(docId);
        if (document != null) {
            return document;
        }
        try {
            document = newDocument(docId, applicationId, moduleId,
                    docType, docName);
            applicationDocumentDao.saveDocument(document);
            return document;
        } catch (DataIntegrityViolationException e) {
            // 并发首写撞确定性主键：回退为加锁读取已存在的行
            return applicationDocumentDao.getDocumentForUpdate(docId);
        }
    }

    @Override
    public ApplicationDocument lockExistingDocument(String applicationId, String docType) {
        return applicationDocumentDao.getDocumentForUpdate(ApplicationDocument.buildSingletonDocId(applicationId, docType));
    }

    @Override
    public void updateLockedDocument(ApplicationDocument document, String content,
                                     String userCode, Date now) {
        fillContent(document, content, userCode,
                now == null ? DatetimeOpt.currentUtilDate() : now);
        applicationDocumentDao.updateDocumentContent(document);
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
        if (document.getCreateTime() == null) {
            document.setCreateTime(now);
            document.setCreator(userCode);
        }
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

    private String resolveDocId(String applicationId, String moduleId, String docType, String docName) {
        if (ApplicationDocument.isSingletonDocType(docType)) {
            return ApplicationDocument.buildSingletonDocId(applicationId, docType);
        }
        List<ApplicationDocument> documents = applicationDocumentDao.listDocuments(applicationId, null, docType);
        if (documents == null) return null;
        List<ApplicationDocument> matches = documents.stream()
            .filter(doc -> !Boolean.TRUE.equals(doc.isDeleted()))
            .filter(doc -> docName == null || StringUtils.equals(docName, doc.getDocName()))
            .toList();
        if (matches.isEmpty()) return null;
        if (matches.size() == 1) return matches.get(0).getDocId();
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "存在多份文档，请通过 docId 指定目标文档");
    }

    /**
     * 单例文档类型强制无名默认文档
     */
    private String normalizeDocName(String docType, String docName) {
        return ApplicationDocument.isSingletonDocType(docType) ? null : docName;
    }
}
