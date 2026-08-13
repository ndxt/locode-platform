package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserInfoManager;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;

/**
 * UserManagerOperation 增强契约测试：
 * 覆盖 changeStatus / resetPassword / changePassword 新增 optType，以及 update 分支剥离 userPin 的安全修复。
 * 依赖通过 Mockito mock + 反射注入，聚焦算子层与底层 UserInfoManager 的对接契约。
 */
class UserManagerOperationContractTest {

    @Test
    void changeStatusInvokesUnderlyingChangeUserStatus() throws Exception {
        UserInfoManager manager = mock(UserInfoManager.class);
        UserManagerOperation operation = newOperation(manager);

        JSONObject userInfo = new JSONObject();
        userInfo.put("userCode", "U0001");
        userInfo.put("userStatus", "F");

        ResponseData resp = operation.runOpt(new BizModel(), node("changeStatus", userInfo), context());

        assertEquals(ResponseData.RESULT_OK, resp.getCode());
        verify(manager).changeUserStatus("U0001", "F");
        verifyNoMoreInteractions(manager);
    }

    @Test
    void resetPasswordBuildsLoginDtoWithBackendResetType() throws Exception {
        UserInfoManager manager = mock(UserInfoManager.class);
        UserManagerOperation operation = newOperation(manager);

        JSONObject userInfo = new JSONObject();
        userInfo.put("userCode", "U0001");
        userInfo.put("userPin", "newPlainPwd");

        operation.runOpt(new BizModel(), node("resetPassword", userInfo), context());

        ArgumentCaptor<LoginDto> captor = ArgumentCaptor.forClass(LoginDto.class);
        verify(manager).changeUserPassword(captor.capture(), eq(2));
        LoginDto dto = captor.getValue();
        assertEquals("U0001", dto.getUserCode());
        assertEquals("newPlainPwd", dto.getNewPassword());
        assertNull(dto.getPassword(), "后台重置不应携带旧密码");
    }

    @Test
    void changePasswordBuildsLoginDtoWithUserSelfChangeType() throws Exception {
        UserInfoManager manager = mock(UserInfoManager.class);
        UserManagerOperation operation = newOperation(manager);

        JSONObject userInfo = new JSONObject();
        userInfo.put("userCode", "U0001");
        userInfo.put("oldUserPin", "oldPlainPwd");
        userInfo.put("userPin", "newPlainPwd");

        operation.runOpt(new BizModel(), node("changePassword", userInfo), context());

        ArgumentCaptor<LoginDto> captor = ArgumentCaptor.forClass(LoginDto.class);
        verify(manager).changeUserPassword(captor.capture(), eq(1));
        LoginDto dto = captor.getValue();
        assertEquals("U0001", dto.getUserCode());
        assertEquals("oldPlainPwd", dto.getPassword());
        assertEquals("newPlainPwd", dto.getNewPassword());
    }

    @Test
    void updateStripsUserPinBeforePersisting() throws Exception {
        UserInfoManager manager = mock(UserInfoManager.class);
        UserManagerOperation operation = newOperation(manager);

        JSONObject userInfo = new JSONObject();
        userInfo.put("userCode", "U0001");
        userInfo.put("userName", "张三");
        userInfo.put("userPin", "plainShouldBeStripped");

        operation.runOpt(new BizModel(), node("update", userInfo), context());

        ArgumentCaptor<UserInfo> captor = ArgumentCaptor.forClass(UserInfo.class);
        verify(manager).updateUserInfo(captor.capture());
        UserInfo persisted = captor.getValue();
        assertEquals("U0001", persisted.getUserCode());
        assertEquals("张三", persisted.getUserName());
        assertNull(persisted.getUserPin(), "update 必须剥离 userPin，防止明文密码落库");
    }

    private static UserManagerOperation newOperation(UserInfoManager manager) {
        UserManagerOperation operation = new UserManagerOperation();
        ReflectionTestUtils.setField(operation, "userInfoManager", manager);
        ReflectionTestUtils.setField(operation, "messageSource", messageSource());
        return operation;
    }

    private static DataOptContext context() {
        return new DataOptContext(Locale.CHINA);
    }

    private static OptNode node(String optType, JSONObject userInfo) {
        JSONObject callParams = new JSONObject();
        callParams.put("optType", optType);
        if (userInfo != null) {
            callParams.put("userInfo", userInfo);
        }
        JSONObject nodeJson = new JSONObject();
        nodeJson.put("id", "user-manager-node");
        nodeJson.put("type", "userManager");
        nodeJson.put("name", "用户管理");
        nodeJson.put("callParams", callParams);
        return new OptNode(nodeJson);
    }

    private static ResourceBundleMessageSource messageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/dde");
        source.setDefaultEncoding("UTF-8");
        source.setUseCodeAsDefaultMessage(true);
        return source;
    }
}
