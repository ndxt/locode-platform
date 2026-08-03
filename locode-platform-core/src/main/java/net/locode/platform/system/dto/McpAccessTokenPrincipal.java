package net.locode.platform.system.dto;

import lombok.Data;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.BeanUtils;

import java.io.Serial;
import java.io.Serializable;

/**
 * MCP PAT 校验后写入请求作用域的真实用户身份。
 */
@Data
public class McpAccessTokenPrincipal implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private String tokenId;
    private String clientName;
    private String scopes;
    private UserInfo userInfo;

    public UserInfo toUserInfo() {
        if (userInfo == null) {
            return null;
        }
        UserInfo result = new UserInfo();
        BeanUtils.copyProperties(userInfo, result);
        result.setUserPin(null);
        result.setIdCardNo(null);
        return result;
    }
}
