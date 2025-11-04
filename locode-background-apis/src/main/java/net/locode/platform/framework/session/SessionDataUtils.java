package net.locode.platform.framework.session;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.session.FindByIndexNameSessionRepository;

public abstract class SessionDataUtils {

    public static final String AJAX_CHECK_CAPTCHA_RESULT = "ajaxCheckCaptchaResult";
    public static final String SESSION_ID_TOKEN     = "x-auth-token";
    public static final String SecurityContextTokenName = "accessToken";
    public static final String AUTHORIZATION_TOKEN  = "Authorization";

    public static void setSessionUser(HttpServletRequest request, UserInfo userInfo){
        request.getSession().setAttribute("userInfo", userInfo);
        request.getSession().setAttribute(
                FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, userInfo.getLoginName());

    }

    public static void setSessionLoginInfo(HttpServletRequest request, LoginInfo loginInfo){
        request.getSession().setAttribute("loginInfo", loginInfo);
    }

    public static UserInfo getSessionUser(HttpServletRequest request){
        if(request==null)
            return null;
        Object user = request.getSession().getAttribute("userInfo");
        if(user instanceof UserInfo userInfo){
            return userInfo;
        }
        return null;
    }

    public static LoginInfo getSessionLoginInfo(HttpServletRequest request){
        if(request==null)
            return null;
        Object loginObj = request.getSession().getAttribute("loginInfo");
        if(loginObj instanceof LoginInfo loginInfo){
            return loginInfo;
        }
        return null;
    }

    public static void clearSessionData(HttpServletRequest request){
        if(request==null)
            return;
        request.getSession().removeAttribute("userInfo");
        request.getSession().removeAttribute("loginInfo");
        request.getSession().invalidate();
    }

    public static UserInfo assertGetSessionUser(HttpServletRequest request){
        UserInfo userInfo = getSessionUser(request);
        if(userInfo == null){
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                    "用户未登录！");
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
        if(!StringUtils.equals(currentUser.getUserCode(), userCode)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户只能操作自己的账户！");
        }
    }
}
