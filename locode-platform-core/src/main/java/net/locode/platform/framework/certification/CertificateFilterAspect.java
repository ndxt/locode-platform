package net.locode.platform.framework.certification;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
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

    private String makeMessage(String topUnit, CertificateFilter filterInfo){
        if(StringUtils.isNotBlank(filterInfo.message()))
            return filterInfo.message();
        return "用户在租户："+topUnit+"下，用户没有"+filterInfo.groupRole()+"权限！ ";
    }

    /**
     * controller 方法执行开始前 记录当前时间，暂时不知道改怎么记录时间，
     * 所有只能放到request属性中
     * @param joinPoint 切入点
     * @param filterInfo CertificateFilter 用户信息
     */
    @Before("certFilter() && @annotation(filterInfo)")
    public void doBefore(JoinPoint joinPoint, CertificateFilter filterInfo) {
        if(ConstValueRepo.GROUP_ROLE_ANONYMOUS.equals(filterInfo.groupRole())){
            return;
        }
        //在切面方法中获取HttpServletRequest
        ServletRequestAttributes servletRequestAttributes = ((ServletRequestAttributes) RequestContextHolder.getRequestAttributes());
        if(servletRequestAttributes == null){
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                    I18nSupport.getMessage("error.302.user_not_login"));
        }
        HttpServletRequest request = servletRequestAttributes.getRequest();
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        if(userInfo == null){
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                    I18nSupport.getMessage("error.302.user_not_login"));
        }

        String topUnit = filterInfo.topUnit();
        if(ConstValueRepo.ANY_TENANT_TOP_UNIT.equals(topUnit)){
            if(ConstValueRepo.GROUP_ROLE_LOGGED_IN_USER.equals(filterInfo.groupRole())){
                return;
            }
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.613.annotation_config_error"));
        }

        if(!ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit)){ // system 常量，这个是平台管理员
            topUnit = attainCallArgs(joinPoint, topUnit);
        }
        if(StringUtils.isBlank(topUnit)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.topunit_missing_in_call", joinPoint.getSignature()));
        }
        // 验证用户角色，所以角色都可以放行， 但要判断是否在当前租户中
        if(ConstValueRepo.GROUP_ROLE_LOGGED_IN_USER.equals(filterInfo.groupRole())){
            if(SecurityMetadata.isTenantUser(topUnit, userInfo.getUserCode())) { // 用户在这个租户中
                return;
            }
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.user_not_in_tenant", topUnit));
        }
        String userGroupRole;
        switch (filterInfo.groupRole()){
            case ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN:
            case ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN:
            case ConstValueRepo.GROUP_ROLE_TENANT_ADMIN: //租户管理员, 兼容租户所有人
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userInfo.getUserCode(), topUnit);
                if(filterInfo.groupRole().equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_TENANT_ADMIN.equals(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_TENANT_OWNER:
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userInfo.getUserCode(), topUnit);
                if(filterInfo.groupRole().equals(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER:
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userInfo.getUserCode(),
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(filterInfo.groupRole().equals(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP: //项目开发人员, 兼容项目管理员
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userInfo.getUserCode(),
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER.equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP.equals(userGroupRole)){
                    return;
                }
                // 开发人员 兼容租户管理员
                /*userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userInfo.getUserCode(), topUnit);
                if(ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_TENANT_ADMIN.equals(userGroupRole)){
                    return;
                }*/
                break;

            case ConstValueRepo.GROUP_ROLE_TENANT_MEMBER:
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userInfo.getUserCode(), topUnit);
                if(StringUtils.isNotBlank(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_PROJECT_MEMBER:
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userInfo.getUserCode(),
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(StringUtils.isNotBlank(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER: {
                UserPowerInfo userPowerInfo = SecurityMetadata.getUserPowerInfo(topUnit, userInfo.getUserCode());
                if(userPowerInfo!=null && userPowerInfo.getUserGroupRoles() != null
                         && !userPowerInfo.getUserGroupRoles().isEmpty()){
                    return;
                }
            }
            break;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                makeMessage(topUnit, filterInfo));
    }

    private static String attainCallArgs(JoinPoint joinPoint, String paramName){
        Object[] args = joinPoint.getArgs();
        String[] params = ((MethodSignature) joinPoint.getSignature()).getParameterNames();
        Map<String, Object> paramMap = CollectionsOpt.createHashMap(params, args);
        return StringBaseOpt.castObjectToString(ReflectionOpt.attainExpressionValue(paramMap, paramName));
    }
}
