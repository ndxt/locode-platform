package net.locode.platform.framework.certification;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;
import org.aspectj.lang.JoinPoint;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.annotation.Before;
import org.aspectj.lang.annotation.Pointcut;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.List;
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
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN, "用户没有登录，找不到用户信息！");
        }
        HttpServletRequest request = servletRequestAttributes.getRequest();
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        if(userInfo == null){
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN, "用户没有登录，找不到用户信息！");
        }

        String topUnit = filterInfo.topUnit();
        if(ConstValueRepo.ANY_TENANT_TOP_UNIT.equals(topUnit)){
            if(ConstValueRepo.GROUP_ROLE_LOGGED_IN_USER.equals(filterInfo.groupRole())){
                return;
            }
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "权限注解配置错误！");
        }

        if(!ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit)){ // system 常量，这个是平台管理员
            topUnit = attainCallArgs(joinPoint, topUnit);
        }
        if(StringUtils.isBlank(topUnit)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "接口 "+joinPoint.getSignature()+" 中缺少topUnit参数！");
        }
        // 验证用户角色，所以角色都可以放行， 但要判断是否在当前租户中
        if(ConstValueRepo.GROUP_ROLE_LOGGED_IN_USER.equals(filterInfo.groupRole())){
            List<UserUnit> uus = CodeRepositoryUtil.listUserUnits(topUnit, userInfo.getUserCode());
            if(uus==null || uus.isEmpty()){ // 用户不在这个租户中
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        makeMessage(topUnit, filterInfo));
            }
            return;
        }
        String userGroupRole;
        switch (filterInfo.groupRole()){
            case ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN:
            case ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN:
            case ConstValueRepo.GROUP_ROLE_TENANT_ADMIN: //租户管理员, 兼容租户所有人
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(userInfo.getUserCode(), topUnit, topUnit);
                if(filterInfo.groupRole().equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_TENANT_ADMIN.equals(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_TENANT_OWNER:
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(userInfo.getUserCode(), topUnit, topUnit);
                if(filterInfo.groupRole().equals(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER:
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(userInfo.getUserCode(), topUnit,
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(filterInfo.groupRole().equals(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP: //项目开发人员, 兼容项目管理员
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(userInfo.getUserCode(), topUnit,
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER.equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP.equals(userGroupRole)){
                    return;
                }
                // 开发人员 兼容租户管理员
                /*userGroupRole = SecurityMetadata.getUserGroupRoleCode(userInfo.getUserCode(), topUnit, topUnit);
                if(ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(userGroupRole)
                        || ConstValueRepo.GROUP_ROLE_TENANT_ADMIN.equals(userGroupRole)){
                    return;
                }*/
                break;

            case ConstValueRepo.GROUP_ROLE_TENANT_MEMBER:
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(userInfo.getUserCode(), topUnit, topUnit);
                if(StringUtils.isNotBlank(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_PROJECT_MEMBER:
                userGroupRole = SecurityMetadata.getUserGroupRoleCode(userInfo.getUserCode(), topUnit,
                        attainCallArgs(joinPoint, filterInfo.projectId()));
                if(StringUtils.isNotBlank(userGroupRole)){
                    return;
                }
                break;

            case ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER: {
                UserPowerInfo userPowerInfo = SecurityMetadata.getUserPowerInfo(topUnit, userInfo.getUserCode());
                if(userPowerInfo!=null && userPowerInfo.userGroupRoles() != null
                         && !userPowerInfo.userGroupRoles().isEmpty()){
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
