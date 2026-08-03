package net.locode.platform.resource.service;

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

    /**
     * 按规则 ID 批量查询，并在 SQL 层限定租户边界：普通租户读取本租户 + system 公共规则，
     * system 租户只读 system；topUnit 为空时不返回任何规则。
     * @param ruleIds 规则Ids
     * @param topUnit 当前租户
     * @return 校验规则列表
     */
    List<DataCheckRule> listRulesByIdsForExecution(Collection<String> ruleIds, String topUnit);

    List<DataCheckRule> listRulesByTopUnitWithSystem(String topUnit);

    List<DataCheckRule> listRulesByFilter(String topUnit, Map<String, Object> filterMap, PageDesc pageDesc);

}
