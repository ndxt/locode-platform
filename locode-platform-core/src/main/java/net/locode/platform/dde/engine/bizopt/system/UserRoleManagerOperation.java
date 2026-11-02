package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.service.RolePowerManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;


/**
 * type: userRoleM
     * 用户角色维护组件
 *    完成用户角色关系的增删功能
 * @author codefan@sina.com
 */
@Service("userRoleManagerOperation")
public class UserRoleManagerOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UserRoleManagerOperation.class);

    @Autowired
    private RolePowerManager rolePowerManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 用户角色维护操作
     * optType: "操作类型：create(创建用户角色关系) | delete(删除用户角色关系)",
     * userRole:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * }
     *--------------------------------------------------------------------------------------------------------------
     * 创建用户角色关系时必须包含：
     * - userRole: 用户角色关系信息（userCode, roleCode）
     * - topUnit 从上下文自动获取
     * - 重复保存保留原创建者和创建时间，仍可按原语义更新备注
     * 删除用户角色关系时必须包含：
     * - userRole.userCode: 用户代码
     * - userRole.roleCode: 角色代码
     * - 关系不存在时直接返回，不因重复撤销报错
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 操作成功的数量
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "unknown");
        JSONObject userRoleJson = OptNodeParamUtil.getJsonObjectParam(bizOptNode, varTrans, "userRole");
        if(userRoleJson == null){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"userRole"}, dataOptContext.getLocale()));
        }
        String topUnit = dataOptContext.fetchTopUnit();

        return switch (optType) {
            case "create" -> {
                UserRole userRole = JSON.to(UserRole.class, userRoleJson);
                if(StringUtils.isBlank(userRole.getUserCode())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"userCode"}, dataOptContext.getLocale()));
                }
                if(StringUtils.isBlank(userRole.getRoleCode())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"roleCode"}, dataOptContext.getLocale()));
                }
                userRole.setCreator(dataOptContext.getCurrentUserCode());
                userRole.setTopUnit(topUnit);
                rolePowerManager.saveUserRole(userRole);
                bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(userRole));
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "delete" -> {
                String userCode = userRoleJson.getString("userCode");
                String roleCode = userRoleJson.getString("roleCode");
                if(StringUtils.isBlank(userCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"userCode"}, dataOptContext.getLocale()));
                }
                if(StringUtils.isBlank(roleCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"roleCode"}, dataOptContext.getLocale()));
                }
                rolePowerManager.deleteUserRole(userCode, roleCode);
                bizModel.putDataSet(bizOptNode.getId(), userRoleJson);
                yield BizOptUtil.createResponseSuccessData(1);
            }
            default -> {
                logger.error("Unknown operation type: {}", optType);
                yield ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.703.invalid_operation_type", new Object[]{optType}, dataOptContext.getLocale()));
            }
        };
    }
}
