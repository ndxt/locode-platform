package net.locode.platform.page.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.impl.ApplicationRuntimePageValidator;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.dto.PagePublicationStatus;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.page.service.PagePublicationDigest;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Service
@Transactional
public class PageDefineManagerImpl implements PageDefineManager {
     @Autowired
     private PageDefineDao pageDefineDao;
     @Autowired
     private PageDraftDao pageDraftDao;
     @Autowired
     private ApplicationDocumentManager applicationDocumentManager;
     @Autowired
     private ApplicationInfoDao applicationInfoDao;

    @Override
    public PageDraft createPageDraft(PageDraft pageDraft) {
        if (StringUtils.isBlank(pageDraft.getPageId())) {
            pageDraft.setPageId(UuidOpt.getUuidAsString22());
        }
        pageDraft.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        pageDraftDao.saveNewObject(pageDraft);
        return pageDraft;
    }

    @Override
    public PageDraft updatePageDraft(PageDraft pageDraft) {
        pageDraft.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        pageDraftDao.updateObject(pageDraft);
        return pageDraft;
    }

    @Override
    public void moveToRecycleBin(String pageId) {
        PageDraft draft = pageDraftDao.getObjectById(pageId);
        if (draft != null) assertNotApplicationBound(draft.getApplicationId(), pageId);
        pageDraftDao.moveToRecycleBin(pageId);
        pageDefineDao.moveToRecycleBin(pageId);
    }

    @Override
    public void recoverFromRecycleBin(String pageId) {
        pageDraftDao.recoverFromRecycleBin(pageId);
        pageDefineDao.recoverFromRecycleBin(pageId);
    }

    @Override
    public void deleteFromRecycleBin(String applicationId, List<String> pageIds) {
        for (String pageId : pageIds) assertNotApplicationBound(applicationId, pageId);
        Map<String, Object> idMap = CollectionsOpt.createHashMap(
                "applicationId", applicationId, "deleted", "T", "pageId_in", pageIds);
        pageDraftDao.deleteObjectsByProperties(idMap);
        pageDefineDao.deleteObjectsByProperties(idMap);
    }

    private void assertNotApplicationBound(String applicationId, String pageId) {
        ApplicationInfo application = applicationInfoDao.getApplicationForUpdate(applicationId);
        if (application != null) ApplicationRuntimePageValidator.assertNotBound(application.getAppSetUp(), pageId);
    }

    @Override
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public PageDefine publishPageDraft(String pageId, String optUser) {
        return publishPageDraft(pageId, optUser, null);
    }

    @Override
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public PageDefine publishPageDraft(String pageId, String optUser, String expectedDraftDigest) {
        PageDraft pageDraft = pageDraftDao.getObjectById(pageId);
        if (pageDraft == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.page.publication_draft_missing"));
        }
        if (Boolean.TRUE.equals(pageDraft.isDeleted())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.page.publication_recycled"));
        }

        // 所有 workspace 保存先锁同一行；在锁内重新读取，不能发布校验之后被替换的草稿。
        String applicationId = pageDraft.getApplicationId();
        applicationDocumentManager.lockDocument(applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        pageDraft = pageDraftDao.getObjectById(pageId);
        if (pageDraft == null || Boolean.TRUE.equals(pageDraft.isDeleted())
                || !Objects.equals(applicationId, pageDraft.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.page.publication_state_changed"));
        }
        for (JSONObject definition : new JSONObject[]{pageDraft.getPageDefinition(), pageDraft.getAppPageDefinition()}) {
            Object configValue = definition == null ? null : definition.get("config");
            if (configValue instanceof JSONObject config && "react-page".equals(config.getString("type"))
                    && StringUtils.isBlank(config.getString("source"))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.page.publication_missing_source"));
            }
        }
        String draftDigest = PagePublicationDigest.digest(pageDraft);
        if (expectedDraftDigest != null && !draftDigest.equals(expectedDraftDigest)) {
            throw new ObjectException(409, I18nSupport.getMessage("error.page.publication_draft_changed"));
        }

        ApplicationInfo application = applicationInfoDao.getObjectExcludeLazyById(applicationId);
        if (application == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (StringUtils.isBlank(application.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.tenant_info_required"));
        }
        if (!Objects.equals(application.getTopUnit(), pageDraft.getTopUnit())) {
            pageDraft.setTopUnit(application.getTopUnit());
            pageDraftDao.updateObject(new String[]{"topUnit"}, pageDraft);
        }

        // 检查是否已存在发布的页面
        PageDefine existingDefine = pageDefineDao.getObjectById(pageId);
        if (PagePublicationDigest.hasDefinition(existingDefine)
                && draftDigest.equals(PagePublicationDigest.digest(existingDefine))) {
            if (!Objects.equals(existingDefine.getTopUnit(), pageDraft.getTopUnit())) {
                existingDefine.setTopUnit(pageDraft.getTopUnit());
                pageDefineDao.updateObject(new String[]{"topUnit"}, existingDefine);
            }
            return existingDefine;
        }
        PageDefine pageDefine;

        if (existingDefine != null) {
            // 更新现有的页面定义
            pageDefine = existingDefine;
        } else {
            // 创建新的页面定义
            pageDefine = new PageDefine();
            pageDefine.setPageId(pageId);
        }
        // 从草稿复制内容到正式定义
        pageDefine.copyForm(pageDraft);
        pageDefine.setLastUpdator(optUser);
        pageDefine.setDeleted(false);
        pageDefine.setPublishTime(DatetimeOpt.currentUtilDate());
        if (existingDefine != null) {
            pageDefineDao.updateObject(pageDefine);
        } else {
            pageDefineDao.saveNewObject(pageDefine);
        }
        pageDraft.setPublishTime(pageDefine.getPublishTime());
        pageDraftDao.updateObject(new String[]{"publishTime"}, pageDraft);
        return pageDefine;
    }

    @Override
    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public List<PagePublicationStatus> listPublicationStatus(String applicationId) {
        Map<String, JSONObject> nodes = new HashMap<>();
        JSONObject workspace = applicationDocumentManager.getDocumentJson(
            applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        JSONObject tree = workspace == null ? null : workspace.getJSONObject("fileTree");
        if (tree != null && tree.getJSONArray("nodes") != null) {
            for (Object item : tree.getJSONArray("nodes")) {
                if (item instanceof JSONObject node) {
                    String remoteId = node.getString("remoteId");
                    nodes.put(StringUtils.isBlank(remoteId) ? node.getString("id") : remoteId, node);
                }
            }
        }
        Map<String, PageDefine> definitions = new HashMap<>();
        for (PageDefine definition : pageDefineDao.listPageWithDefByApplicationId(applicationId)) {
            definitions.put(definition.getPageId(), definition);
        }
        return pageDraftDao.listPageWithDefByApplicationId(applicationId).stream()
            .filter(draft -> !Boolean.TRUE.equals(draft.isDeleted()))
            .map(draft -> {
                PageDefine definition = definitions.get(draft.getPageId());
                JSONObject node = nodes.get(draft.getPageId());
                String revision = node == null ? null : node.getString("contentRevision");
                try {
                    String draftDigest = PagePublicationDigest.digest(draft);
                    boolean published = PagePublicationDigest.hasDefinition(definition);
                    String publishedDigest = published ? PagePublicationDigest.digest(definition) : null;
                    return new PagePublicationStatus(draft.getPageId(), draft.getPageName(),
                        node == null || StringUtils.isBlank(node.getString("docType"))
                            ? PagePublicationDigest.docType(draft) : node.getString("docType"), !published ? "unpublished"
                            : draftDigest.equals(publishedDigest) ? "published" : "modified",
                        published, draftDigest, publishedDigest,
                        published ? definition.getPublishTime() : null, revision, null);
                } catch (RuntimeException exception) {
                    return new PagePublicationStatus(draft.getPageId(), draft.getPageName(), "page",
                        "unknown", false, null, null, null, revision, exception.getMessage());
                }
            }).toList();
    }

    @Override
    public PageDraft getPageDraft(String pageId) {
        return pageDraftDao.getObjectById(pageId);
    }

    @Override
    public List<PageDraft> listPageDraftsByModule(String moduleId) {
        return pageDraftDao.listPagesByModuleId(moduleId);
    }

    @Override
    public List<PageDraft> listPageDrafts(Map<String, Object> filterMap, PageDesc pageDesc) {
        return pageDraftDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    public PageDefine getPageDefine(String pageId) {
        return pageDefineDao.getObjectById(pageId);
    }

    @Override
    public JSONObject getPcPageDefJson(String pageId) {
        return pageDefineDao.getPcPageDefJson(pageId);
    }

    @Override
    public JSONObject getAppPageDefJson(String pageId) {
        return pageDefineDao.getAppPageDefJson(pageId);
    }

    @Override
    public JSONObject getPcPageDraftDefJson(String pageId) {
        return pageDraftDao.getPcPageDefJson(pageId);
    }

    @Override
    public JSONObject getAppPageDraftDefJson(String pageId) {
        return pageDraftDao.getAppPageDefJson(pageId);
    }


}
