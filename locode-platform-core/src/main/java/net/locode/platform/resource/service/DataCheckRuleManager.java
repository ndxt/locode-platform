package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.DataCheckRule;

import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * 数据校验规则服务
 * @author tian_y
 */
public interface DataCheckRuleManager {
    /**
     * 保存数据校验规则
     * @param checkRule 校验规则
     */
    void saveNewObject(DataCheckRule checkRule);

    /**
     * 获取校验规则
     * @param ruleId 规则id
     * @return 校验规则
     */
    DataCheckRule getObjectById(String ruleId);

    /**
     * 更新数据校验规则
     * @param checkRule 校验规则
     * @return 更新结果
     */
    int updateObject(DataCheckRule checkRule);

    /**
     * 删除校验规则
     * @param ruleId 规则id
     * @return 删除结果
     */
    int deleteObjectById(String ruleId);

    /**
     * 查询校验规则
     * @param ruleIds 规则Ids
     * @return 校验规则列表
     */
    List<DataCheckRule> listRulesByIds(Collection<String> ruleIds);

    List<DataCheckRule> listRulesByTopUnitWithSystem(String topUnit);

    List<DataCheckRule> listRulesByFilter(String topUnit, Map<String, Object> filterMap, PageDesc pageDesc);

}
