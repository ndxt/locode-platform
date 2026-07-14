package net.locode.platform.system.dto;

import lombok.Data;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;

import java.io.Serial;
import java.io.Serializable;

/**
 * JWT 校验通过后写入请求作用域的 API Client 身份。
 */
@Data
public class ApiClientPrincipal implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    public static final String USER_CODE_PREFIX = "apiclient:";

    private String clientId;
    private String clientName;
    private String applicationId;
    private String topUnit;
    private String roleCode;

    public UserInfo toUserInfo() {
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode(USER_CODE_PREFIX + clientId);
        userInfo.setLoginName(USER_CODE_PREFIX + clientId);
        userInfo.setUserName(clientName);
        userInfo.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        return userInfo;
    }
}
