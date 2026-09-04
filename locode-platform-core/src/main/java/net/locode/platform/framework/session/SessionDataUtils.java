package net.locode.platform.framework.session;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.BeanUtils;
import org.springframework.session.FindByIndexNameSessionRepository;

public abstract class SessionDataUtils {

    public static void setSessionUser(HttpServletRequest request, UserInfo userInfo){
        UserInfo sessionUser = new UserInfo();
        BeanUtils.copyProperties(userInfo, sessionUser);
        sessionUser.setUserPin(null);
        sessionUser.setIdCardNo(null);
        request.getSession().setAttribute("userInfo", sessionUser);
        request.getSession().setAttribute(
                FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, userInfo.getUserCode());
    }

    public static UserInfo getSessionUser(HttpServletRequest request){
        if(request==null)
            return null;
        var mcpAccessTokenPrincipal = McpAccessTokenAuthenticationContext.getPrincipal(request);
        if(mcpAccessTokenPrincipal != null){
            return mcpAccessTokenPrincipal.toUserInfo();
        }
        var apiClientPrincipal = ApiClientAuthenticationContext.getPrincipal(request);
        if(apiClientPrincipal != null){
            return apiClientPrincipal.toUserInfo();
        }
        // 不创建 session：未登录探测请求若铸造匿名 session，Spring Session 会在响应头
        // 下发新 session id（x-auth-token），冲掉前端缓存的 autoLogin 凭证
        HttpSession session = request.getSession(false);
        if(session == null){
            return null;
        }
        Object user = session.getAttribute("userInfo");
        if(user instanceof UserInfo userInfo){
            return userInfo;
        }
        return null;
    }

    public static LoginInfo getSessionLoginInfo(HttpServletRequest request){
        if(request==null)
            return null;
        if(McpAccessTokenAuthenticationContext.getPrincipal(request) != null
                || ApiClientAuthenticationContext.getPrincipal(request) != null)
            return null;
        HttpSession session = request.getSession(false);
        if(session == null){
            return null;
        }
        Object loginObj = session.getAttribute("loginInfo");
        if(loginObj instanceof LoginInfo loginInfo){
            return loginInfo;
        }
        return null;
    }

    public static void clearSessionData(HttpServletRequest request){
        if(request == null)
            return;
        HttpSession session = request.getSession(false);
        if(session != null) {
            session.invalidate();
        }
    }

    public static UserInfo assertGetSessionUser(HttpServletRequest request){
        UserInfo userInfo = getSessionUser(request);
        if(userInfo == null){
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                    I18nSupport.getMessage("error.302.user_not_login"));
        }
        return userInfo;
    }

    public static String getSessionUserCode(HttpServletRequest request){
        UserInfo userInfo = getSessionUser(request);
        if(userInfo == null){
            return null;
        }
        return userInfo.getUserCode();
    }

    public static String assertGetSessionUserCode(HttpServletRequest request){
        UserInfo userInfo = assertGetSessionUser(request);
        return userInfo.getUserCode();
    }

    public static void assertCurrentUser(String userCode, HttpServletRequest request){
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if(!Strings.CS.equals(currentUser.getUserCode(), userCode)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.can_only_operate_own_account"));
        }
    }
}
