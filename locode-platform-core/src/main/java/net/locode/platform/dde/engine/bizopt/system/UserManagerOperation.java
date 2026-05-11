package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.UserInfoManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;


/**
 * type: userManager
     * 用户维护组件
 *    完成用户的增删改功能
 * @author codefan@sina.com
 */
@Service("userManagerOperation")
public class UserManagerOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UserManagerOperation.class);

    @Autowired
    private UserInfoManager userInfoManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 用户维护操作
     * optType: "操作类型：create(创建用户) | update(更新用户) | delete(删除用户)",
     * force: "true | false 删除类型：true 物理删除 | false 逻辑删除，默认false，仅 optType=delete 时有效",
     * userInfo:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * }
     * userUnit:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * }
     *--------------------------------------------------------------------------------------------------------------
     * 创建用户时必须包含：
     * - userInfo: 用户基本信息（userName, loginName, phoneNumber/emailId等）
     * - userUnit: 用户机构关系（unitCode, topUnit等）
     * 更新用户时必须包含：
     * - userInfo.userCode: 用户代码
     * - userInfo中其他要更新的字段
     * 删除用户时必须包含：
     * - userInfo.userCode: 用户代码
     * - force: 是否物理删除
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 操作成功的用户数量
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "unknown");
        JSONObject userInfoJson = OptNodeParamUtil.getJsonObjectParam(bizOptNode, varTrans, "userInfo");
        if(userInfoJson == null){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"userInfo"}, dataOptContext.getLocale()));
        }
        String topUnit = dataOptContext.fetchTopUnit();

        return switch (optType) {
            case "create" -> {
                JSONObject userUnitJson = OptNodeParamUtil.getJsonObjectParam(bizOptNode, varTrans, "userUnit");
                if(userUnitJson == null){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userUnit"}, dataOptContext.getLocale()));
                }

                UserInfo userInfo = JSON.to(UserInfo.class, userInfoJson);
                if(StringUtils.isBlank(userInfo.getUserName())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userName"}, dataOptContext.getLocale()));
                }

                UserUnit userUnit = JSON.to(UserUnit.class, userUnitJson);
                userUnit.setTopUnit(topUnit);
                if(StringUtils.isBlank(userUnit.getUnitCode())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"unitCode"}, dataOptContext.getLocale()));
                }
                String currentUserCode = dataOptContext.getCurrentUserCode();
                userUnit.setLastUpdator(currentUserCode);
                userInfo.setCreator(currentUserCode);
                userInfo.setLastUpdator(currentUserCode);
                UserInfo createdUser = userInfoManager.createUser(userInfo, userUnit);
                bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(createdUser));
                //logger.debug("User created successfully: {}", createdUser.getUserCode());
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "update" -> {
                UserInfo userInfo = JSON.to(UserInfo.class, userInfoJson);
                if(StringUtils.isBlank(userInfo.getUserCode())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userCode"}, dataOptContext.getLocale()));
                }
                userInfo.setLastUpdator(dataOptContext.getCurrentUserCode());
                userInfoManager.updateUserInfo(userInfo);
                bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(userInfo));
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "delete" -> {
                boolean force = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "force", false);
                String userCode = userInfoJson.getString("userCode");
                if(StringUtils.isBlank(userCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userCode"}, dataOptContext.getLocale()));
                }
                userInfoManager.deleteUser(topUnit, userCode, force);
                bizModel.putDataSet(bizOptNode.getId(), userInfoJson);
                yield BizOptUtil.createResponseSuccessData(1);
            }
            default -> {
                logger.error("Unknown operation type: {}", optType);
                yield ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.703.invalid_operation_type", new String[]{optType}, dataOptContext.getLocale()));
            }
        };
    }
}
