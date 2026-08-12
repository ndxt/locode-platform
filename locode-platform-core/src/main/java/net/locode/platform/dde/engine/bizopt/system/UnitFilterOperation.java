package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.userunitengine.ObjectUserUnitTranslate;
import net.locode.platform.framework.userunitengine.SysUnitFilterEngine;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.resource.po.RoleFormula;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.service.OrganizeManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * type: unitFilter
     * 机构过滤操作
 * 根据机构表达式过滤机构列表
 *
 * @author zhf
 */
@Service("unitFilterOperation")
public class UnitFilterOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UnitFilterOperation.class);

    @Autowired
    private OrganizeManager organizeManager;

    @Autowired
    private RoleFormulaDao roleFormulaDao;

    @Autowired
    private MessageSource messageSource;

    /**
     * 机构过滤操作
     * filterType: "查询方式：express | properties | roleFormula ,表达式、关键字、属性过滤"
     * unitFilter: "机构过滤表达式，支持模板变量 queryType = express",
     * propertyFilter: {//"机构属性过滤，支持模板变量 queryType = properties",
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "属性名 支持 _lk ，_in 等后缀，默认 _eq"，
     *        value: "过滤条件",
     *      }
     *    ]
     * }，
     * formulaCode: // "角色公式ID， queryType = roleFormula ",
     * calcParams :{ // "参数列表，支持模板变量 queryType = roleFormula | express",
     *    "__type__": "list-as-map",
     *   "value": [
     *    {  key: "参数名"，
     *       value: "参数值",
     *     }
     *   ]
     *}，
     * includeSubUnits: "true | false 是否包含子机构",
     * includeUsers : "true | false 是否包含用户列表",
     * asTree: "true | false 是否返回树形结构"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 过滤后的机构列表、树 或者 单个机构
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        boolean isIncludeSubUnits = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "includeSubUnits", false);
        boolean isIncludeUsers = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "includeUsers", false);
        boolean isAsTree = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "asTree", false);
        String topUnit = dataOptContext.fetchTopUnit();
        String filterType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "filterType", "express");
        JSONArray unitArray = null;
        if("properties".equals(filterType)) {
            Map<String, Object> propertyFilter = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "propertyFilter");
            if (propertyFilter == null || propertyFilter.isEmpty()) {
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new Object[]{"propertyFilter"}, dataOptContext.getLocale()));
            }
            List<UnitInfo> unitInfos = organizeManager.listUnitInfosByParams(topUnit, propertyFilter);
            if (unitInfos != null) {
                if (isIncludeSubUnits) {
                    unitArray = organizeManager.listSubUnitAsJSONArray(topUnit,
                            CollectionsOpt.mapCollectionToList(unitInfos, UnitInfo::getUnitCode),
                            isIncludeUsers, isAsTree);
                } else {
                    unitArray = organizeManager.mapUnitListToJsonArray(unitInfos, isIncludeUsers);
                }
            }
        } else if(Strings.CS.equalsAny(filterType, "express", "roleFormula")){
            String unitFilter = null;
            if("roleFormula".equals(filterType)){
                String formulaCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "formulaCode", null);
                if(StringUtils.isNotBlank(formulaCode)){
                    RoleFormula flowRole =roleFormulaDao.getFormulaByCode(topUnit, formulaCode);
                    if(flowRole!=null){
                        unitFilter = flowRole.getRoleFormula();
                    }
                }
            } else {
                unitFilter = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "unitFilter", null);
            }

            if (StringUtils.isBlank(unitFilter)) {
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new Object[]{"unitFilter"}, dataOptContext.getLocale()));
            }
            Map<String, Object> calcParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "calcParams");
            Set<String> units = SysUnitFilterEngine.calcSystemUnitsByExp(unitFilter,
                    topUnit, null, new ObjectUserUnitTranslate(calcParams));
            if (units != null && !units.isEmpty()) {
                if (isIncludeSubUnits) {
                    unitArray = organizeManager.listSubUnitAsJSONArray(topUnit, units,
                            isIncludeUsers, isAsTree);
                } else {
                    List<UnitInfo> unitInfos = organizeManager.listUnitInfosByCodes(units);
                    unitArray = organizeManager.mapUnitListToJsonArray(unitInfos, isIncludeUsers);
                }
            }
        }
        if (unitArray == null || unitArray.isEmpty()) {
            logger.debug("No units found matching filter: {} " , JSON.toJSONString(bizOptNode));
            return BizOptUtil.createResponseSuccessData(0);
        }
        bizModel.putDataSet(bizOptNode.getId(), unitArray);
        return BizOptUtil.createResponseSuccessData(unitArray.size());
    }
}
