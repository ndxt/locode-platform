package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.application.service.ResourceIdentityManager;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.service.impl.OptApiInfoCache;
import net.locode.platform.dde.utils.ApiDefinitionDigest;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.ApiClientAuthorization;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.JsonResultUtils;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.ApiClientPrincipal;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartHttpServletRequest;
import org.springframework.web.multipart.MultipartResolver;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * @author codefan@sina.com
 */
public abstract class DoApiController extends BaseController {
    static final String EXPECTED_API_DIGEST_HEADER = "X-Locode-Expected-Api-Digest";
    @Autowired
    private ResourceIdentityManager resourceIdentityManager;


    @Autowired
    protected OptApiInfoManager optApiInfoManager;

    @Autowired
    protected OptApiInfoCache optApiInfoCache;

    @Autowired
    protected RunOptApi runOptApi;

    @Qualifier("applicationTaskExecutor")
    @Autowired(required = false)
    protected TaskExecutor applicationTaskExecutor;

    @Autowired
    protected MultipartResolver multipartResolver;

    protected void judgePower(String topUnit, IOptApiInfo optApiInfo, UserInfo ud, HttpServletRequest request){
        List<String> needRoles = SecurityMetadata.getApiRoleList(optApiInfo.getOptApiId());
        var apiClientPrincipal = ApiClientAuthenticationContext.getPrincipal(request);
        if(apiClientPrincipal != null){
            if(ApiClientAuthorization.isAllowed(apiClientPrincipal, topUnit,
                    optApiInfo.getApplicationId(), needRoles)){
                return;
            }
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    getI18nMessage("dde.403.api_client_forbidden", request));
        }
        judgeUserPower(topUnit, optApiInfo, ud, request, needRoles);
    }

    /**
     * 草稿 API 的权限判断。不接受 M2M API Client 身份，其他用户仍按 API 配置的角色、
     * 匿名/登录角色规则判断。
     */
    protected void judgeDraftPower(String topUnit, IOptApiInfo optApiInfo, UserInfo ud,
                                   HttpServletRequest request) {
        if (ApiClientAuthenticationContext.getPrincipal(request) != null) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    getI18nMessage("dde.403.api_client_not_supported", request));
        }
        judgeUserPower(topUnit, optApiInfo, ud, request,
                SecurityMetadata.getApiRoleList(optApiInfo.getOptApiId()));
    }

    private void judgeUserPower(String topUnit, IOptApiInfo optApiInfo, UserInfo ud,
                                HttpServletRequest request, List<String> needRoles) {
        if (needRoles==null || needRoles.isEmpty() ){
            // 没有配置角色，后面如果严格就抛无权限 ，只有开发人员可以调用
            if(ud != null)  {
                SecurityMetadata.assertAdminOrDeveloper(topUnit, optApiInfo.getApplicationId(), ud.getUserCode());
                return;
            }
            throw new ObjectException(ResponseData.HTTP_FORBIDDEN,
                    getI18nMessage("dde.403.api_permission_not_configured", request, optApiInfo.getOptApiId()));
        }
        if(needRoles.contains(ConstValueRepo.ROLE_CODE_ANONYMOUS)){ //匿名用户放行
            return;
        }
        if(ud == null){ // 抛未登录异常
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                getI18nMessage(ResponseData.ERROR_NOT_LOGIN_MSG, request) );
        }
        if(needRoles.contains(ConstValueRepo.ROLE_CODE_LOGGED_IN)){ // 登录的用户，不需要验证租户
            return;
        }
        List<String> userRoles = SecurityMetadata.getUserRolesByTopUnit(topUnit, ud.getUserCode());
        if(userRoles != null && !userRoles.isEmpty() && !needRoles.isEmpty()){
            // API roles are returned in database order, which is not Java string order.
            Set<String> grantedRoles = new HashSet<>(userRoles);
            for(String needRole : needRoles){
                if(needRole != null && grantedRoles.contains(needRole)){
                    return;
                }
            }
        }

        StringBuilder errorMsgBuilder = new StringBuilder("no auth: ")
                .append(optApiInfo.getOptName()).append("(").append(optApiInfo.getApplicationId()).append(").")
                .append(optApiInfo.getOptApiId()).append("; need role: ");
        boolean firstRole = true;
        for(String ca : needRoles){
            if(firstRole){
                firstRole = false;
            } else {
                errorMsgBuilder.append(", ");
            }
            errorMsgBuilder.append(ca.substring(2));
        }
        errorMsgBuilder.append(".");
        throw new ObjectException(ResponseData.HTTP_FORBIDDEN, errorMsgBuilder.toString());
    }

    protected DataOptContext makeDataOptContext(UserInfo userDetails, IOptApiInfo optApiInfo, String runType,
                                                String taskType, List<String> urlParams, HttpServletRequest request)
            throws IOException{

        //根据api默认值初始化， 并且准备执行上下文环境
        Map<String, Object> params = new HashMap<>(optApiInfo.getApiDefaultParams());
        params.putAll(collectRequestParameters(request));
        //保存内部逻辑变量，有些时候需要将某些值传递到其它标签节点，这时候需要用到它
        DataOptContext dataOptContext = new DataOptContext(WebOptUtils.getCurrentLocale(request));
        dataOptContext.setRequestIp(WebOptUtils.getRequestAddr(request));
        dataOptContext.setOptApiInfo(optApiInfo);
        dataOptContext.setRunType(runType);
        Object obj =  params.get("debugId");
        if(obj!=null) {
            dataOptContext.setDebugId(StringBaseOpt.castObjectToString(obj));
        }
        obj =  params.get("breakStepNo");
        if(obj!=null) {
            dataOptContext.setBreakStepNo(NumberBaseOpt.castObjectToInteger(obj, -1));
        }

        if (ConstantValue.TASK_TYPE_POST.equals(taskType) || ConstantValue.TASK_TYPE_PUT.equals(taskType) ||
                "POST".equalsIgnoreCase(request.getMethod()) || "PUT".equalsIgnoreCase(request.getMethod())) {
            String contentType = request.getHeader("Content-Type");
            if (StringBaseOpt.isNvl(contentType)) {
                contentType="application/json";
            }
            if (Strings.CS.contains(contentType, "application/json")) {
                String bodyString = FileIOOpt.readStringFromInputStream(request.getInputStream(), String.valueOf(StandardCharsets.UTF_8));
                dataOptContext.setStackData(ConstantValue.REQUEST_BODY_TAG, JSON.parse(bodyString));
            } else if(Strings.CS.contains(contentType, "application/x-www-form-urlencoded")){
                Map<String, Object> bodyMap = new HashMap<>(32);
                for(Map.Entry<String, String[]> ent : request.getParameterMap().entrySet()){
                    if(ent.getValue().length==1){
                        bodyMap.put(ent.getKey(), ent.getValue()[0]);
                    }else {
                        bodyMap.put(ent.getKey(), ent.getValue());
                    }
                }
                dataOptContext.setStackData(ConstantValue.REQUEST_BODY_TAG, bodyMap);
            } else if(Strings.CS.contains(contentType, "application/octet-stream")){
                String filename = request.getHeader("filename");
                if (StringUtils.isBlank(filename)) {
                    filename = request.getHeader("fileName");
                    if (StringUtils.isBlank(filename)) {
                        filename = StringBaseOpt.castObjectToString(params.get("filename"));
                    }
                }
                String fileName2 = StringBaseOpt.castObjectToString(params.get("fileName"));
                if (StringUtils.isNotBlank(filename) && StringUtils.isBlank(fileName2)) {
                    params.put("fileName", filename);
                }
                if (StringUtils.isBlank(filename)) {
                    filename = fileName2;
                    if (StringUtils.isBlank(filename)) {
                        filename = "attachment.dat";
                    }
                }

                InputStream inputStream = UploadDownloadUtils.fetchInputStreamFromRequest(request).getRight();
                if (inputStream != null) {
                    dataOptContext.setStackData(ConstantValue.REQUEST_FILE_TAG,
                            CollectionsOpt.createHashMap(
                                    "fileName", filename,
                                    "fileSize", inputStream.available(),
                                    "fileContent", inputStream));
                }
            } else if(Strings.CS.contains(contentType, "text/plain")){
                String bodyString = FileIOOpt.readStringFromInputStream(request.getInputStream(),
                        String.valueOf(StandardCharsets.UTF_8));
                dataOptContext.setStackData(ConstantValue.REQUEST_BODY_TAG, bodyString);
            } else if(Strings.CS.contains(contentType, "multipart/form-data")){
                MultipartHttpServletRequest multiRequest = multipartResolver.resolveMultipart(request);
                Map<String, Object> bodyMap = new HashMap<>(32);
                Map<String, String[]> mParams =  multiRequest.getParameterMap();
                if(mParams!=null) {
                    for (Map.Entry<String, String[]> entry : mParams.entrySet()) {
                        if(entry.getValue()!=null) {
                            if (entry.getValue().length == 1) {
                                bodyMap.put(entry.getKey(), entry.getValue()[0]);
                            } else {
                                bodyMap.put(entry.getKey(), entry.getValue());
                            }
                        }
                    }
                }

                Map<String, MultipartFile> map = multiRequest.getFileMap();
                for (Map.Entry<String, MultipartFile> entry : map.entrySet()) {
                    MultipartFile cMultipartFile = entry.getValue();
                    String fieldName = cMultipartFile.getName();
                    String filename = cMultipartFile.getResource().getFilename();
                    InputStream inputStream = cMultipartFile.getInputStream();
                    Map<String, Object> fileData = CollectionsOpt.createHashMap(
                            ConstantValue.FILE_NAME, filename,
                            ConstantValue.FILE_SIZE, inputStream.available(),
                            ConstantValue.FILE_CONTENT, inputStream);
                    dataOptContext.setStackData(ConstantValue.REQUEST_FILE_TAG, fileData);
                    if(StringUtils.isNotBlank(fieldName)) {
                        Object object = bodyMap.get(fieldName);
                        if(object == null) {
                            bodyMap.put(fieldName, fileData);
                        } else if(object instanceof Map){
                            List<Object> fileList = new ArrayList<>();
                            fileList.add(object);
                            fileList.add(fileData);
                            bodyMap.put(fieldName, fileList);
                        } else if(object instanceof List<?> listObj){
                            //noinspection unchecked
                            ((List<Object>) listObj).add(fileData);
                        } else {
                            bodyMap.put(fieldName, fileData);
                        }
                    }
                }
                dataOptContext.setStackData(ConstantValue.REQUEST_BODY_TAG, bodyMap);
            } else { //
                throw new ObjectException(ObjectException.FUNCTION_NOT_SUPPORT,
                        getI18nMessage("dde.613.form_type_not_support", request, contentType));
            }
        }

        var apiClientPrincipal = ApiClientAuthenticationContext.getPrincipal(request);
        if(apiClientPrincipal != null) {
            params.put(ConstValueRepo.SecurityContextTokenName,
                    ApiClientPrincipal.USER_CODE_PREFIX + apiClientPrincipal.getClientId());
        } else {
            params.put(ConstValueRepo.SecurityContextTokenName, request.getSession().getId());
        }
        params.put(ConstValueRepo.REQUEST_LOCAL_LANG, WebOptUtils.getCurrentLang(request));
        dataOptContext.setStackData(ConstantValue.REQUEST_PARAMS_TAG, params);
        if(urlParams != null && !urlParams.isEmpty()) {
            dataOptContext.setStackData(ConstantValue.REQUEST_URL_PARAMS_TAG, urlParams);
        }

        Map<String, String> cookies = WebOptUtils.fetchRequestCookies(request);
        if(cookies!=null){
            dataOptContext.setStackData(ConstantValue.REQUEST_COOKIES_TAG, cookies);
        }

        Map<String, String> headers = WebOptUtils.fetchRequestHeaders(request);
        if(headers!=null){
            dataOptContext.setStackData(ConstantValue.REQUEST_HEADERS_TAG, headers);
        }
        //request.getCookies().
        if(userDetails!=null) {
            dataOptContext.setStackData(ConstantValue.SESSION_DATA_TAG, userDetails);
            LoginInfo loginInfo = SessionDataUtils.getSessionLoginInfo(request);
            if (loginInfo != null) {
                dataOptContext.setStackData(ConstantValue.SESSION_LOGIN_INFO_TAG, loginInfo);
            }
        } else {
            // 无用户会话：数据范围按显式主体角色解析——API Client 用绑定角色，匿名调用用匿名角色
            String subjectRole = apiClientPrincipal == null ? null : apiClientPrincipal.getRoleCode();
            dataOptContext.setDataScopeRoleCodes(StringUtils.isNotBlank(subjectRole)
                    ? List.of(subjectRole) : List.of(ConstValueRepo.ROLE_CODE_ANONYMOUS));
        } // 准备运行环境完毕
        return dataOptContext;
    }

    protected void returnObject(String optApiId, String runType, String taskType, List<String> urlParams,
                                HttpServletRequest request, HttpServletResponse response) throws IOException {
        String resourceId = ResourceIdentityManager.hasReferenceHeaders(request)
                ? resourceIdentityManager.resolve(request, "api", optApiId) : optApiId;
        // 获取接口信息
        IOptApiInfo optApiInfo;
        if (ConstantValue.RUN_TYPE_DEBUG.equals(runType)) {
            optApiInfo = optApiInfoManager.getOptApiDraft(resourceId);
        } else {
            // OptApiInfoCache 用 publish_time 版本号校验保证强一致（compute single-flight 重载）
            optApiInfo = optApiInfoCache.get(resourceId);
        }

        if (optApiInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    getI18nMessage("dde.604.api_not_found", request, optApiId));
        }
        ResourceIdentityManager.assertApplication(request, optApiInfo.getApplicationId());
        String expectedDigest = request.getHeader(EXPECTED_API_DIGEST_HEADER);
        if (expectedDigest != null && (!ConstantValue.RUN_TYPE_NORMAL.equals(runType)
            || !ConstantValue.TASK_TYPE_GET.equals(taskType)
            || !(optApiInfo instanceof OptApiInfo published) || !published.canRunAsPublishedReadQuery()
            || !expectedDigest.equals(ApiDefinitionDigest.compute(published)))) {
            throw new ObjectException(HttpServletResponse.SC_CONFLICT, getI18nMessage("dde.409.read_query_changed", request));
        }
        if (ConstantValue.TASK_TYPE_MSG.equals(optApiInfo.getTaskType())) {
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                    getI18nMessage("dde.405.method_not_support", request, optApiId));
        }
        if (!taskType.equals(optApiInfo.getTaskType()) &&
                !ConstantValue.TASK_TYPE_TIMER.equals(optApiInfo.getTaskType())) {
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                    getI18nMessage("dde.405.request_type_not_match", request, optApiId));
        }

        if (optApiInfo.isDeleted() || (ConstantValue.RUN_TYPE_NORMAL.equals(runType) && !optApiInfo.canRunAsNormal())) {
            String errorApi = optApiId;
            if (optApiInfo.isDeleted()) {
                errorApi = "在回收站：(" + optApiId + ")" + optApiInfo.getOptName();
            }

            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                    getI18nMessage("dde.405.api_is_disable", request, errorApi));
        }
        UserInfo userDetails = SessionDataUtils.getSessionUser(request);
        //权限判断：正式接口/Fake 使用通用角色权限，草稿执行拒绝 M2M Client。
        if (ConstantValue.RUN_TYPE_DEBUG.equals(runType)) {
            judgeDraftPower(optApiInfo.getTopUnit(), optApiInfo, userDetails, request);
        } else {
            judgePower(optApiInfo.getTopUnit(), optApiInfo, userDetails, request);
        }
        DataOptContext dataOptContext = makeDataOptContext(userDetails,
                optApiInfo, runType, taskType, urlParams, request);
        if(optApiInfo.isAsyncRun() && applicationTaskExecutor != null){
            // 异步执行，立即返回响应
            applicationTaskExecutor.execute(() -> {
                try {
                    runOptApi.callOptApi(optApiInfo, dataOptContext);
                    logger.info("异步执行API完成{}({})", optApiInfo.getOptName(), optApiInfo.getOptApiId());
                } catch (Exception e) {
                    logger.error("异步执行API失败{}({}):{}", optApiInfo.getOptName(), optApiInfo.getOptApiId(),
                            e.getMessage(), e);
                }
            });
            // 立即返回成功响应
            JsonResultUtils.writeOriginalObject(
                    ResponseData.makeErrorMessageWithData(
                           Map.of("runId" ,dataOptContext.getRunId()), // 返回runId 可以通过这个获取执行日志信息
                     ResponseData.RESULT_OK, "任务已提交，后台执行中" ), response);
            return;
        }
        // 调用DDE数据执行引擎
        DataOptResult result = runOptApi.callOptApi(optApiInfo, dataOptContext);
        // 返回
        if (result.getResultType() == DataOptResult.RETURN_FILE_STREAM) {
            InputStream in = result.getReturnFileStream();
            if (in != null) {
                UploadDownloadUtils.downFileRange(request, response, in,
                    in.available(), result.getReturnFilename(), request.getParameter("downloadType"), null);
            } else {
                JsonResultUtils.writeOriginalObject(
                    ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                        getI18nMessage("dde.604.return_file_not_found", request)), response);
            }
            return;
        }
        if (result.getResultType() == DataOptResult.RETURN_DATA_AS_RAW) {
            JsonResultUtils.writeOriginalObject(result.getResultObject(), response);
        } else {
            JsonResultUtils.writeOriginalObject(result.toResponseData(), response);
        }
    }

}
