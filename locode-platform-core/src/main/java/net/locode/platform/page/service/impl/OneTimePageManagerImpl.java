package net.locode.platform.page.service.impl;

import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.algorithm.DatetimeOpt;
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

@Service("oneTimePageManager")
@Transactional
public class OneTimePageManagerImpl implements OneTimePageManager {

    @Autowired
    private OneTimePageDao oneTimePageDao;

    @Override
    public OneTimePage createOneTimePage(OneTimePage page) {
        if (StringUtils.isBlank(page.getPageId())) {
            page.setPageId(UuidOpt.getUuidAsString22());
        }
        if (StringUtils.isBlank(page.getRelEntityId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.onetime_page_owner_required"));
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
    public OneTimePage getOneTimePage(String pageId) {
        OneTimePage page = oneTimePageDao.getObjectById(pageId);
        if (page == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.604.onetime_page_not_found", pageId));
        }
        return page;
    }

    @Override
    @Transactional(readOnly = true)
    public List<OneTimePage> listByRelEntityId(String relEntityId) {
        return oneTimePageDao.listByRelEntityId(relEntityId);
    }

    @Override
    public OneTimePage acceptOneTimePage(String pageId) {
        OneTimePage page = getOneTimePage(pageId);
        oneTimePageDao.markAccepted(pageId);
        page.setIsAccept(true);
        return page;
    }
}
