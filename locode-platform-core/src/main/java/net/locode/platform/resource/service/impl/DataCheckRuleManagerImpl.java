package net.locode.platform.resource.service.impl;

import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.DataCheckRuleDao;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.service.DataCheckRuleManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * @author tian_y
 * @author codefan@sina.com
 */
@Service("dataCheckRuleManager")
@Transactional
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

    /**
     * 查询校验规则
     * @param ruleIds 规则Ids
     * @return 校验规则列表
     */
    @Override
    public List<DataCheckRule> listRulesByIds(Collection<String> ruleIds){
        return dataCheckRuleDao.listObjectsByProperties(Map.of("ruleId_in",ruleIds));
    }

    /**
     * 按规则 ID 批量查询，并在 SQL 层限定租户边界：普通租户可读取本租户与 system 公共规则；
     * system 租户只能读取 system 规则；topUnit 为空时不返回任何规则。
     */
    @Override
    public List<DataCheckRule> listRulesByIdsForExecution(Collection<String> ruleIds, String topUnit){
        if (ruleIds == null || ruleIds.isEmpty() || StringUtils.isBlank(topUnit)) {
            return List.of();
        }
        Map<String, Object> filter = new HashMap<>();
        filter.put("ruleId_in", ruleIds);
        if (ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit)) {
            filter.put("topUnit", topUnit);
        } else {
            filter.put("topUnit_in", new String[]{topUnit, ConstValueRepo.SYSTEM_TENANT_TOP_UNIT});
        }
        return dataCheckRuleDao.listObjectsByProperties(filter);
    }

    @Override
    public List<DataCheckRule> listRulesByTopUnitWithSystem(String topUnit) {
        return dataCheckRuleDao.listRulesByTopUnitWithSystem(topUnit);
    }

    @Override
    public List<DataCheckRule> listRulesByFilter(String topUnit, Map<String, Object> filterMap, PageDesc pageDesc) {
        if(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit)){
            filterMap.put("topUnit", topUnit);
        }else {
            filterMap.remove("topUnit");
            filterMap.put("topUnit_in", new String[]{topUnit, ConstValueRepo.SYSTEM_TENANT_TOP_UNIT});
            filterMap.put(GeneralJsonObjectDao.SELF_ORDER_BY,"topUnit");
        }
        return dataCheckRuleDao.listObjectsByProperties(filterMap, pageDesc);
    }

    public List<DataCheckRule> fetchTableCheckRules(String tableId) {
        return null;
    }
}
