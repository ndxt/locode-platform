package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.userunitengine.ObjectUserUnitTranslate;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.resource.po.RoleFormula;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserInfoManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.text.StringEscapeUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * type: userFilter
     * 用户过滤操作
 * 根据用户表达式或属性过滤用户列表
 *
 * @author zhf
 */
@Service("userFilterOperation")
public class UserFilterOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UserFilterOperation.class);

    @Autowired
    private UserInfoManager userInfoManager;

    @Autowired
    private RoleFormulaDao roleFormulaDao;

    @Autowired
    private MessageSource messageSource;
    /**
     * 用户过滤操作
     * filterType: "过滤类型：properties(按属性查询) | express(表达式过滤) | roleFormula（内置权限表达式）",
     * userFilter: "用户过滤表达式，支持模板变量 queryType = express",
     * propertyFilter: {//"用户属性过滤，支持模板变量 queryType = properties",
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
     * @param bizModel       业务模型数据
     * @param bizOptNode     操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 过滤后的用户列表或单个用户信息
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String topUnit = dataOptContext.fetchTopUnit();
        String filterType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "filterType", "express");
        List<UserInfo> userList = null;
        if ("properties".equals(filterType)) {
            Map<String, Object> propertyFilter = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "propertyFilter");
            propertyFilter.put("topUnit", topUnit);
            userList = userInfoManager.listUsersByProperties(propertyFilter);
        } else if(Strings.CS.equalsAny(filterType, "express", "roleFormula")){
            String userFilter = null;
            if("roleFormula".equals(filterType)){
                String formulaCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "formulaCode", null);
                if(StringUtils.isNotBlank(formulaCode)){
                    RoleFormula flowRole =roleFormulaDao.getFormulaByCode(topUnit, formulaCode);
                    if(flowRole!=null){
                        userFilter = flowRole.getRoleFormula();
                    }
                }
            } else {
                userFilter = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "userFilter", null);
            }
            if (StringUtils.isBlank(userFilter)) {
                logger.error("User filter expression is required");
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new Object[]{"userFilter"}, dataOptContext.getLocale()));
            }

            Map<String, Object> calcParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "calcParams");
            Set<String> userCodes = SysUserFilterEngine.calcSystemOperators(
                    StringEscapeUtils.unescapeHtml4(userFilter),
                    topUnit,
                    null,
                    null,
                    null,
                    new ObjectUserUnitTranslate(calcParams)
            );

            if (userCodes != null && !userCodes.isEmpty()) {
                userList = userInfoManager.listUsersByCodes(userCodes);
            }
        }
        if (userList == null || userList.isEmpty()) {
            logger.debug("No user found matching filter: {} " , JSON.toJSONString(bizOptNode));
            return BizOptUtil.createResponseSuccessData(0);
        }
        bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(userList));
        return BizOptUtil.createResponseSuccessData(userList.size());
    }
}
