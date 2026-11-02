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
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.UserInfoManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;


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
     * optType: "操作类型：create(创建用户) | update(更新用户) | delete(删除用户) | changeStatus(启用/禁用用户) | resetPassword(重置密码) | changePassword(修改密码)",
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
     * - userInfo中其他要更新的字段（注意：userPin 会被剥离，密码变更只能走 resetPassword/changePassword）
     * - 只保存明确提供的非 null 持久化字段，省略 userOrder 不写入 getter 的默认排序值
     * 删除用户时必须包含：
     * - userInfo.userCode: 用户代码
     * - force: 是否物理删除
     * 启用/禁用用户（changeStatus）时必须包含：
     * - userInfo.userCode: 用户代码
     * - userInfo.userStatus: 用户状态 T(正常) | F(禁用)
     * 重置密码（resetPassword，管理员重置，用户首登需改密）时必须包含：
     * - userInfo.userCode: 用户代码
     * - userInfo.userPin: 新密码明文（由底层负责哈希，不回写不记录日志）
     * 修改密码（changePassword，用户自改，需校验旧密码）时必须包含：
     * - userInfo.userCode: 用户代码
     * - userInfo.oldUserPin: 旧密码明文
     * - userInfo.userPin: 新密码明文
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
                // 安全修复：剥离 userPin，防止 updateUserInfo 把明文密码落库；密码变更只能走 resetPassword/changePassword
                userInfoJson.remove("userPin");
                UserInfo userInfo = JSON.to(UserInfo.class, userInfoJson);
                if(StringUtils.isBlank(userInfo.getUserCode())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userCode"}, dataOptContext.getLocale()));
                }
                userInfo.setLastUpdator(dataOptContext.getCurrentUserCode());
                List<String> fields = new ArrayList<>();
                userInfoJson.forEach((field, value) -> {
                    if (value != null && !"userCode".equals(field) && !"lastUpdator".equals(field)) {
                        fields.add(field);
                    }
                });
                if (userInfo.getLastUpdator() != null) {
                    fields.add("lastUpdator");
                }
                userInfoManager.updateUserInfo(userInfo, fields);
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
            case "changeStatus" -> {
                String userCode = userInfoJson.getString("userCode");
                String userStatus = userInfoJson.getString("userStatus");
                if(StringUtils.isBlank(userCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userCode"}, dataOptContext.getLocale()));
                }
                if(StringUtils.isBlank(userStatus)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userStatus"}, dataOptContext.getLocale()));
                }
                // 走底层方法，保留对自助注册用户等合法性保护
                userInfoManager.changeUserStatus(userCode, userStatus);
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "resetPassword" -> {
                String userCode = userInfoJson.getString("userCode");
                String newPassword = userInfoJson.getString("userPin");
                if(StringUtils.isBlank(userCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userCode"}, dataOptContext.getLocale()));
                }
                if(StringUtils.isBlank(newPassword)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userPin"}, dataOptContext.getLocale()));
                }
                // changType=2 后台重置：底层负责密码哈希，并将 pwdExpiredTime 置为昨天，强制用户首登改密
                LoginDto loginDto = new LoginDto();
                loginDto.setUserCode(userCode);
                loginDto.setNewPassword(newPassword);
                userInfoManager.changeUserPassword(loginDto, 2);
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "changePassword" -> {
                String userCode = userInfoJson.getString("userCode");
                String oldPassword = userInfoJson.getString("oldUserPin");
                String newPassword = userInfoJson.getString("userPin");
                if(StringUtils.isBlank(userCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userCode"}, dataOptContext.getLocale()));
                }
                if(StringUtils.isBlank(oldPassword)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"oldUserPin"}, dataOptContext.getLocale()));
                }
                if(StringUtils.isBlank(newPassword)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"userPin"}, dataOptContext.getLocale()));
                }
                // changType=1 用户自改：底层校验旧密码，再哈希写入新密码
                LoginDto loginDto = new LoginDto();
                loginDto.setUserCode(userCode);
                loginDto.setPassword(oldPassword);
                loginDto.setNewPassword(newPassword);
                userInfoManager.changeUserPassword(loginDto, 1);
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
