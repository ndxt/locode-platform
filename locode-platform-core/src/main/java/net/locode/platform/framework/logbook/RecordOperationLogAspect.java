package net.locode.platform.framework.logbook;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ParamName;
import com.centit.support.compiler.Pretreatment;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.aspectj.lang.JoinPoint;
import org.aspectj.lang.annotation.*;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.lang.reflect.Method;
import java.lang.reflect.Parameter;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;

@Aspect
@Component
public class RecordOperationLogAspect {

    /**
     * 注册 注入点
     */
    @Pointcut("@annotation(net.locode.platform.framework.logbook.RecordOperationLog)")
    public void logAspect(){}

    /**
     * controller 方法执行开始前 记录当前时间，暂时不知道改怎么记录时间，
     * 所有只能放到request属性中
     * @param joinPoint 切入点
     * @param operationLog RecordOperationLog 注解信息
     */
    @Before("logAspect() && @annotation(operationLog)")
    public  void doBefore(JoinPoint joinPoint, RecordOperationLog operationLog) {
        if(operationLog.timing()){
            HttpServletRequest request = ((ServletRequestAttributes)
                    Objects.requireNonNull(RequestContextHolder.getRequestAttributes())).getRequest();
            request.setAttribute("__before_method_run", System.currentTimeMillis());
        }
    }

    /**
     * 获取切入点中的参数信息，目前不能获取到参数名称，按道理java8可以通过反射获取方法参数名称的但是获得只是arg0.1.2...
     * @param joinPoint 切入点
     * @return 返回 map 中包括参数名和参数值
     */
    public static Map<String, Object> getMethodDescription(JoinPoint joinPoint){
        Map<String, Object> map = new HashMap<>(10);

        MethodSignature methodSignature = (MethodSignature) joinPoint.getSignature();
        Method method = methodSignature.getMethod();

        Parameter[] parameters = method.getParameters();
        Object[] arguments = joinPoint.getArgs();
        int nps = parameters.length;
        int nas = arguments.length;
        for(int i=0; i<nps && i<nas; i++){
            if(arguments[i] instanceof ServletRequest)
                continue;
            if(arguments[i] instanceof ServletResponse)
                continue;
            String paramName = parameters[i].getName();
            if(parameters[i].isAnnotationPresent(ParamName.class)){
                ParamName param =  parameters[i].getAnnotation(ParamName.class);
                paramName = param.value();
            }
            map.put(paramName,arguments[i]);
        }
        return map;
    }

    /**
     * 记录日志
     * @param joinPoint joinPoint 切入点
     * @param operationLog 注解
     * @param e 如果为null没有异常说明执行成功，否在记录异常信息
     */
    private static void writeOperationLog(JoinPoint joinPoint, RecordOperationLog operationLog, Object retObj, Throwable e ){
        Map<String, Object> map = getMethodDescription(joinPoint);
        HttpServletRequest request = ((ServletRequestAttributes)
                Objects.requireNonNull(RequestContextHolder.getRequestAttributes())).getRequest();
        Map<String, Object> params = BaseController.collectRequestParameters(request);
        String newValue;
        if(operationLog.appendRequest()){
            map.putAll(params);
            newValue = JSON.toJSONString(map);
        }else{
            newValue = JSON.toJSONString(map);
            map.putAll(params);
        }
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        if(userInfo!=null) {
            map.put("loginUser", userInfo);
        }
        String remoteHost = request.getRemoteHost();
        String loginIp = WebOptUtils.getRequestAddr(request);
        if(!loginIp.startsWith(remoteHost)){
            loginIp = remoteHost + ":" + loginIp;
        }
        map.put("loginIp", loginIp);
        String optContent = Pretreatment.mapTemplateString(operationLog.content(),map);
        String optTag = "";
        if(StringUtils.isNotBlank(operationLog.tag())){
            optTag = Pretreatment.mapTemplateString(operationLog.tag(), map);
        }
        Object targetController = joinPoint.getTarget();
        String applicationId = ConstValueRepo.LOCODE_APPLICATION_ID;//request.getParameter("applicationId");
        String moduleId = operationLog.module();
        if(StringUtils.isBlank(moduleId)){
            moduleId = request.getParameter("moduleId");
        }
        if(StringUtils.isBlank(moduleId)){
            moduleId = StringBaseOpt.castObjectToString(
                ReflectionOpt.getFieldValue(targetController,"moduleId"),"UNKNOWN");
        }
        String optMethod =StringUtils.isBlank(operationLog.method())?
            joinPoint.getSignature().getName()
            :operationLog.method();
        String logLevel = operationLog.level();
        if(e != null){
            logLevel = OperationLog.LEVEL_ERROR;
            optContent += " 执行报错：" + e.getLocalizedMessage();
        }
        if(operationLog.timing()){
            Long beforeRun = (Long)request.getAttribute("__before_method_run");
            if(beforeRun != null) {
                optContent += " 耗时：" + (System.currentTimeMillis() - beforeRun) + "ms";
            }
        }
        String oldValue = null;
        if(operationLog.returnValueAsOld() && retObj!=null){
            oldValue = JSON.toJSONString(retObj);
        }
        if(StringUtils.isNotBlank(operationLog.newValue())){
            newValue = Pretreatment.mapTemplateString(operationLog.newValue(), map);
        }
        if(StringUtils.isNotBlank(operationLog.oldValue())){
            oldValue = Pretreatment.mapTemplateString(operationLog.oldValue(), map);
        }

        String topUnit = resolveTopUnit(map, operationLog);
        OperationLogCenter.log(
            OperationLog.create().level(logLevel)
                .user(userInfo==null? loginIp : userInfo.getUserCode())
                .topUnit(topUnit)
                .module(moduleId).tag(optTag).method(optMethod)
                .application(applicationId)
                .content(optContent).newObject(newValue)
                .oldObject(oldValue).loginIp(loginIp));
    }

    private static String resolveTopUnit(Map<String, Object> paramMap,
                                            RecordOperationLog operationLog) {
        String topUnitExpr = operationLog.topUnit();
        if(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnitExpr)){ // system 常量，这个是平台管理员
            return ConstValueRepo.SYSTEM_TENANT_TOP_UNIT;
        }
        if (StringUtils.isNotBlank(topUnitExpr)) {
            String resolved = StringBaseOpt.castObjectToString(
                ReflectionOpt.attainExpressionValue(paramMap, topUnitExpr));
            if (StringUtils.isNotBlank(resolved)) {
                return resolved;
            }
        }
        String topUnit = StringBaseOpt.castObjectToString(paramMap.get("topUnit"));
        if (StringUtils.isNotBlank(topUnit)) {
            return topUnit;
        }
        return "missing_topUnit";
    }

    /**
     * 执行错误时记录错误日志
     * @param joinPoint joinPoint 切入点
     * @param operationLog  RecordOperationLog 注解
     * @param e 如果为null没有异常说明执行成功，否在记录异常信息
     */
    @AfterThrowing(pointcut = "logAspect() && @annotation(operationLog)", throwing = "e")
    public  void doAfterThrowing(JoinPoint joinPoint, RecordOperationLog operationLog, Throwable e) {
        writeOperationLog(joinPoint, operationLog,null, e);
    }

    /**
     * 正常完成时记录日志
     * @param joinPoint joinPoint 切入点
     * @param operationLog  RecordOperationLog 注解
     * @param returningValue Object 函数返回的结果
     */
    @AfterReturning(pointcut = "logAspect() && @annotation(operationLog)", returning = "returningValue")
    public  void doAfterReturning(JoinPoint joinPoint, RecordOperationLog operationLog, Object returningValue) {
        writeOperationLog(joinPoint, operationLog, returningValue, null);
    }
}
