package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dto.LoginContext;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.service.UserInfoManager;
import net.locode.platform.system.utils.LoginSessionHelper;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * type: sessionData
     * 会话数据操作组件
 * 支持登录、登出、踢人、修改会话数据
 * @author codefan@sina.com
 */
@Service("sessionDataOperation")
public class SessionDataOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(SessionDataOperation.class);

    @Autowired
    private LoginInfoDao loginInfoDao;

    @Autowired
    private UserInfoManager userInfoManager;

    @Autowired
    private UserAuthManager userAuthManager;

    @Autowired
    private SessionDataManager sessionDataManager;

    @Autowired
    private MessageSource messageSource;
    /**
     * 会话数据操作
     * optType: "操作类型：login(登录) | logout(登出) | kickOthers(踢掉其他会话) | sessionData(修改会话数据)",
     * userId: "用户ID（登录名 loginName 、用户代码 userCode、 电话号码 phoneNumber、 emailId），用于login操作",
     * sessionData: "会话数据JSON，用于sessionData操作",
     * targetUserCode: "可选，仅 kickOthers 有效；不填=踢当前操作者其他设备会话（默认，向后兼容），填写=管理员强制踢该用户全部会话"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 操作成功与否
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String sessionDataType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "sessionData");
        HttpServletRequest request = getCurrentRequest();
        if(request == null && !sessionDataType.equals("sessionData")){
            logger.warn("Cannot perform session operation without HTTP request");
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new Object[]{"HTTP request"}, dataOptContext.getLocale()));
        }

        return switch (sessionDataType) {
            case "logout" -> handleLogout(request, dataOptContext);
            case "kickOthers" -> handleKickOthers(bizOptNode, varTrans, dataOptContext);
            case "login" -> handleLogin(bizOptNode, varTrans, request, dataOptContext);
            case "sessionData" -> handleSessionData(bizModel, bizOptNode, varTrans, request, dataOptContext);
            default -> {
                logger.error("Unknown operation type: {}", sessionDataType);
                yield ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.703.invalid_operation_type", new Object[]{sessionDataType}, dataOptContext.getLocale()));
            }
        };
    }

    private ResponseData handleLogout(HttpServletRequest request, DataOptContext dataOptContext) {
        if(request == null){
            return BizOptUtil.createResponseSuccessData(0);
        }
        SessionDataUtils.clearSessionData(request);
        logger.debug("User logged out successfully");
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleKickOthers(OptNode bizOptNode, BizModelJSONTransform varTrans, DataOptContext dataOptContext) {
        // 可选 targetUserCode：不填=踢当前操作者其他设备会话（默认，向后兼容）；填写=管理员强制踢该用户全部会话
        String targetUserCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "targetUserCode", null);
        if (StringUtils.isNotBlank(targetUserCode)) {
            // 传一个不存在的 exceptSessionId，等价于踢该用户的全部会话
            sessionDataManager.kickOtherSessionByName(targetUserCode, "FORCE_LOGOUT_ALL");
            logger.info("Admin kicked all sessions for user: {}", targetUserCode);
        } else {
            String sessionId = dataOptContext.getSessionId();
            String userCode = dataOptContext.getCurrentUser().getUserCode();
            sessionDataManager.kickOtherSessionByName(userCode, sessionId);
            logger.debug("Kicked other sessions for user: {}", userCode);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleLogin(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                     HttpServletRequest request, DataOptContext dataOptContext) {
        String userId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "userId", null);
        if (StringUtils.isBlank(userId)) {
            return ResponseData.makeErrorMessage(
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{"userId"}, dataOptContext.getLocale()));
        }

        UserInfo userInfo = userInfoManager.getUserByCode(userId);
        if (userInfo == null) {
            userInfo = userAuthManager.fetchLoginUser(userId);
        }

        if (userInfo == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new Object[]{userId}, dataOptContext.getLocale()));
        }
        if(request != null) {
            LoginContext ctx = LoginContext.builder()
                    .loginSource("API_COM")
                    .autoLogin(false)
                    .topUnit(dataOptContext.fetchTopUnit())
                    .applicationId(dataOptContext.getOptApiInfo().getApplicationId())
                    .methodCode(ConstValueRepo.USER_LOGIN_TYPE_THIRD_APP)
                    .authLevel(1)
                    .build();
            LoginSessionHelper.completeLogin(request, userInfo, ctx, sessionDataManager, loginInfoDao);
        }
        logger.debug("User logged in: {}", userInfo.getUserCode());
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleSessionData(BizModel bizModel, OptNode bizOptNode,
                                           BizModelJSONTransform varTrans,
                                           HttpServletRequest request, DataOptContext dataOptContext) {
        JSONObject sessionJson = OptNodeParamUtil.getJsonObjectParam(bizOptNode, varTrans, "sessionData");
        if (sessionJson == null) {
            return ResponseData.makeErrorMessage(
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{"sessionData"}, dataOptContext.getLocale()));
        }

        UserInfo userInfo = sessionJson.toJavaObject(UserInfo.class);
        if(request != null) {
            SessionDataUtils.setSessionUser(request, userInfo);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    private HttpServletRequest getCurrentRequest() {
        try {
            ServletRequestAttributes attributes =
                (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
            return attributes != null ? attributes.getRequest() : null;
        } catch (IllegalStateException e) {
            return null;
        }
    }
}
