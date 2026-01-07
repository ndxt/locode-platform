package net.locode.platform.resource.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.resource.po.RoleFormula;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * @ClassName FlowRoleDao
 * @Date 2019/7/22 15:54
 * @Version 1.0
 */
@Repository
public class RoleFormulaDao extends BaseDaoImpl<RoleFormula, String> {

    /**
     * 读取工作定义的业务操作
     * @return Map String, String
     */
    public Map<String, String> listRoleFormulaMap(String topUnit) {
        List<RoleFormula> flowRoles = this.listObjectsByProperties(CollectionsOpt.createHashMap("topUnit", topUnit));
        Map<String, String> roleMap = new HashMap<>();
        for (RoleFormula flowRole : flowRoles) {
            roleMap.put(flowRole.getFormulaCode(), flowRole.getFormulaName());
        }
        return roleMap;
    }
    public RoleFormula getFormulaByCode(String formulaCode) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap("formulaCode", formulaCode));
    }

    public RoleFormula getFormulaByCode(String topUnit, String formulaCode) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "formulaCode", formulaCode));
    }

    public void updateSourceId(String topUnit) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_role_formula set SOURCE_ID = FORMULA_CODE where TOP_UNIT = ? and SOURCE_ID is null",
                new Object[]{topUnit});
    }

    public List<RoleFormula> listFormulasByTopUnit(String topUnit) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("topUnit", topUnit));
    }

    public String findTopUnit(String formulaCode) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select TOP_UNIT from f_role_formula where FORMULA_CODE = ?",
                new Object[]{formulaCode}));
    }

    public String findSimilarFormula(String topUnit, String sourceId, String formulaName) {
        String formulaCode = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select FORMULA_CODE from f_role_formula where TOP_UNIT = ? and SOURCE_ID = ?",
                new Object[]{topUnit, sourceId}));
        if(StringUtils.isNotBlank(formulaCode)){
            return formulaCode;
        }
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select FORMULA_CODE from f_role_formula where TOP_UNIT = ? and SOURCE_ID is null and FORMULA_NAME = ?",
                new Object[]{topUnit, formulaName}));
    }
}
