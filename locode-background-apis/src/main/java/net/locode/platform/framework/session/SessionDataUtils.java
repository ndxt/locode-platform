package net.locode.platform.framework.session;

import com.centit.support.common.ObjectException;
import com.codefans.training.framework.common.ResponseData;
import com.codefans.training.module.UserInfo;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.session.FindByIndexNameSessionRepository;

public abstract class SessionDataUtils {

    public static final String AJAX_CHECK_CAPTCHA_RESULT = "ajaxCheckCaptchaResult";

    public static void setSessionUser(HttpServletRequest request, UserInfo userInfo){
        request.getSession().setAttribute("userInfo", userInfo);
        request.getSession().setAttribute(
                FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, userInfo.getLoginName());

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

    public static void clearSessionData(HttpServletRequest request){
        if(request==null)
            return;
        request.getSession().removeAttribute("userInfo");
    }

    public static UserInfo assertGetSessionUser(HttpServletRequest request){
        UserInfo userInfo =getSessionUser(request);
        if(userInfo == null){
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                    "用户未登录！");
        }
        return userInfo;
    }

}
