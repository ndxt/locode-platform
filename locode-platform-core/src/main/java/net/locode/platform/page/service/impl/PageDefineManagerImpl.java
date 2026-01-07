package net.locode.platform.page.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@Transactional
public class PageDefineManagerImpl implements PageDefineManager {
     @Autowired
     private PageDefineDao pageDefineDao;
     @Autowired
     private PageDraftDao pageDraftDao;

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
    public PageDraft savePageDraft(PageDraft pageDraft) {
        if (StringUtils.isBlank(pageDraft.getPageId())) {
            return createPageDraft(pageDraft);
        } else {
            return updatePageDraft(pageDraft);
        }
    }

    @Override
    public PageDraft updatePageDraft(PageDraft pageDraft) {
        pageDraft.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        pageDraftDao.updateObject(pageDraft);
        return pageDraft;
    }

    @Override
    public void deletePageDraft(String pageId) {
        pageDraftDao.deleteObjectById(pageId);
    }

    @Override
    public PageDefine publishPageDraft(String pageId, String optUser) {
        PageDraft pageDraft = pageDraftDao.getObjectById(pageId);
        if (pageDraft == null) {
            return null;
        }

        // 检查是否已存在发布的页面
        PageDefine existingDefine = pageDefineDao.getObjectById(pageId);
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
        pageDefine.setPageName(pageDraft.getPageName());
        pageDefine.setModuleId(pageDraft.getModuleId());
        pageDefine.setApplicationId(pageDraft.getApplicationId());
        pageDefine.setModelComment(pageDraft.getModelComment());
        pageDefine.setAppPageDefinition(pageDraft.getAppPageDefinition());
        pageDefine.setPageDefinition(pageDraft.getPageDefinition());
        pageDefine.setDataStructure(pageDraft.getDataStructure());
        pageDefine.setPageTag(pageDraft.getPageTag());
        pageDefine.setSourceId(pageDraft.getSourceId());

        pageDefine.setPublishDate(DatetimeOpt.currentUtilDate());
        pageDefine.setLastUpdator(optUser);
        pageDefine.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        pageDefine.setIsDeleted("F");

        if (existingDefine != null) {
            pageDefineDao.updateObject(pageDefine);
        } else {
            pageDefineDao.saveNewObject(pageDefine);
        }

        return pageDefine;
    }

    @Override
    public PageDraft getPageDraft(String pageId) {
        return pageDraftDao.getObjectById(pageId);
    }

    @Override
    public List<PageDraft> listPageDraftsByApplication(String applicationId) {
        return pageDraftDao.listPagesByApplicationId(applicationId);
    }

    @Override
    public List<PageDraft> listPageDraftsByModule(String moduleId) {
        return pageDraftDao.listPagesByModuleId(moduleId);
    }

    @Override
    public List<PageDraft> listPageDrafts(Map<String, Object> filterMap) {
        return pageDraftDao.listObjectsByProperties(filterMap);
    }

    @Override
    public PageDefine getPageDefine(String pageId) {
        return pageDefineDao.getObjectById(pageId);
    }

    @Override
    public List<PageDefine> listPageDefinesByApplication(String applicationId) {
        return pageDefineDao.listPagesByApplicationId(applicationId);
    }

    @Override
    public List<PageDefine> listPageDefinesByModule(String moduleId) {
        return pageDefineDao.listPagesByModuleId(moduleId);
    }

    @Override
    public List<PageDefine> listPageDefines(Map<String, Object> filterMap) {
        return pageDefineDao.listObjectsByProperties(filterMap);
    }
}
