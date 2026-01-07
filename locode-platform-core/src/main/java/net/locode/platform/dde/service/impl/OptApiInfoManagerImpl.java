package net.locode.platform.dde.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;
import java.util.Map;

@Service("optApiInfoManager")
@Transactional
public class OptApiInfoManagerImpl implements OptApiInfoManager {

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Override
    public OptApiInfo getOptApiInfo(String optApiId) {
        return optApiInfoDao.getObjectById(optApiId);
    }

    @Override
    public Date getApiPublishTime(String optApiId) {
        return optApiInfoDao.getApiPublishTime(optApiId);
    }

    @Override
    public OptApiDraft getOptApiDraft(String optApiId) {
        return optApiDraftDao.getObjectById(optApiId);
    }

    @Override
    public OptApiDraft createOptApiDraft(OptApiDraft apiDraft) {
        if (StringUtils.isBlank(apiDraft.getOptApiId())) {
            apiDraft.setOptApiId(UuidOpt.getUuidAsString22());
        }
        Date now = DatetimeOpt.currentUtilDate();
        apiDraft.setCreateTime(now);
        apiDraft.setLastUpdateTime(now);
        optApiDraftDao.saveNewObject(apiDraft);
        return apiDraft;
    }

    @Override
    public OptApiDraft saveOptApiDraft(OptApiDraft apiDraft) {
        if (StringUtils.isBlank(apiDraft.getOptApiId())) {
            return createOptApiDraft(apiDraft);
        } else {
            return updateOptApiDraft(apiDraft);
        }
    }

    @Override
    public OptApiDraft updateOptApiDraft(OptApiDraft apiDraft) {
        apiDraft.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        optApiDraftDao.updateObject(apiDraft);
        return apiDraft;
    }

    @Override
    public void deleteOptApiDraft(String optApiId) {
        optApiDraftDao.deleteObjectById(optApiId);
    }

    @Override
    public OptApiInfo publishOptApiDraft(String optApiId, String optUser) {
        OptApiDraft apiDraft = optApiDraftDao.getObjectById(optApiId);
        if (apiDraft == null) {
            return null;
        }
        
        // 检查是否已存在发布的API
        OptApiInfo existingInfo = optApiInfoDao.getObjectById(optApiId);
        OptApiInfo apiInfo;
        
        if (existingInfo != null) {
            // 更新现有的API定义
            apiInfo = existingInfo;
        } else {
            // 创建新的API定义
            apiInfo = new OptApiInfo();
            apiInfo.setOptApiId(optApiId);
        }
        
        // 从草稿复制内容到正式定义
        apiInfo.setOptName(apiDraft.getOptName());
        apiInfo.setTopUnit(apiDraft.getTopUnit());
        apiInfo.setApplicationId(apiDraft.getApplicationId());
        apiInfo.setModuleId(apiDraft.getModuleId());
        apiInfo.setOptDesc(apiDraft.getOptDesc());
        apiInfo.setRouteUrl(apiDraft.getRouteUrl());
        apiInfo.setOptOrder(apiDraft.getOptOrder());
        apiInfo.setDataOptDescJson(apiDraft.getDataOptDescJson());
        apiInfo.setExtProps(apiDraft.getExtProps());
        apiInfo.setSchemaProps(apiDraft.getSchemaProps());
        apiInfo.setTaskType(apiDraft.getTaskType());
        apiInfo.setTaskCron(apiDraft.getTaskCron());
        apiInfo.setOptStatus(apiDraft.getOptStatus());
        apiInfo.setNeedRollback(apiDraft.getNeedRollback());
        apiInfo.setBufferFreshPeriod(apiDraft.getBufferFreshPeriod());
        apiInfo.setBufferFreshPeriodType(apiDraft.getBufferFreshPeriodType());
        apiInfo.setLogLevel(apiDraft.getLogLevel());
        apiInfo.setDeleted(apiDraft.isDeleted());
        apiInfo.setRequestBodyType(apiDraft.getRequestBodyType());
        apiInfo.setFallBackLevel(apiDraft.getFallBackLevel());
        apiInfo.setApiTag(apiDraft.getApiTag());
        apiInfo.setSourceId(apiDraft.getSourceId());
        
        Date now = DatetimeOpt.currentUtilDate();
        apiInfo.setPublishTime(now);
        apiInfo.setLastUpdator(optUser);
        apiInfo.setLastUpdateTime(now);
        
        if (existingInfo != null) {
            optApiInfoDao.updateObject(apiInfo);
        } else {
            apiInfo.setCreator(optUser);
            apiInfo.setCreateTime(now);
            optApiInfoDao.saveNewObject(apiInfo);
        }
        
        return apiInfo;
    }

    @Override
    public List<OptApiDraft> listOptApiDraftsByApplication(String applicationId) {
        return optApiDraftDao.listApisByApplicationId(applicationId);
    }

    @Override
    public List<OptApiDraft> listOptApiDraftsByModule(String moduleId) {
        return optApiDraftDao.listApisByModuleId(moduleId);
    }

    @Override
    public List<OptApiDraft> listOptApiDrafts(Map<String, Object> filterMap) {
        return optApiDraftDao.listObjectsByProperties(filterMap);
    }

    @Override
    public List<OptApiInfo> listOptApiInfosByApplication(String applicationId) {
        return optApiInfoDao.listApisByApplicationId(applicationId);
    }

    @Override
    public List<OptApiInfo> listOptApiInfosByModule(String moduleId) {
        return optApiInfoDao.listApisByModuleId(moduleId);
    }

    @Override
    public List<OptApiInfo> listOptApiInfos(Map<String, Object> filterMap) {
        return optApiInfoDao.listObjectsByProperties(filterMap);
    }
}
