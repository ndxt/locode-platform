package net.locode.platform.framework.controller;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.ParamsDrivenSQL;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.common.JsonResultUtils;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseMapData;
import net.locode.platform.framework.common.WebOptUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.ImmutableTriple;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.http.converter.HttpMessageNotWritableException;
import org.springframework.validation.BindException;
import org.springframework.validation.BindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.WebDataBinder;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.InitBinder;

import java.io.IOException;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;

/**
 * @author sx
 * 2013年12月30日
 */

//@Controller
@SuppressWarnings("unused")
public abstract class BaseController {

    public static final String OBJ_LIST = "objList";
    public static final String PAGE_DESC = "pageDesc";
    private static final int trace_info_size = 5;

    protected Logger logger = LoggerFactory.getLogger(BaseController.class);
    /**
     * 当前log4j日志是否打开Debug模式
     */
    protected boolean logDebug = logger.isDebugEnabled();

    // 添加国际化支持
    @Autowired
    protected MessageSource messageSource;
    /**
     * 绑定所有字符串参数绑定，将Html字符转义 和日期参数转义
     *
     * @param binder {@link WebDataBinder}
     */
    @InitBinder
    protected void initBinder(WebDataBinder binder) {
        binder.setAutoGrowCollectionLimit(4096);
        binder.registerCustomEditor(String.class, new StringPropertiesEditor(true));
        binder.registerCustomEditor(Date.class, new DatePropertiesEditor());
        binder.registerCustomEditor(java.sql.Date.class, new SqlDatePropertiesEditor());
        binder.registerCustomEditor(java.sql.Timestamp.class, new SqlTimestampPropertiesEditor());
    }

    public String getI18nMessage(String code, HttpServletRequest request, Object... args) {
        String defaultMsg = args==null? "Message:" + code:
                "Message:" + code + " " + StringBaseOpt.castObjectToString(args);
        if(messageSource == null){
            //单元测试等无 Spring 环境下直接返回默认信息，与 I18nSupport 的兜底行为一致
            return defaultMsg;
        }
        return messageSource.getMessage(code, args, defaultMsg, WebOptUtils.getCurrentLocale(request));
    }
    /**
     * 前端统一异常处理，
     * 客户端已断开连接或响应已提交时不再尝试补写错误响应（写了也无法送达，
     * 且会因响应流已被 getOutputStream() 占用抛出二次异常）。
     *
     * @param ex {@link BindException}
     * @param request request
     * @param response response
     */
    //(value = {BindException.class,MethodArgumentNotValidException.class})
    @ExceptionHandler
    public void exceptionHandler(Exception ex, HttpServletRequest request, HttpServletResponse response) {
        if (ex == null){
            logger.error("未知错误，cause by {}", request.getRequestURL().toString());
            return;
        }
        if (isClientUnreachable(ex)) {
            logger.warn("{} 请求：{} 客户端已断开连接，错误响应无法送达，跳过异常响应输出",
                    request.getMethod(), request.getRequestURL().toString());
            return;
        }
        if (response.isCommitted()) {
            logger.warn("{} 请求：{} 响应已提交，无法通过异常处理器补写错误信息",
                    request.getMethod(), request.getRequestURL().toString());
            return;
        }
        if (ex instanceof ObjectException objEx){
            logger.error("{} 请求：{} 发生错误：\r\n {}", request.getMethod(), request.getRequestURL().toString(), ex.getMessage());
            if( objEx.getExceptionCode() == ResponseData.ERROR_USER_NOT_LOGIN ||
                            objEx.getExceptionCode() == ResponseData.ERROR_UNAUTHORIZED  ){
                JsonResultUtils.writeHttpErrorMessage(ResponseData.ERROR_UNAUTHORIZED, //objex.getExceptionCode(),
                        getI18nMessage(ResponseData.ERROR_NOT_LOGIN_MSG, request), response);
            } else {
                //String error500 =  messageSource.getMessage("error.500.unknown", null, WebOptUtils.getCurrentLocale(request));
                ResponseMapData responseData =
                        new ResponseMapData(objEx.getExceptionCode(),
                                this.logDebug ? ObjectException.extortExceptionOriginMessage(objEx) :
                                        objEx.getMessage());
                if(this.logDebug) {
                    responseData.addResponseData("trace", ObjectException.extortExceptionTraceMessage(objEx, trace_info_size));
                } else {
                    responseData.addResponseData("originMessage", ObjectException.extortExceptionOriginMessage(objEx));
                    logger.error(ObjectException.extortExceptionTraceMessage(objEx, trace_info_size));
                }
                responseData.addResponseData("object", objEx.getObjectData());
                JsonResultUtils.writeResponseDataAsJson(responseData, response);
            }
            return;
        }
        logger.error("{} 请求：{} 发生错误：{} ", request.getMethod(), request.getRequestURL().toString(),
                ObjectException.extortExceptionMessage(ex, trace_info_size));
        BindingResult bindingResult = null;
        if(ex instanceof BindException binder){
            bindingResult = binder.getBindingResult();
        }
        if(bindingResult!=null){
            // 输入对象属性验证错误
            ResponseMapData responseData = new ResponseMapData(ResponseData.ERROR_FIELD_INPUT_NOT_VALID);
            StringBuilder errMsg = new StringBuilder(
                    getI18nMessage("error.701.input_not_valid", request));

            if (bindingResult.hasErrors()) {
                for (FieldError fieldError : bindingResult.getFieldErrors()) {
                    responseData.addResponseData(fieldError.getField(), fieldError.getDefaultMessage());
                    errMsg.append("\r\n").append(fieldError.getField()).append("：")
                            .append(fieldError.getDefaultMessage()).append("；");
                }
            }
            responseData.setMessage(errMsg.toString());
            JsonResultUtils.writeResponseDataAsJson(responseData, response);
            return;
        }
        // 如果是非绑定错误，需要显示抛出异常帮助前台调试错误
        ResponseMapData responseData =
                new ResponseMapData(ResponseData.ERROR_INTERNAL_SERVER_ERROR,
                        this.logDebug ? ObjectException.extortExceptionOriginMessage(ex) :
                                getI18nMessage("error.500.unknown", request));
        if(this.logDebug) {
            responseData.addResponseData("trace", ObjectException.extortExceptionTraceMessage(ex, trace_info_size));
        }
        logger.error("捕获到异常：{} ", ObjectException.extortExceptionMessage(ex, trace_info_size));
        JsonResultUtils.writeResponseDataAsJson(responseData, response);
    }

    /**
     * 判断异常（含因果链）是否表明响应已无法送达客户端：
     * 消息转换器写出响应体失败（{@link HttpMessageNotWritableException}），
     * 或容器检测到客户端断开连接（Tomcat 的 ClientAbortException、Jetty 的 EofException）。
     * 容器专有异常按类名后缀判断，避免对具体容器的编译依赖。
     *
     * @param ex 待判断的异常
     * @return true 表示客户端已不可达，不应再写响应体
     */
    private static boolean isClientUnreachable(Throwable ex) {
        for (Throwable cause = ex; cause != null; cause = cause.getCause() == cause ? null : cause.getCause()) {
            if (cause instanceof HttpMessageNotWritableException) {
                return true;
            }
            if (cause instanceof IOException) {
                String className = cause.getClass().getName();
                if (className.endsWith("ClientAbortException") || className.endsWith("EofException")) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * 将参数变量转换为查询条件
     * @param request request
     * @return Map 参数变量转换为查询条件
     */
    public static Map<String, Object> collectRequestParameters(HttpServletRequest request) {
        Map<String, String[]> parameterMap = request.getParameterMap();
        Map<String, Object> map = new HashMap<>();
        //map.put("isValid", "T");
        for (Map.Entry<String, String[]> ent : parameterMap.entrySet()) {
            String pretreatmentSql = ent.getKey();
            if(pretreatmentSql.startsWith("_"))
                continue;
            String[] values = CollectionsOpt.removeBlankString(ent.getValue());
            if(values==null)
                continue;
            Object paramValue = values.length==1 ? values[0] : values;

            ImmutableTriple<String, String, String> paramDesc = ParamsDrivenSQL.parseParameter(pretreatmentSql);
            String pretreatment = paramDesc.getRight();
            String valueName = StringUtils.isBlank(paramDesc.getMiddle()) ? paramDesc.getLeft() : paramDesc.getMiddle();

            if(StringUtils.isNotBlank(pretreatment)){
                paramValue = ParamsDrivenSQL.pretreatParameter(pretreatment, paramValue);
            }
            map.put(valueName, paramValue);
        }
        return map;
    }
}
