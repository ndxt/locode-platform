package net.locode.platform.page.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.page.dao.OneTimePageDao;
import net.locode.platform.page.po.OneTimePage;
import net.locode.platform.page.service.OneTimePageManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service("oneTimePageManager")
@Transactional
public class OneTimePageManagerImpl implements OneTimePageManager {

    @Autowired
    private OneTimePageDao oneTimePageDao;

    @Override
    public void deleteOneTimePage(String pageId, String currentUser) {
        getOneTimePage(pageId, currentUser);
        // SQL 再绑定生成者，避免检查后记录变化导致越权删除。
        if (oneTimePageDao.deleteByCreator(pageId, currentUser) != 1) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.604.onetime_page_not_found", pageId));
        }
    }

    @Override
    public OneTimePage createOneTimePage(OneTimePage page, String currentUser) {
        if (StringUtils.isBlank(currentUser)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.onetime_page_owner_required"));
        }
        if (StringUtils.isBlank(page.getPageId())) {
            page.setPageId(UuidOpt.getUuidAsString22());
        }
        // creator 强制取自当前登录用户，忽略前端传入值
        page.setCreator(currentUser);
        if(StringUtils.isBlank(page.getPageType())){
            page.setPageType("P");
        }
        // relEntityId（发起人）若为空则默认取 currentUser
        if ("P".equals(page.getPageType()) && StringUtils.isBlank(page.getRelEntityId())) {
            page.setRelEntityId(currentUser);
        }
        if (page.getIsAccept() == null) {
            page.setIsAccept(false);
        }
        if (page.getCreateTime() == null) {
            page.setCreateTime(DatetimeOpt.currentUtilDate());
        }
        oneTimePageDao.saveNewObject(page);
        return page;
    }

    @Override
    @Transactional(readOnly = true)
    public OneTimePage getOneTimePage(String pageId, String currentUser) {
        OneTimePage page = oneTimePageDao.getObjectById(pageId);
        if (page == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.604.onetime_page_not_found", pageId));
        }
        assertCreator(page, currentUser);
        return page;
    }

    @Override
    @Transactional(readOnly = true)
    public List<OneTimePage> listMyOneTimePages(Map<String, Object> params, PageDesc pageDesc) {
        return oneTimePageDao.listObjectsByProperties(params, pageDesc);
    }

    @Override
    public OneTimePage acceptOneTimePage(String pageId, String currentUser) {
        OneTimePage page = getOneTimePage(pageId, currentUser);
        oneTimePageDao.markAccepted(pageId);
        page.setIsAccept(true);
        return page;
    }

    /**
     * 校验当前用户是否为页面生成者
     */
    private void assertCreator(OneTimePage page, String currentUser) {
        if (StringUtils.isBlank(currentUser) || !currentUser.equals(page.getCreator())) {
            throw new ObjectException(ResponseData.ERROR_UNAUTHORIZED,
                I18nSupport.getMessage("error.403.onetime_page_not_owner"));
        }
    }
}
