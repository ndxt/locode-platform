package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.service.RolePowerManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;


/**
 * type: userRoleQ
     * 用户角色维护组件
 *    完成用户角色关系的增删功能
 * @author codefan@sina.com
 */
@Service("userRoleOperation")
public class UserRoleQueryOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UserRoleQueryOperation.class);

    @Autowired
    private RolePowerManager rolePowerManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 用户角色查询，只能查询一个用户的角色
     * queryType: "topUnit 查询当前租户下的角色，application 查询当前应用下的角色",
     * userCode: "用户代码"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 返回用户的角色列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String queryType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "queryType", "topUnit");
        String topUnit = dataOptContext.fetchTopUnit();
        String userCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "userCode", null);
        if(StringUtils.isBlank(userCode)){
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"userCode"}, dataOptContext.getLocale()));
        }
        return switch (queryType) {
            case "topUnit" -> {
                JSONArray userRoles = rolePowerManager.listUserRoleInfoByUser(topUnit,
                        null, userCode);
                bizModel.putDataSet(bizOptNode.getId(), userRoles);
                yield BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(userRoles));
            }
            case "application" -> {
                String applicationId = dataOptContext.getOptApiInfo() == null ? null : dataOptContext.getOptApiInfo().getApplicationId();
                if (StringUtils.isBlank(applicationId)) {
                    yield ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"applicationId"}, dataOptContext.getLocale()));
                }
                JSONArray userRoles = rolePowerManager.listUserRoleInfoByUser(topUnit,
                        applicationId, userCode);
                bizModel.putDataSet(bizOptNode.getId(), userRoles);
                yield BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(userRoles));
            }
            default -> {
                logger.error("Unknown operation type: {}", queryType);
                yield ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.703.invalid_operation_type", new Object[]{queryType}, dataOptContext.getLocale()));
            }
        };
    }
}
