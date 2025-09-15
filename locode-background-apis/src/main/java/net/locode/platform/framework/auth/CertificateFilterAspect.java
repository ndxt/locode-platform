package net.locode.platform.framework.auth;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dicitionary.ConstValueRepo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.module.UserInfo;
import net.locode.platform.framework.session.SessionDataUtils;
import org.apache.commons.lang3.StringUtils;
import org.aspectj.lang.JoinPoint;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.annotation.Before;
import org.aspectj.lang.annotation.Pointcut;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Aspect
@Component
public class CertificateFilterAspect {

    /**
     * 注册 注入点
     */
    @Pointcut("@annotation(net.locode.platform.framework.auth.CertificateFilter)")
    public void certFilter(){}

    private String makeMessage(CertificateFilter filterInfo, String defaultMessage){
        return StringUtils.isBlank(filterInfo.message()) ? defaultMessage : filterInfo.message();
    }
    /**
     * controller 方法执行开始前 记录当前时间，暂时不知道改怎么记录时间，
     * 所有只能放到request属性中
     * @param joinPoint 切入点
     * @param filterInfo CertificateFilter 用户信息
     */
    @Before("certFilter() && @annotation(filterInfo)")
    public void doBefore(JoinPoint joinPoint, CertificateFilter filterInfo) {
        if(StringUtils.isBlank(filterInfo.userType())){
            return;
        }
        //RequestThreadLocal.getLocalThreadWrapperRequest()
        ServletRequestAttributes servletRequestAttributes = ((ServletRequestAttributes) RequestContextHolder.getRequestAttributes());
        if(servletRequestAttributes == null){
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                    makeMessage(filterInfo,"用户没有登录，找不到用户信息！"));
        }
        HttpServletRequest request = servletRequestAttributes.getRequest();
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        if(userInfo == null){
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                    makeMessage(filterInfo,"用户没有登录，找不到用户信息！"));
        }
        if(ConstValueRepo.USER_TYPE_ANY.equals(filterInfo.userType())){
            return;
        }

        if(ConstValueRepo.USER_TYPE_VIP.equals(filterInfo.userType())){
            if(!StringUtils.equalsAny(userInfo.getUserType(), ConstValueRepo.USER_TYPE_NORMAL,
                    ConstValueRepo.USER_TYPE_PROFESSOR, ConstValueRepo.USER_TYPE_COACH) ||
                    userInfo.getVipPeriodDate()==null || DatetimeOpt.currentUtilDate().after(userInfo.getVipPeriodDate())){
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        makeMessage(filterInfo,"非VIP账号，或者用户VIP已过期！"));
            }
        } else if(!filterInfo.userType().contains(userInfo.getUserType())){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    makeMessage(filterInfo,"用户没有对应的权限！"));
        }
    }

}
