package net.locode.platform.framework.certification;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dicitionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.aspectj.lang.JoinPoint;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.annotation.Before;
import org.aspectj.lang.annotation.Pointcut;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Map;

@Aspect
@Component
public class CertificateFilterAspect {

    /**
     * 注册 注入点
     */
    @Pointcut("@annotation(net.locode.platform.framework.certification.CertificateFilter)")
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
        if(StringUtils.isBlank(filterInfo.groupRole())){
            return;
        }

        //在切面方法中获取HttpServletRequest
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
        // 验证用户角色，所以角色都可以放行
        if(ConstValueRepo.GROUP_ROLE_LOGGED_IN_USER.equals(filterInfo.groupRole())){
            return;
        }
        String topUnit = filterInfo.topUnit();
        String userGroupRole;
        if(!ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit)){ // system 常量，这个是平台管理员
            topUnit = attainCallArgs(joinPoint, topUnit);
        }
        switch (filterInfo.groupRole()){
            case ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN:
            case ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN:
            case ConstValueRepo.GROUP_ROLE_TENANT_OWNER:
                userGroupRole = SecurityMetadata.getUserGroupRoleParameter(userInfo.getUserCode(), topUnit, topUnit);
                if(filterInfo.groupRole().equals(userGroupRole)){
                    return;
                }
                break;
            case ConstValueRepo.GROUP_ROLE_TENANT_ADMIN: //租户管理员, 兼容租户所有人
                userGroupRole = SecurityMetadata.getUserGroupRoleParameter(userInfo.getUserCode(), topUnit, topUnit);
                if(ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_TENANT_ADMIN.equals(userGroupRole)){
                    return;
                }
                break;
            case ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER:
                userGroupRole = SecurityMetadata.getUserGroupRole(userInfo.getUserCode(), topUnit,
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER.equals(userGroupRole)){
                    return;
                }
                break;
            case ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP: //项目开发人员, 兼容项目管理员
                userGroupRole = SecurityMetadata.getUserGroupRole(userInfo.getUserCode(), topUnit,
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER.equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP.equals(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_TENANT_MEMBER:
                userGroupRole = SecurityMetadata.getUserGroupRole(userInfo.getUserCode(), topUnit, topUnit);
                if(StringUtils.isNotBlank(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_PROJECT_MEMBER:
                userGroupRole = SecurityMetadata.getUserGroupRole(userInfo.getUserCode(), topUnit,
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(StringUtils.isNotBlank(userGroupRole)){
                    return;
                }
                break;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                makeMessage(filterInfo,"用户没有对应的权限！"));
    }

    private static String attainCallArgs(JoinPoint joinPoint, String paramName){
        Object[] args = joinPoint.getArgs();
        String[] params = ((MethodSignature) joinPoint.getSignature()).getParameterNames();
        Map<String, Object> paramMap = CollectionsOpt.createHashMap(params, args);
        return StringBaseOpt.castObjectToString(ReflectionOpt.attainExpressionValue(paramMap, paramName));
    }
}
