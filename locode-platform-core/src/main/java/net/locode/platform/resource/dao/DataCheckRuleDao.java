package net.locode.platform.resource.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.po.DataCheckRule;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository("dataCheckRuleDao")
public class DataCheckRuleDao extends BaseDaoImpl<DataCheckRule, String> {

    public List<DataCheckRule> listRulesByTopUnit(String topUnit) {
        return this.listObjectsByProperties(Map.of("topUnit", topUnit));
    }

    public String findTopUnit(String ruleId) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select TOP_UNIT from F_DATA_CHECK_RULE where RULE_ID = ?",
                new Object[]{ruleId}));
    }

    public void updateSourceId(String topUnit) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_DATA_CHECK_RULE set source_id = RULE_ID where TOP_UNIT = ? and source_id is null",
                new Object[]{topUnit});
    }

    public String findSimilarRule(String topUnit, String sourceId, String ruleName) {
        String ruleId = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select RULE_ID from F_DATA_CHECK_RULE where TOP_UNIT = ? and SOURCE_ID = ?",
                new Object[]{topUnit, sourceId}));
        if(StringUtils.isNotBlank(ruleId)){
            return ruleId;
        }
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select RULE_ID from F_DATA_CHECK_RULE where TOP_UNIT = ? and SOURCE_ID is null and RULE_NAME = ?",
                new Object[]{topUnit, ruleName}));
    }

    public List<DataCheckRule> listRulesByTopUnitWithSystem(String topUnit) {
        if(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit)){
            return this.listRulesByTopUnit(topUnit);
        }
        return this.listObjectsByProperties(Map.of("topUnit_in",
                new String[]{topUnit, ConstValueRepo.SYSTEM_TENANT_TOP_UNIT}));
    }

    public List<DataCheckRule> listRulesByTopUnitWithSystem(String topUnit, PageDesc pageDesc) {
        if(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit)){
            return this.listObjectsByProperties(Map.of("topUnit", topUnit), pageDesc);
        }
        return this.listObjectsByProperties(Map.of("topUnit_in",
                new String[]{topUnit, ConstValueRepo.SYSTEM_TENANT_TOP_UNIT}), pageDesc);
    }
}
