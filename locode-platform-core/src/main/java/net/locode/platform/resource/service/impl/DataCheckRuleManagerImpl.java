package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.dao.DataCheckRuleDao;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.service.DataCheckRuleManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * @author tian_y
 * @author codefan@sina.com
 */
@Service("dataCheckRuleManager")
public class DataCheckRuleManagerImpl implements DataCheckRuleManager {

    @Autowired
    private DataCheckRuleDao dataCheckRuleDao;

    @Override
    public void saveNewObject(DataCheckRule checkRule) {
        dataCheckRuleDao.saveNewObject(checkRule);
    }

    @Override
    public DataCheckRule getObjectById(String ruleId) {
        return dataCheckRuleDao.getObjectById(ruleId);
    }

    @Override
    public int updateObject(DataCheckRule checkRule) {
        return dataCheckRuleDao.updateObject(checkRule);
    }

    @Override
    public int deleteObjectById(String ruleId) {
        return dataCheckRuleDao.deleteObjectById(ruleId);
    }

    @Override
    public List<DataCheckRule> listObjectsByProperties(Map<String, Object> properties){
        return dataCheckRuleDao.listObjectsByProperties(properties);
    }

    @Override
    public JSONArray listObjectsByPropertiesAsJson(Map<String, Object> properties, PageDesc pageDesc) {
        return dataCheckRuleDao.listObjectsByPropertiesAsJson(properties, pageDesc);
    }
}
